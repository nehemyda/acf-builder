CREATE TABLE "ops_digests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"day" date NOT NULL,
	"stats" jsonb NOT NULL,
	"summary" jsonb,
	"source" text DEFAULT 'rule' NOT NULL,
	"ai_usage" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ops_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"design_id" uuid,
	"trigger_id" text NOT NULL,
	"kind" text NOT NULL,
	"fingerprint" text NOT NULL,
	"title" text NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"explanation" jsonb,
	"source" text DEFAULT 'rule' NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"ai_usage" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_digests" ADD CONSTRAINT "ops_digests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_digests_org_day_uq" ON "ops_digests" USING btree ("organization_id","day");--> statement-breakpoint
CREATE INDEX "ops_incidents_org_created_idx" ON "ops_incidents" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "ops_incidents_fingerprint_idx" ON "ops_incidents" USING btree ("fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "ops_incidents_trigger_uq" ON "ops_incidents" USING btree ("trigger_id");--> statement-breakpoint
-- Tenant isolation (migration 0008): each agency sees only its own incidents and digests.
ALTER TABLE "ops_incidents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant" ON "ops_incidents" USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
ALTER TABLE "ops_digests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant" ON "ops_digests" USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
-- Digests are a record of what was reported: never changed or deleted.
CREATE TRIGGER ops_digests_append_only BEFORE DELETE OR UPDATE ON "ops_digests" FOR EACH ROW EXECUTE FUNCTION acfb_block_mutation();
