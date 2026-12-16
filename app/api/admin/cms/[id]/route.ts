import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { cmsEntries, cmsRevisions, mediaAssets, mediaUsages, users } from "@/lib/db/schema"
import { jsonOk, parseJson, requireCapabilityResponse, requireUserId } from "@/lib/api/helpers"
import { errorResponse, HttpError } from "@/lib/api/http-error"
import { auditClientMeta, writeAuditLog } from "@/lib/admin/audit"
import { claimPath, lockEntry, publicationFor, publishSnapshot, recordRevision, replaceHeroUsage, withdrawSnapshot } from "@/lib/cms/publication"
import { sanitizeCmsHtml } from "@/lib/cms/sanitize"
import { canHardDeleteCmsEntry } from "@/lib/cms/delete-pure"
import { restoreCmsRevision } from "@/lib/cms/restore"
import { revalidatePublic } from "@/lib/cache/public-cache"
import { trackEvent } from "@/lib/analytics"
import { isEnabled } from "@/lib/flags/resolve"
import {
  INVALID_PUBLISH_AT_MESSAGE,
  SCHEDULED_PUBLISH_DISABLED_MESSAGE,
  parsePublishAtInput,
} from "@/lib/cms/scheduled-publish-pure"

const patchSchema = z.object({
  version: z.number().int().positive(),
  redirectPrevious: z.boolean().optional(),
  unpublish: z.boolean().optional(),
  title: z.string().trim().min(1, "Enter a title.").max(200).optional(),
  slug: z.string().optional(),
  excerpt: z.string().max(500).nullable().optional(),
  body: z.string().optional(),
  heroMediaId: z.string().nullable().optional(),
  status: z.enum(["draft", "in_review", "published"]).optional(),
  publishAt: z.union([z.string(), z.null()]).optional(),
  restoreRevisionId: z.string().optional(),
})

async function requireEditor() {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId
  const allowed = await requireCapabilityResponse(userId, "moderate")
  if (allowed instanceof Response) return allowed
  return userId
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return getCmsEntryResponse(_request, context)
}

