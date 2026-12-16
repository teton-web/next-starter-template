import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { cmsEntries as entry, cmsPublications as live } from "@/lib/db/schema"
import { contentQuery } from "@/lib/admin/list-query"

export async function listContent(params: URLSearchParams) {
  const { q, type, status, sort, limit, offset } = contentQuery(params)
  const where = and(
    q ? sql`strpos(lower(concat_ws(' ', ${entry.title}, ${entry.routePath})), ${q.toLowerCase()}) > 0` : undefined,
    type === "all" ? undefined : eq(entry.entryType, type),
    status === "all" ? undefined : status === "scheduled" ? isNotNull(entry.publishAt) :
      status === "live" ? and(isNotNull(live.id), isNull(live.withdrawnAt)) : eq(entry.status, status),
  )
  const order = { recent: desc(entry.updatedAt), oldest: asc(entry.updatedAt), title: asc(entry.title) }[sort]
  const join = eq(live.id, entry.id)
  const [entries, [summary]] = await Promise.all([
    db.select({
      id: entry.id, version: entry.version, title: entry.title, slug: entry.slug,
      entryType: entry.entryType, status: entry.status, routePath: entry.routePath,
      publishAt: entry.publishAt, livePath: live.routePath, withdrawnAt: live.withdrawnAt,
    }).from(entry).leftJoin(live, join).where(where).orderBy(order, entry.id).limit(limit).offset(offset),
    db.select({ total: count() }).from(entry).leftJoin(live, join).where(where),
  ])
  return { entries, limit, offset, total: summary.total }
}
