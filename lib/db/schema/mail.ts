import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core"

export type MailKind = "contact" | "waitlist" | "welcome" | "reset" | "verify" | "signin"
export type DeliveryState = "pending" | "sending" | "disabled" | "transient" | "permanent" |
  "accepted" | "delivered" | "bounced" | "complained" | "suppressed" | "expired" | "exhausted"

export const mailDeliveries = pgTable("mail_deliveries", {
  id: text("id").primaryKey(),
  kind: text("kind").$type<MailKind>().notNull(),
  state: text("state").$type<DeliveryState>().default("pending").notNull(),
  rounds: integer("rounds").default(0).notNull(),
  recipientHash: text("recipient_hash"),
  providerId: text("provider_id").unique(),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  updated: index("mail_deliveries_updated_idx").on(t.updatedAt),
}))

export type MailEventType = "delivered" | "bounced" | "complained"

export const mailEvents = pgTable("mail_events", {
  id: text("id").primaryKey(),
  providerId: text("provider_id").notNull(),
  type: text("type").$type<MailEventType>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  provider: index("mail_events_provider_idx").on(t.providerId),
  received: index("mail_events_received_idx").on(t.receivedAt),
}))

export const mailSuppressions = pgTable("mail_suppressions", {
  recipientHash: text("recipient_hash").primaryKey(),
  reason: text("reason").$type<"bounced" | "complained">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})