export async function getCmsEntryResponse(
  _request: Request,
  context: { params: Promise<{ id: string }> },
  scheduledPublishEnabled?: boolean,
) {
  try {
    const auth = await requireEditor()
    if (auth instanceof Response) return auth
    const { id } = await context.params
    const [entry] = await db.select().from(cmsEntries).where(eq(cmsEntries.id, id)).limit(1)
    if (!entry) throw new HttpError(404, "Entry not found")
    let heroMedia: { id: string; filename: string } | null = null
    if (entry.heroMediaId) {
      const [asset] = await db
        .select({ id: mediaAssets.id, filename: mediaAssets.filename })
        .from(mediaAssets)
        .where(eq(mediaAssets.id, entry.heroMediaId))
        .limit(1)
      heroMedia = asset ?? { id: entry.heroMediaId, filename: "Current hero" }
    }
    const revisions = await db
      .select({
        id: cmsRevisions.id,
        revisionNumber: cmsRevisions.revisionNumber,
        snapshot: cmsRevisions.snapshot,
        createdAt: cmsRevisions.createdAt,
        createdByUserId: cmsRevisions.createdByUserId,
        actorEmail: users.email,
      })
      .from(cmsRevisions)
      .leftJoin(users, eq(cmsRevisions.createdByUserId, users.id))
      .where(eq(cmsRevisions.entryId, id))
      .orderBy(desc(cmsRevisions.revisionNumber))
    return jsonOk({
      entry,
      publication: await publicationFor(db, id),
      revisions,
      heroMedia,
      scheduledPublishEnabled: scheduledPublishEnabled ?? (await isEnabled("scheduled_publish")),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return patchCmsEntryResponse(request, context)
}

export async function patchCmsEntryResponse(
  request: Request,
  context: { params: Promise<{ id: string }> },
  scheduledPublishEnabled?: boolean,
  now: Date = new Date(),
) {
  try {
    const userId = await requireEditor()
    if (userId instanceof Response) return userId
    const { id } = await context.params
    const parsed = await parseJson(request, patchSchema)
    if (parsed instanceof Response) return parsed
    if (parsed.restoreRevisionId) {
      const restored = await restoreCmsRevision({
        entryId: id, version: parsed.version, revisionId: parsed.restoreRevisionId, userId, request,
      })
      return jsonOk({ success: true, ...restored })
    }
    let publishAt: Date | null
    try {
      publishAt = parsePublishAtInput(parsed.publishAt) ?? null
    } catch {
      throw new HttpError(422, INVALID_PUBLISH_AT_MESSAGE)
    }
    if (publishAt && !(scheduledPublishEnabled ?? await isEnabled("scheduled_publish"))) {
      throw new HttpError(400, SCHEDULED_PUBLISH_DISABLED_MESSAGE)
    }
    if (publishAt && (parsed.status !== "published" || publishAt <= now || parsed.unpublish)) {
      throw new HttpError(422, "Choose a future time to schedule publication.")
    }
    const result = await db.transaction(async (tx) => {
      const entry = await lockEntry(tx, id, parsed.version)
      const previous = await publicationFor(tx, id)
      const live = previous && !previous.withdrawnAt
      if (parsed.unpublish && !live) throw new HttpError(409, "This entry is already offline.")
      const slug = parsed.slug ?? entry.slug
      const routePath = await claimPath(tx, entry, slug)
      const publish = !parsed.unpublish && parsed.status === "published"
      const renamed = !!previous && previous.routePath !== routePath
      if (renamed && publish && parsed.redirectPrevious === undefined) {
        throw new HttpError(422, "Choose whether to redirect the previous address.")
      }
      // Saving edits or requesting review cancels any pending release. Only an
      // explicit Publish or Schedule can move the public copy.
      const status = publish && !publishAt ? "published" : !parsed.unpublish && parsed.status === "in_review" ? "in_review" : "draft"
      const next = {
        ...entry,
        title: parsed.title ?? entry.title,
        slug, routePath,
        body: parsed.body === undefined ? entry.body : sanitizeCmsHtml(parsed.body),
        excerpt: parsed.excerpt === undefined ? entry.excerpt : parsed.excerpt,
        heroMediaId: parsed.heroMediaId === undefined ? entry.heroMediaId : parsed.heroMediaId,
        status, publishAt, publishedAt: null, redirectPrevious: renamed && parsed.redirectPrevious === true,
        version: entry.version + 1, updatedByUserId: userId, updatedAt: now,
        translationsStale: entry.sourceEntryId ? false : entry.translationsStale,
      } satisfies typeof entry
      if (next.heroMediaId !== entry.heroMediaId) await replaceHeroUsage(tx, id, "hero", next.heroMediaId)
      if (parsed.unpublish) await withdrawSnapshot(tx, id, now)
      const publishedAt = status === "published" ? await publishSnapshot(tx, next, now) : null
      const [saved] = await tx.update(cmsEntries).set({ ...next, publishedAt }).where(eq(cmsEntries.id, id)).returning()
      await recordRevision(tx, saved, userId)
      const operation = parsed.unpublish ? "unpublish" : publishAt ? "schedule" : publish ? "publish" :
        status === "in_review" ? "review" : entry.publishAt ? "cancel_schedule" : "draft"
      await writeAuditLog({
        actorUserId: userId, action: "update", entityType: "cms_entry", entityId: id,
        metadata: { operation, version: saved.version, redirect: renamed && publish && next.redirectPrevious },
        ...auditClientMeta(request),
      }, tx)
      return { status, routePath, version: saved.version, publishAt, entryType: entry.entryType, wasLive: !!live }
    })
    if (result.status === "published" || parsed.unpublish) {
      revalidatePublic(result.entryType === "article" ? "articles" : "pages")
    }
    if (result.status === "published" && !result.wasLive) {
      trackEvent("cms_publish", { entry_type: result.entryType })
    }
    return jsonOk({ success: true, ...result })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireEditor()
    if (userId instanceof Response) return userId
    const { id } = await context.params
    const version = z.coerce.number().int().positive().safeParse(new URL(request.url).searchParams.get("version"))
    if (!version.success) throw new HttpError(422, "Specify the working version.")
    await db.transaction(async (tx) => {
      const entry = await lockEntry(tx, id, version.data)
      const publication = await publicationFor(tx, id)
      if (!canHardDeleteCmsEntry(entry.status) || entry.publishAt || (publication && !publication.withdrawnAt)) {
        throw new HttpError(409, "Only offline, unscheduled drafts can be deleted.")
      }
      await tx.delete(mediaUsages).where(and(eq(mediaUsages.entityType, "cms_entry"), eq(mediaUsages.entityId, id)))
      await tx.delete(cmsEntries).where(eq(cmsEntries.id, id))
      await writeAuditLog({
        actorUserId: userId, action: "delete", entityType: "cms_entry", entityId: id,
        ...auditClientMeta(request),
      }, tx)
    })
    return jsonOk({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}
