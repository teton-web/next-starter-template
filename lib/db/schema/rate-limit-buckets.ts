import { pgTable, text, timestamp, integer, index } from "drizzle-orm/pg-core"

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(),
  requestCount: integer("request_count").notNull().default(0),
  resetAt: timestamp("reset_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  resetIdx: index("idx_rate_limit_reset").on(table.resetAt),
}))
