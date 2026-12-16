import { and, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { cmsEntries, cmsRevisions } from "@/lib/db/schema"
import { auditClientMeta, writeAuditLog } from "@/lib/admin/audit"
import { HttpError } from "@/lib/api/http-error"
import { sanitizeCmsHtml } from "@/lib/cms/sanitize"
import { parseCmsRevisionSnapshot, workingDraftFromRevision } from "./restore-pure"
import { claimPath, lockEntry, recordRevision, replaceHeroUsage } from "./publication"

export async function restoreCmsRevision(input: {
  entryId: string
  revisionId: string
  version: number
  userId: string
  request: Request
}) {
  return db.transaction(async (tx) => {
    const entry = await lockEntry(tx, input.entryId, input.version)
    const [revision] = await tx.select().from(cmsRevisions)
      .where(and(eq(cmsRevisions.id, input.revisionId), eq(cmsRevisions.entryId, entry.id))).limit(1)
    if (!revision) throw new HttpError(404, "Revision not found")

    const draft = workingDraftFromRevision(entry, parseCmsRevisionSnapshot(revision.snapshot))
    const routePath = await claimPath(tx, entry, draft.slug)
    await replaceHeroUsage(tx, entry.id, "hero", draft.heroMediaId)
    const [saved] = await tx.update(cmsEntries).set({
      ...draft, routePath, body: sanitizeCmsHtml(draft.body), redirectPrevious: false,
      version: entry.version + 1, updatedByUserId: input.userId, updatedAt: new Date(),
      translationsStale: entry.sourceEntryId ? false : entry.translationsStale,
    }).where(eq(cmsEntries.id, entry.id)).returning()
    await recordRevision(tx, saved, input.userId)
    await writeAuditLog({
      actorUserId: input.userId, action: "update", entityType: "cms_entry", entityId: entry.id,
      metadata: { operation: "restore", fromRevisionNumber: revision.revisionNumber, version: saved.version },
      ...auditClientMeta(input.request),
    }, tx)
    return { status: saved.status, routePath, version: saved.version }
  })
}
