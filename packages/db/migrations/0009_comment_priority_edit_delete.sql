CREATE TYPE "public"."comment_priority" AS ENUM('none', 'low', 'medium', 'high');--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "priority" "comment_priority" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "deleted_at" timestamp with time zone;