import { pgTable, text, timestamp, integer, index, uniqueIndex } from "drizzle-orm/pg-core"
import { cmsEntries } from "./cms-entries"
import { cmsEntryType } from "./enums"
import { locales } from "./locales"
import { mediaAssets } from "./media-assets"

// The public read model. A withdrawn row reserves its last path until deliberate deletion.
export const cmsPublications = pgTable("cms_publications", {
  id: text("id").primaryKey().references(() => cmsEntries.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  localeId: text("locale_id").notNull().references(() => locales.id, { onDelete: "restrict" }),
  entryType: cmsEntryType("entry_type").notNull(),
  slug: text("slug").notNull(),
  routePath: text("route_path").notNull(),
  title: text("title").notNull(),
  excerpt: text("excerpt"),
  body: text("body").notNull(),
  heroMediaId: text("hero_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("uq_publication_path").on(t.localeId, t.routePath),
  index("idx_publication_type_date").on(t.localeId, t.entryType, t.publishedAt),
])

// Point to an entry ID, never to an arbitrary URL or another redirect.
export const cmsRedirects = pgTable("cms_redirects", {
  localeId: text("locale_id").notNull().references(() => locales.id, { onDelete: "restrict" }),
  routePath: text("route_path").notNull(),
  entryId: text("entry_id").notNull().references(() => cmsEntries.id, { onDelete: "cascade" }),
}, (t) => [
  uniqueIndex("uq_redirect_path").on(t.localeId, t.routePath),
  index("idx_redirect_entry").on(t.entryId),
])
