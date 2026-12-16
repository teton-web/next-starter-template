import { and, desc, eq, isNull, sql } from "drizzle-orm"
import { HttpError } from "@/lib/api/http-error"
import type { db } from "@/lib/db"
import {
  cmsEntries, cmsPublications, cmsRedirects, cmsRevisions, mediaAssets, mediaUsages, type CmsEntry,
} from "@/lib/db/schema"
import { cmsRevisionSnapshotFromDraft, nextCmsRevisionNumber } from "./restore-pure"
import { isReservedSlug, isValidSlug, routeForEntry } from "./slugs"

export type CmsTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function lockEntry(tx: CmsTransaction, id: string, version: number) {
  const [entry] = await tx.select().from(cmsEntries).where(eq(cmsEntries.id, id)).limit(1).for("update")
  if (!entry) throw new HttpError(404, "Entry not found")
  if (entry.version !== version) {
    throw new HttpError(409, "A newer revision exists. Copy any unsaved changes and reload before editing.", { conflict: true })
  }
  return entry
}

// All path owners (including drafts and withdrawn publications) use one transaction lock.
// This serializes claims across tables, including a concurrent rename and create.
export async function claimPath(tx: CmsTransaction, entry: Pick<CmsEntry, "id" | "localeId" | "entryType">, slug: string) {
  if (!isValidSlug(slug) || isReservedSlug(slug)) {
    throw new HttpError(422, "Choose a valid, unreserved slug.", { fields: { slug: "Use lowercase words separated by single hyphens." } })
  }
  const { id, localeId } = entry
  const path = routeForEntry(entry.entryType, slug)
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${localeId + ":" + path}, 0))`)
  const result = await tx.execute(sql`
    select 1 from (
      select id from cms_entries where locale_id=${localeId} and route_path=${path}
      union all select id from cms_publications where locale_id=${localeId} and route_path=${path}
      union all select entry_id from cms_redirects where locale_id=${localeId} and route_path=${path}
    ) owners where id <> ${id} limit 1`)
  if (result.rows.length) {
    throw new HttpError(409, "Slug or route is already in use", { fields: { slug: "Choose a different address." } })
  }
  return path
}

export async function replaceHeroUsage(tx: CmsTransaction, id: string, fieldKey: "hero" | "live_hero", assetId: string | null) {
  if (assetId) {
    const [asset] = await tx.select({ id: mediaAssets.id }).from(mediaAssets)
      .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.kind, "image"), isNull(mediaAssets.archivedAt)))
      .limit(1).for("share")
    if (!asset) throw new HttpError(409, "Choose an available image for the hero.")
  }
  await tx.delete(mediaUsages).where(and(eq(mediaUsages.entityType, "cms_entry"), eq(mediaUsages.entityId, id), eq(mediaUsages.fieldKey, fieldKey)))
  if (assetId) await tx.insert(mediaUsages).values({
    id: crypto.randomUUID(), assetId, entityType: "cms_entry", entityId: id, fieldKey, sortOrder: 0,
  })
}

export async function recordRevision(tx: CmsTransaction, entry: CmsEntry, userId: string | null) {
  const [latest] = await tx.select({ revisionNumber: cmsRevisions.revisionNumber }).from(cmsRevisions)
    .where(eq(cmsRevisions.entryId, entry.id)).orderBy(desc(cmsRevisions.revisionNumber)).limit(1)
  await tx.insert(cmsRevisions).values({
    id: crypto.randomUUID(), entryId: entry.id, revisionNumber: nextCmsRevisionNumber(latest?.revisionNumber),
    snapshot: cmsRevisionSnapshotFromDraft(entry), createdByUserId: userId,
  })
}

export async function publicationFor(client: Pick<CmsTransaction, "select">, id: string) {
  const [row] = await client.select({
    routePath: cmsPublications.routePath, version: cmsPublications.version, publishedAt: cmsPublications.publishedAt,
    withdrawnAt: cmsPublications.withdrawnAt,
  }).from(cmsPublications).where(eq(cmsPublications.id, id)).limit(1)
  return row ?? null
}

export async function publishSnapshot(tx: CmsTransaction, entry: CmsEntry, now: Date) {
  const { id, version, localeId, entryType, slug, routePath, title, excerpt, body, heroMediaId } = entry
  const previous = await publicationFor(tx, id)
  const publishedAt = previous && !previous.withdrawnAt ? previous.publishedAt : now
  await replaceHeroUsage(tx, id, "live_hero", heroMediaId)
  // Reverting a rename consumes our own alias. Older aliases follow this ID directly.
  await tx.delete(cmsRedirects).where(and(eq(cmsRedirects.entryId, id), eq(cmsRedirects.routePath, routePath)))
  if (previous && previous.routePath !== routePath && entry.redirectPrevious) {
    await tx.insert(cmsRedirects).values({ localeId, entryId: id, routePath: previous.routePath })
  }
  const snapshot = {
    id, version, localeId, entryType, slug, routePath, title, excerpt, body, heroMediaId,
    publishedAt, updatedAt: now, withdrawnAt: null,
  }
  await tx.insert(cmsPublications).values(snapshot).onConflictDoUpdate({ target: cmsPublications.id, set: snapshot })
  if (!entry.sourceEntryId) {
    await tx.update(cmsEntries).set({ translationsStale: true }).where(eq(cmsEntries.sourceEntryId, id))
  }
  return publishedAt
}

export async function withdrawSnapshot(tx: CmsTransaction, id: string, now: Date) {
  await tx.update(cmsPublications).set({ withdrawnAt: now }).where(eq(cmsPublications.id, id))
  await replaceHeroUsage(tx, id, "live_hero", null)
}
