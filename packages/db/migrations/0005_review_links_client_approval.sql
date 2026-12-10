CREATE TABLE "review_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_enc" text NOT NULL,
	"created_by" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "approvals" ALTER COLUMN "by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "design_comments" ALTER COLUMN "author_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "review_link_id" uuid;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "guest_name" text;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "guest_email" text;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "review_link_id" uuid;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "guest_name" text;--> statement-breakpoint
ALTER TABLE "design_comments" ADD COLUMN "guest_email" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "require_client_approval" boolean;--> statement-breakpoint
ALTER TABLE "review_links" ADD CONSTRAINT "review_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_links" ADD CONSTRAINT "review_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_links" ADD CONSTRAINT "review_links_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_links_project_idx" ON "review_links" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_review_link_id_fk" FOREIGN KEY ("review_link_id") REFERENCES "public"."review_links"("id");--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_review_link_id_fk" FOREIGN KEY ("review_link_id") REFERENCES "public"."review_links"("id");--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_actor_check" CHECK ("by_user_id" IS NOT NULL OR ("review_link_id" IS NOT NULL AND "guest_name" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_author_check" CHECK ("author_id" IS NOT NULL OR ("review_link_id" IS NOT NULL AND "guest_name" IS NOT NULL));
