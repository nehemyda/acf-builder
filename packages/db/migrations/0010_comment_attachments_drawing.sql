ALTER TABLE "design_comments" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "drawing" jsonb;