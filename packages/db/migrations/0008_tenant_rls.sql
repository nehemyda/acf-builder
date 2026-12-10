-- Tenant isolation with Postgres Row Level Security (CLAUDE.md: "organization_id + Postgres RLS on
-- every tenant table").
--
-- * The web app runs as role acfb_app (no superuser, no BYPASSRLS): every query only sees rows of
--   the agency in its context (app.org_id / app.user_id / app.review_token, set per connection by
--   packages/db). No context → no rows (fail closed).
-- * The worker, migrations and scripts connect as the owner and act for the system (RLS not forced).
-- * Global tables (better-auth user/session/account/verification, form_templates) have no tenant.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'acfb_app') THEN
    CREATE ROLE acfb_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;--> statement-breakpoint
GRANT acfb_app TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO acfb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO acfb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO acfb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO acfb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO acfb_app;--> statement-breakpoint

-- Request context (empty string / unset → NULL → matches nothing).
CREATE OR REPLACE FUNCTION acfb_org() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.org_id', true), '')::uuid $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION acfb_user() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.user_id', true), '') $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION acfb_review_token() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.review_token', true), '') $$;--> statement-breakpoint

-- Narrow lookups for public paths that start without a signed-in user (signed render keys,
-- asset keys). They reveal only which agency owns an id, so the caller can set its context.
CREATE OR REPLACE FUNCTION acfb_design_org(design uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT p.organization_id FROM designs d JOIN projects p ON p.id = d.project_id WHERE d.id = design $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION acfb_asset_org(asset uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT organization_id FROM assets WHERE id = asset $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION acfb_project_org(project uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT organization_id FROM projects WHERE id = project $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_design_org(uuid), acfb_asset_org(uuid), acfb_project_org(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_design_org(uuid), acfb_asset_org(uuid), acfb_project_org(uuid) TO acfb_app;--> statement-breakpoint

-- Agency tables (organization_id).
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON organizations FOR ALL
  USING (id = acfb_org() OR id IN (SELECT organization_id FROM memberships WHERE user_id = acfb_user()))
  WITH CHECK (id = acfb_org());--> statement-breakpoint

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON memberships FOR ALL
  USING (organization_id = acfb_org() OR user_id = acfb_user())
  WITH CHECK (organization_id = acfb_org());--> statement-breakpoint

ALTER TABLE clients ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON clients FOR ALL USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON projects FOR ALL USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON assets FOR ALL USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON audit_logs FOR ALL USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint
ALTER TABLE sites ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON sites FOR ALL USING (organization_id = acfb_org()) WITH CHECK (organization_id = acfb_org());--> statement-breakpoint

-- Public review links: also readable by the holder of the token (hash) before the agency is known.
ALTER TABLE review_links ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON review_links FOR ALL
  USING (organization_id = acfb_org() OR token_hash = acfb_review_token())
  WITH CHECK (organization_id = acfb_org());--> statement-breakpoint

-- Per-user.
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON notifications FOR ALL USING (user_id = acfb_user()) WITH CHECK (user_id = acfb_user());--> statement-breakpoint

-- Project children.
ALTER TABLE form_submissions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON form_submissions FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON approvals FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE workflow_runs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON workflow_runs FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE designs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON designs FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE design_comments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON design_comments FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE qa_runs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON qa_runs FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON agent_sessions FOR ALL
  USING (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()))
  WITH CHECK (project_id IN (SELECT id FROM projects WHERE organization_id = acfb_org()));--> statement-breakpoint

-- Site children.
ALTER TABLE site_environments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON site_environments FOR ALL
  USING (site_id IN (SELECT id FROM sites WHERE organization_id = acfb_org()))
  WITH CHECK (site_id IN (SELECT id FROM sites WHERE organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE deployments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON deployments FOR ALL
  USING (environment_id IN (SELECT e.id FROM site_environments e JOIN sites s ON s.id = e.site_id WHERE s.organization_id = acfb_org()))
  WITH CHECK (environment_id IN (SELECT e.id FROM site_environments e JOIN sites s ON s.id = e.site_id WHERE s.organization_id = acfb_org()));--> statement-breakpoint
ALTER TABLE snapshots ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON snapshots FOR ALL
  USING (environment_id IN (SELECT e.id FROM site_environments e JOIN sites s ON s.id = e.site_id WHERE s.organization_id = acfb_org()))
  WITH CHECK (environment_id IN (SELECT e.id FROM site_environments e JOIN sites s ON s.id = e.site_id WHERE s.organization_id = acfb_org()));--> statement-breakpoint

-- Agent log.
ALTER TABLE agent_actions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant ON agent_actions FOR ALL
  USING (session_id IN (SELECT a.id FROM agent_sessions a JOIN projects p ON p.id = a.project_id WHERE p.organization_id = acfb_org()))
  WITH CHECK (session_id IN (SELECT a.id FROM agent_sessions a JOIN projects p ON p.id = a.project_id WHERE p.organization_id = acfb_org()));
