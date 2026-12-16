import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { mediaAssets as asset } from "@/lib/db/schema"
import type { MediaQuery } from "@/lib/admin/list-query"
import { mediaLifecycle } from "./lifecycle"

// A single-table Drizzle projection may omit the outer qualifier. Explicitly name
// the asset so the inner query cannot resolve "id" to the usage row itself.
export const usageCount = sql<number>`(select count(*)::int from media_usages u where u.asset_id = media_assets.id)`
const missingAlt = sql`(${asset.kind} = 'image' and coalesce(btrim(${asset.altText}), '') = '')`

export function mediaScope(filter: MediaQuery) {
  const search = filter.q.toLowerCase()
  return and(
    search ? sql`strpos(lower(concat_ws(' ', ${asset.filename}, ${asset.title}, ${asset.altText})), ${search}) > 0` : undefined,
    filter.kind === "all" ? undefined : eq(asset.kind, filter.kind),
    filter.archive === "active" ? isNull(asset.archivedAt) : filter.archive === "archived" ? isNotNull(asset.archivedAt) : undefined,
    filter.usage === "used" ? sql`${usageCount} > 0` : filter.usage === "unused" ? sql`${usageCount} = 0` :
      filter.usage === "purgeable" ? and(isNotNull(asset.archivedAt), sql`${usageCount} = 0`) : undefined,
    filter.alt === "missing" ? missingAlt :
      filter.alt === "present" ? sql`${asset.kind} = 'image' and not ${missingAlt}` : undefined,
  ) ?? sql`true`
}

export async function listMedia(filter: MediaQuery) {
  const where = mediaScope(filter)
  const order = {
    recent: desc(asset.createdAt), oldest: asc(asset.createdAt), name: asc(asset.filename),
    size: sql`${asset.sizeBytes} desc nulls last`,
  }[filter.sort]
  const { limit, offset } = filter
  const [rows, [summary]] = await Promise.all([
    db.select({ asset, usageCount }).from(asset).where(where).orderBy(order, asset.id).limit(limit).offset(offset),
    db.select({
      total: count(),
      bytes: sql<number>`coalesce(sum(${asset.sizeBytes}), 0)`.mapWith(Number),
      unused: sql<number>`count(*) filter (where ${usageCount} = 0)`.mapWith(Number),
      missing: sql<number>`count(*) filter (where ${missingAlt})`.mapWith(Number),
    }).from(asset).where(where),
  ])
  const assets = rows.map(({ asset: row, usageCount: uses }) => ({
    ...row, ...mediaLifecycle({ archivedAt: row.archivedAt, usageCount: Number(uses), untrackedUrlRefs: 0 }),
  }))
  return {
    assets, limit, offset, total: summary.total,
    stats: { totalAssets: summary.total, totalBytes: summary.bytes, unusedAssetCount: summary.unused, missingAltCount: summary.missing },
  }
}
