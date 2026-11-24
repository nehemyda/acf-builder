ALTER TYPE "public"."project_status" ADD VALUE 'launching' BEFORE 'live';--> statement-breakpoint
ALTER TYPE "public"."snapshot_reason" ADD VALUE 'pre_publish' BEFORE 'nightly';--> statement-breakpoint
ALTER TYPE "public"."snapshot_reason" ADD VALUE 'published' BEFORE 'nightly';