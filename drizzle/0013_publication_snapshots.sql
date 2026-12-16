CREATE TABLE "cms_publications" (
	"id" text PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"locale_id" text NOT NULL,
	"entry_type" "cms_entry_type" NOT NULL,
	"slug" text NOT NULL,
	"route_path" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text,
	"body" text NOT NULL,
	"hero_media_id" text,
	"published_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cms_redirects" (
	"locale_id" text NOT NULL,
	"route_path" text NOT NULL,
	"entry_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cms_entries" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_entries" ADD COLUMN "redirect_previous" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_publications" ADD CONSTRAINT "cms_publications_id_cms_entries_id_fk" FOREIGN KEY ("id") REFERENCES "public"."cms_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_publications" ADD CONSTRAINT "cms_publications_locale_id_locales_id_fk" FOREIGN KEY ("locale_id") REFERENCES "public"."locales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_publications" ADD CONSTRAINT "cms_publications_hero_media_id_media_assets_id_fk" FOREIGN KEY ("hero_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_redirects" ADD CONSTRAINT "cms_redirects_locale_id_locales_id_fk" FOREIGN KEY ("locale_id") REFERENCES "public"."locales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_redirects" ADD CONSTRAINT "cms_redirects_entry_id_cms_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."cms_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_publication_path" ON "cms_publications" USING btree ("locale_id","route_path");--> statement-breakpoint
CREATE INDEX "idx_publication_type_date" ON "cms_publications" USING btree ("locale_id","entry_type","published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_redirect_path" ON "cms_redirects" USING btree ("locale_id","route_path");--> statement-breakpoint
CREATE INDEX "idx_redirect_entry" ON "cms_redirects" USING btree ("entry_id");
--> statement-breakpoint
-- Freeze only rows visible at migration time. Legacy naive timestamps are UTC.
INSERT INTO cms_publications (id, version, locale_id, entry_type, slug, route_path, title, excerpt, body,
  hero_media_id, published_at, updated_at)
SELECT id, version, locale_id, entry_type, slug, route_path, title, excerpt, body, hero_media_id,
  coalesce(published_at, updated_at) AT TIME ZONE 'UTC', updated_at AT TIME ZONE 'UTC'
FROM cms_entries WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= now());
--> statement-breakpoint
INSERT INTO media_usages (id, asset_id, entity_type, entity_id, field_key)
SELECT gen_random_uuid()::text, hero_media_id, 'cms_entry', id, 'live_hero'
FROM cms_publications WHERE hero_media_id IS NOT NULL;
--> statement-breakpoint
UPDATE cms_entries SET status = 'draft', published_at = NULL
WHERE status = 'published' AND publish_at > now();
--> statement-breakpoint
UPDATE cms_entries SET publish_at = NULL WHERE status = 'published' AND publish_at IS NOT NULL;
