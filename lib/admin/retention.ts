import { sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { auditLogs, mailDeliveries, mailEvents, rateLimitBuckets, sessions, verifications } from "@/lib/db/schema"

// One read-only snapshot. Aggregate in Postgres so even the operator never downloads the records.
export async function retentionReport() {
  return db.transaction(async tx => {
    const { rows } = await tx.execute<{ category: string; days: number; candidates: string }>(sql`
      select 'history' as category, 90 as days, count(*) as candidates
        from ${auditLogs} where ${auditLogs.createdAt} < now() - interval '90 days'
      union all select 'expired sessions', 7, count(*) from ${sessions}
        where ${sessions.expiresAt} < now() - interval '7 days'
      union all select 'expired verifications', 7, count(*) from ${verifications}
        where ${verifications.expiresAt} < now() - interval '7 days'
      union all select 'inactive limits', 1, count(*) from ${rateLimitBuckets}
        where ${rateLimitBuckets.resetAt} < now() - interval '1 day'
      union all select 'closed deliveries', 30, count(*) from ${mailDeliveries}
        where ${mailDeliveries.updatedAt} < now() - interval '30 days'
          and ${mailDeliveries.state} in ('delivered','bounced','complained','suppressed','permanent','expired','exhausted')
      union all select 'matched receipts', 30, count(*) from ${mailEvents}
        join ${mailDeliveries} on ${mailEvents.providerId} = ${mailDeliveries.providerId}
        where ${mailEvents.receivedAt} < now() - interval '30 days'
          and ${mailDeliveries.updatedAt} < now() - interval '30 days'
          and ${mailDeliveries.state} in ('delivered','bounced','complained','suppressed','permanent','expired','exhausted')
    `)
    return rows.map(({ category, days, candidates }) => ({ category, days, candidates: Number(candidates) }))
  }, { accessMode: "read only" })
}
