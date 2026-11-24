CREATE TYPE "public"."design_source" AS ENUM('ai_generate', 'ai_revision', 'starter', 'manual_edit', 'agent_edit');--> statement-breakpoint
CREATE TYPE "public"."design_status" AS ENUM('generating', 'ready', 'failed', 'superseded');--> statement-breakpoint
CREATE TABLE "design_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"design_id" uuid NOT NULL,
	"page_slug" text NOT NULL,
	"section_id" text,
	"anchor" jsonb,
	"body" text NOT NULL,
	"author_id" text NOT NULL,
	"parent_id" uuid,
	"round" integer DEFAULT 0 NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_in_design_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "designs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"spec" jsonb,
	"source" "design_source" NOT NULL,
	"parent_design_id" uuid,
	"status" "design_status" DEFAULT 'generating' NOT NULL,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"self_review" jsonb,
	"screenshots" jsonb,
	"ai_usage" jsonb,
	"error" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "approved_design_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "current_design_id" uuid;--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_design_id_designs_id_fk" FOREIGN KEY ("design_id") REFERENCES "public"."designs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "designs" ADD CONSTRAINT "designs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_comments_project_idx" ON "design_comments" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "design_comments_design_idx" ON "design_comments" USING btree ("design_id");--> statement-breakpoint
CREATE UNIQUE INDEX "designs_project_version_uq" ON "designs" USING btree ("project_id","version");