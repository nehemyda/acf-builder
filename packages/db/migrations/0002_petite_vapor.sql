CREATE TYPE "public"."deployment_trigger" AS ENUM('build', 'agent', 'restore', 'manual', 'promote');--> statement-breakpoint
CREATE TYPE "public"."env_name" AS ENUM('staging', 'live');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'success', 'failed');--> statement-breakpoint
CREATE TYPE "public"."site_status" AS ENUM('provisioning', 'ready', 'live', 'error', 'archived');--> statement-breakpoint
CREATE TYPE "public"."snapshot_reason" AS ENUM('provisioned', 'built', 'pre_agent', 'pre_restore', 'pre_build', 'launch', 'nightly', 'manual');--> statement-breakpoint
CREATE TABLE "deployments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment_id" uuid NOT NULL,
	"design_id" uuid,
	"from_commit" text,
	"to_commit" text,
	"trigger" "deployment_trigger" NOT NULL,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_environments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"name" "env_name" NOT NULL,
	"host" text NOT NULL,
	"url" text NOT NULL,
	"container_name" text NOT NULL,
	"volume_name" text NOT NULL,
	"db_name" text NOT NULL,
	"db_user" text NOT NULL,
	"db_password_enc" text NOT NULL,
	"media" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"current_step" text,
	"theme_commit" text,
	"design_id" uuid,
	"wp_version" text,
	"php_version" text,
	"last_built_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"git_repo_path" text NOT NULL,
	"wp_admin_user" text NOT NULL,
	"wp_admin_password_enc" text NOT NULL,
	"status" "site_status" DEFAULT 'provisioning' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_project_id_unique" UNIQUE("project_id"),
	CONSTRAINT "sites_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment_id" uuid NOT NULL,
	"reason" "snapshot_reason" NOT NULL,
	"restic_snapshot_id" text NOT NULL,
	"theme_commit" text,
	"design_id" uuid,
	"size_bytes" integer,
	"note" text,
	"created_by" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_environment_id_site_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."site_environments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_environments" ADD CONSTRAINT "site_environments_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snapshots" ADD CONSTRAINT "snapshots_environment_id_site_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."site_environments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deployments_env_idx" ON "deployments" USING btree ("environment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_env_site_name_uq" ON "site_environments" USING btree ("site_id","name");--> statement-breakpoint
CREATE INDEX "snapshots_env_idx" ON "snapshots" USING btree ("environment_id");