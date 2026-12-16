ALTER TABLE "audit_logs" ADD COLUMN "actor_kind" text;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "outcome" text;--> statement-breakpoint
CREATE INDEX "idx_audit_logs_recent" ON "audit_logs" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_cms_entries_recent" ON "cms_entries" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "idx_verifications_expires" ON "verifications" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_rate_limit_reset" ON "rate_limit_buckets" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "idx_media_assets_recent" ON "media_assets" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_media_assets_thumbnail" ON "media_assets" USING btree ("thumbnail_key");