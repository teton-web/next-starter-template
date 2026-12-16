import { and, eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { mailDeliveries, mailEvents, mailSuppressions, type DeliveryState, type MailEventType, type MailKind } from "@/lib/db/schema"
import type { TransportResult } from "./transport"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
const MAX_ROUNDS = 3
const RETRY_WINDOW = 23 * 3600_000

type Reservation =
  | { send: false; state: DeliveryState }
  | { send: true; round: number; validUntil: number }

export async function reserveDelivery(input: {
  id: string; kind: MailKind; recipientHash: string | null; expiresAt?: Date; retry?: boolean
}): Promise<Reservation> {
  const { id, kind, recipientHash, expiresAt } = input
  return db.transaction(async (tx): Promise<Reservation> => {
    await tx.insert(mailDeliveries).values({ id, kind, expiresAt }).onConflictDoNothing()
    const [row] = await tx.select().from(mailDeliveries).where(eq(mailDeliveries.id, id)).for("update")
    const now = new Date()
    const stale = row.state === "sending" && now.getTime() - row.updatedAt.getTime() > 60_000
    const retryable = ["disabled", "permanent", "transient"].includes(row.state) || stale
    if (row.state !== "pending" && !(input.retry && retryable)) return { send: false, state: row.state }
    const first = row.firstAttemptAt ?? now
    const validUntil = Math.min(first.getTime() + RETRY_WINDOW, row.expiresAt?.getTime() ?? Infinity)
    let state: DeliveryState = "sending"
    if (now.getTime() >= validUntil) state = "expired"
    else if (row.rounds >= MAX_ROUNDS) state = "exhausted"
    else if (!recipientHash) state = "disabled"
    else if (row.recipientHash && row.recipientHash !== recipientHash) state = "permanent"
    else if (kind === "waitlist") {
      const [blocked] = await tx.select({ hash: mailSuppressions.recipientHash }).from(mailSuppressions)
        .where(eq(mailSuppressions.recipientHash, recipientHash)).limit(1)
      if (blocked) state = "suppressed"
    }
    const send = state === "sending"
    const round = row.rounds + Number(send)
    await tx.update(mailDeliveries).set({
      state, updatedAt: now, rounds: round,
      ...(send ? { firstAttemptAt: first, recipientHash } : {}),
    }).where(eq(mailDeliveries.id, id))
    return send ? { send: true, round, validUntil } : { send: false, state }
  })
}

export function strongestEvent(events: MailEventType[]): MailEventType | null {
  return events.includes("complained") ? "complained" : events.includes("bounced") ? "bounced" :
    events.includes("delivered") ? "delivered" : null
}

// Webhooks can arrive before the send response. Serialize both paths by provider ID.
async function lockEvent(tx: Transaction, providerId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${providerId}, 0))`)
}

async function reconcileEvents(tx: Transaction, providerId: string) {
  const events = await tx.select({ type: mailEvents.type }).from(mailEvents).where(eq(mailEvents.providerId, providerId))
  const state = strongestEvent(events.map(({ type }) => type))
  if (!state) return
  const [row] = await tx.update(mailDeliveries).set({ state, updatedAt: new Date() })
    .where(eq(mailDeliveries.providerId, providerId)).returning({ hash: mailDeliveries.recipientHash })
  if (row?.hash && state !== "delivered") {
    await tx.insert(mailSuppressions).values({ recipientHash: row.hash, reason: state })
      .onConflictDoNothing()
  }
}

export async function finishDelivery(id: string, round: number, result: TransportResult): Promise<DeliveryState> {
  return db.transaction(async (tx) => {
    if (result.providerId) await lockEvent(tx, result.providerId)
    const state = round >= MAX_ROUNDS && ["transient", "permanent"].includes(result.state)
      ? "exhausted" as const : result.state
    const [saved] = await tx.update(mailDeliveries).set({ state, providerId: result.providerId, updatedAt: new Date() })
      .where(and(eq(mailDeliveries.id, id), eq(mailDeliveries.state, "sending"), eq(mailDeliveries.rounds, round)))
      .returning({ id: mailDeliveries.id })
    if (!saved) return "sending" as const
    if (result.providerId) await reconcileEvents(tx, result.providerId)
    return state
  })
}

export async function acceptMailEvent(id: string, providerId: string, type: MailEventType) {
  return db.transaction(async (tx) => {
    await lockEvent(tx, providerId)
    const [inserted] = await tx.insert(mailEvents).values({ id, type, providerId })
      .onConflictDoNothing().returning({ id: mailEvents.id })
    if (inserted) await reconcileEvents(tx, providerId)
    return Boolean(inserted)
  })
}
