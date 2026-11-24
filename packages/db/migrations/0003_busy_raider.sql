CREATE TYPE "public"."agent_status" AS ENUM('planning', 'working', 'awaiting_approval', 'applied', 'discarded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."qa_status" AS ENUM('running', 'passed', 'failed', 'error');--> statement-breakpoint
CREATE TABLE "agent_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"tool" text NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"ok" boolean DEFAULT true NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"environment_id" uuid NOT NULL,
	"requested_by" text NOT NULL,
	"request" text NOT NULL,
	"status" "agent_status" DEFAULT 'planning' NOT NULL,
	"plan" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"base_design_id" uuid,
	"result_design_id" uuid,
	"pre_snapshot_id" uuid,
	"screenshots" jsonb,
	"ai_usage" jsonb,
	"error" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qa_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"environment_id" uuid NOT NULL,
	"design_id" uuid,
	"status" "qa_status" DEFAULT 'running' NOT NULL,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" jsonb,
	"current_step" text,
	"error" text,
	"triggered_by" text,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_session_id_agent_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_environment_id_site_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."site_environments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_runs" ADD CONSTRAINT "qa_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_runs" ADD CONSTRAINT "qa_runs_environment_id_site_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."site_environments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_actions_session_idx" ON "agent_actions" USING btree ("session_id","seq");--> statement-breakpoint
CREATE INDEX "agent_sessions_project_idx" ON "agent_sessions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "qa_runs_project_idx" ON "qa_runs" USING btree ("project_id");