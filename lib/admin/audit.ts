import { and, count, desc, eq, gte, isNull, lt, sql } from "drizzle-orm"
import { z } from "zod"
import { HttpError } from "@/lib/api/http-error"
import { parsePagination } from "@/lib/api/pagination"
import { db } from "@/lib/db"
import { auditLogs, cmsEntries, users } from "@/lib/db/schema"
import { FLAG_KEYS } from "@/lib/flags/catalog"
import { operation } from "@/lib/operations"

export const AUDIT_ACTIONS = ["create", "update", "delete", "login", "logout", "invite"] as const
export const AUDIT_SUBJECTS = [
  "user", "cms_entry", "media_asset", "media_batch", "feature_flag", "mail_delivery",
  "gallery_album", "gallery_album_item", "stripe_event",
] as const
const outcomes = ["success", "partial", "skipped", "failed"] as const
export const AUDIT_OUTCOMES = [...outcomes, "unknown"] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]
type AuditOutcome = (typeof outcomes)[number]

const identifier = z.string().regex(/^[a-zA-Z0-9_:-]{1,200}$/)
const flagSettings = z.object({ hasPassword: z.boolean().optional() })
const status = z.enum(["draft", "in_review", "published"])
const quantity = z.number().int().nonnegative()
const metadataFields = {
  operation: z.enum(["create", "replace", "restore", "publish", "unpublish", "schedule", "cancel_schedule",
    "draft", "review", "archive", "edit", "export", "retry"]),
  outcome: z.enum(outcomes),
  capabilities: z.array(z.enum(["admin", "moderate"])).max(2),
  delivery: z.enum(["email", "manual"]),
  kind: z.enum(["contact", "waitlist"]),
  state: z.enum(["pending", "sending", "disabled", "transient", "permanent", "accepted", "delivered",
    "bounced", "complained", "suppressed", "expired", "exhausted"]),
  source: z.literal("scheduled_publish"),
  mode: z.enum(["replace", "create"]),
  key: z.enum(FLAG_KEYS),
  old: z.boolean(), new: z.boolean(),
  config: z.object({ old: flagSettings, new: flagSettings }),
  status, from: status, to: status,
  crop: z.boolean(), redirect: z.boolean(), published: z.boolean(), unpublished: z.boolean(),
  affected: quantity, requested: quantity, excluded: quantity, version: quantity, fromRevisionNumber: quantity,
}

// Only these typed fields may enter history. Never spread request payloads into the log.
export function auditMetadata(input?: Record<string, unknown>) {
  const safe: Record<string, unknown> = {}
  for (const [key, rule] of Object.entries(metadataFields)) {
    if (!input || !Object.hasOwn(input, key)) continue
    const value = rule.safeParse(input[key])
    if (value.success) safe[key] = value.data
  }
  return Object.keys(safe).length ? safe : null
}

export type WriteAuditLogInput = {
  actorUserId?: string | null
  action: AuditAction
  entityType: (typeof AUDIT_SUBJECTS)[number]
  entityId: string
  metadata?: Record<string, unknown>
  outcome?: AuditOutcome
}

type AuditInsertClient = Pick<typeof db, "insert">

export async function writeAuditLog(input: WriteAuditLogInput, client: AuditInsertClient = db) {
  const metadata = auditMetadata(input.metadata)
  const outcome = metadataFields.outcome.parse(input.outcome ?? metadata?.outcome ?? "success")
  await client.insert(auditLogs).values({
    id: crypto.randomUUID(),
    actorUserId: input.actorUserId ?? null,
    actorKind: input.actorUserId ? "member" : "system",
    action: input.action,
    entityType: input.entityType,
    entityId: identifier.parse(input.entityId),
    metadata,
    outcome,
  })
}

export async function writeAuditLogSafe(input: WriteAuditLogInput) {
  const audit = operation("database")
  try {
    await writeAuditLog(input)
  } catch {
    audit.finish("failed", "unavailable")
  }
}

const filterSchema = z.object({
  actor: identifier.optional(),
  resource: z.enum(AUDIT_SUBJECTS).optional(),
  id: identifier.optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  outcome: z.enum(AUDIT_OUTCOMES).optional(),
  from: z.iso.date().optional(),
  through: z.iso.date().optional(),
}).refine(v => !v.from || !v.through || v.from <= v.through)

export function auditFilters(params: URLSearchParams) {
  return filterSchema.safeParse(Object.fromEntries([...params].filter(([, value]) => value !== "")))
}

export async function listAuditLogs(searchParams: URLSearchParams) {
  const { limit, offset } = parsePagination(searchParams)
  const result = auditFilters(searchParams)
  if (!result.success) throw new HttpError(400, "Check the audit filters and UTC date range.")
  const { actor, resource, id, action, outcome, from, through } = result.data
  const where = and(
    actor ? eq(auditLogs.actorUserId, actor) : undefined,
    resource ? eq(auditLogs.entityType, resource) : undefined,
    id ? eq(auditLogs.entityId, id) : undefined,
    action ? eq(auditLogs.action, action) : undefined,
    outcome === "unknown" ? isNull(auditLogs.outcome) : outcome ? eq(auditLogs.outcome, outcome) : undefined,
    from ? gte(auditLogs.createdAt, new Date(from)) : undefined,
    through ? lt(auditLogs.createdAt, new Date(Date.parse(through) + 86_400_000)) : undefined,
  )
  const [rows, totalRows] = await Promise.all([
    db.select({
      id: auditLogs.id, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId,
      createdAt: auditLogs.createdAt, outcome: auditLogs.outcome, actorUserId: auditLogs.actorUserId,
      actorKind: auditLogs.actorKind, actorEmail: users.email, contentId: cmsEntries.id,
      operation: sql<string | null>`${auditLogs.metadata}->>'operation'`,
    }).from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .leftJoin(cmsEntries, and(eq(auditLogs.entityType, "cms_entry"), eq(cmsEntries.id, auditLogs.entityId)))
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit).offset(offset),
    db.select({ total: count() }).from(auditLogs).where(where),
  ])
  const logs = rows.map(({ contentId, actorKind, operation, ...row }) => ({
    ...row,
    actor: row.actorEmail ?? (actorKind === "system" ? "System" : actorKind === "member" ? "Deleted account" : "Unknown actor"),
    outcome: row.outcome ?? "unknown",
    operation: metadataFields.operation.safeParse(operation).data ?? null,
    href: contentId ? `/admin/content/${encodeURIComponent(contentId)}` : null,
  }))
  return { logs, total: Number(totalRows[0]?.total ?? 0), limit, offset }
}
