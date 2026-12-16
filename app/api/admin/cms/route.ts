import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { cmsEntries, cmsPublications } from "@/lib/db/schema"
import { jsonOk, parseJson, requireCapabilityResponse, requireUserId } from "@/lib/api/helpers"
import { errorResponse, HttpError } from "@/lib/api/http-error"
import { auditClientMeta, writeAuditLog } from "@/lib/admin/audit"
import { getDefaultLocaleId } from "@/lib/cms/queries"
import { claimPath, recordRevision, replaceHeroUsage } from "@/lib/cms/publication"
import { slugFromTitle } from "@/lib/cms/slugs"
import { sanitizeCmsHtml } from "@/lib/cms/sanitize"

const createSchema = z.object({
  entryType: z.enum(["page", "article"]),
  title: z.string().trim().min(1, "Enter a title.").max(200),
  slug: z.string().optional(),
  excerpt: z.string().max(500).optional(),
  body: z.string().optional(),
  heroMediaId: z.string().nullable().optional(),
})

async function requireEditor() {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId
  const allowed = await requireCapabilityResponse(userId, "moderate")
  if (allowed instanceof Response) return allowed
  return userId
}

export async function GET() {
  try {
    const auth = await requireEditor()
    if (auth instanceof Response) return auth
    const entries = await db.select({
      id: cmsEntries.id, version: cmsEntries.version, title: cmsEntries.title, slug: cmsEntries.slug,
      entryType: cmsEntries.entryType, status: cmsEntries.status, routePath: cmsEntries.routePath,
      publishAt: cmsEntries.publishAt, livePath: cmsPublications.routePath, withdrawnAt: cmsPublications.withdrawnAt,
    }).from(cmsEntries).leftJoin(cmsPublications, eq(cmsPublications.id, cmsEntries.id))
      .orderBy(desc(cmsEntries.updatedAt), cmsEntries.id)
    return jsonOk({ entries })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireEditor()
    if (userId instanceof Response) return userId
    const parsed = await parseJson(request, createSchema)
    if (parsed instanceof Response) return parsed
    const slug = parsed.slug ?? slugFromTitle(parsed.title)
    const localeId = await getDefaultLocaleId()
    if (!localeId) throw new HttpError(503, "A default locale is required.")
    const id = crypto.randomUUID()
    const routePath = await db.transaction(async (tx) => {
      const path = await claimPath(tx, { id, localeId, entryType: parsed.entryType }, slug)
      const [entry] = await tx.insert(cmsEntries).values({
        ...parsed, id, localeId, slug, routePath: path, body: sanitizeCmsHtml(parsed.body ?? ""),
        status: "draft", createdByUserId: userId, updatedByUserId: userId,
      }).returning()
      if (entry.heroMediaId) await replaceHeroUsage(tx, id, "hero", entry.heroMediaId)
      await recordRevision(tx, entry, userId)
      await writeAuditLog({ actorUserId: userId, action: "create", entityType: "cms_entry", entityId: id,
        ...auditClientMeta(request) }, tx)
      return path
    })
    return jsonOk({ id, slug, routePath, version: 1 }, 201)
  } catch (error) {
    return errorResponse(error)
  }
}
