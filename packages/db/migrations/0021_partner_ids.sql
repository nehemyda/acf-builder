-- IDs people read, quote and see in URLs (/admin/partners/{PID}/{AG-ID}/{ORD-ID}):
--   partner (organizations — a reseller / white-label agency): PID, e.g. "PRBS", from the name;
--   client  (clients — the business):                          AG-ID, e.g. "AG-N4XKQL3VLL", random;
--                                                              + optional Customer ID (the partner's own reference);
--   website (projects — one order):                            Order ID, e.g. "ORD-100042", sequential.
-- All unique across the platform (Customer ID: unique within its partner).

-- Client ID: "AG-" + 10 characters without look-alikes (no 0/O, 1/I). An ID, not a secret.
CREATE OR REPLACE FUNCTION acfb_ag_id() RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT 'AG-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  FROM generate_series(1, 10)
$$;--> statement-breakpoint

-- Order ID: sequential, so people can tell orders apart and roughly when they came in.
CREATE SEQUENCE IF NOT EXISTS acfb_order_seq START 100001;--> statement-breakpoint
GRANT USAGE ON SEQUENCE acfb_order_seq TO acfb_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION acfb_order_id() RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT 'ORD-' || nextval('acfb_order_seq')
$$;--> statement-breakpoint

-- Partner ID from a name: initials, filled up to 4 letters from the name; on a clash the end is
-- replaced with random letters. SECURITY DEFINER so the clash check sees every partner (the web
-- app runs under RLS); it returns only the code.
CREATE OR REPLACE FUNCTION acfb_partner_pid(partner_name text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  letters text := upper(regexp_replace(coalesce(partner_name, ''), '[^A-Za-z]', '', 'g'));
  initials text := upper(coalesce((SELECT string_agg(left(w, 1), '') FROM regexp_split_to_table(regexp_replace(coalesce(partner_name, ''), '[^A-Za-z ]', '', 'g'), '\s+') w WHERE w <> ''), ''));
  cand text;
  n int;
  tries int := 0;
BEGIN
  cand := left(initials || substr(letters, 2), 4);
  WHILE length(cand) < 4 LOOP
    cand := cand || substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1);
  END LOOP;
  WHILE EXISTS (SELECT 1 FROM organizations WHERE pid = cand) LOOP
    tries := tries + 1;
    n := least(4, 1 + tries / 20);
    cand := left(cand, 4 - n)
      || (SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1), '') FROM generate_series(1, n));
    IF tries > 200 THEN
      cand := cand || floor(random() * 100)::int;
    END IF;
  END LOOP;
  RETURN cand;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_partner_pid(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_partner_pid(text) TO acfb_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION acfb_partner_pid_fill() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.pid IS NULL OR NEW.pid = '' THEN
    NEW.pid := acfb_partner_pid(NEW.name);
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint

ALTER TABLE "clients" ADD COLUMN "ag_id" text DEFAULT acfb_ag_id() NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "customer_id" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "pid" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Existing websites get order IDs in the order they were created.
ALTER TABLE "projects" ADD COLUMN "order_id" text;--> statement-breakpoint
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM projects ORDER BY created_at, id LOOP
    UPDATE projects SET order_id = acfb_order_id() WHERE id = r.id;
  END LOOP;
  FOR r IN SELECT id, name FROM organizations ORDER BY created_at LOOP
    UPDATE organizations SET pid = acfb_partner_pid(r.name) WHERE id = r.id;
  END LOOP;
END
$$;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "order_id" SET DEFAULT acfb_order_id();--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "order_id" SET NOT NULL;--> statement-breakpoint
CREATE TRIGGER organizations_pid_fill BEFORE INSERT ON organizations FOR EACH ROW EXECUTE FUNCTION acfb_partner_pid_fill();--> statement-breakpoint
CREATE UNIQUE INDEX "clients_org_customer_uq" ON "clients" USING btree ("organization_id","customer_id");--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_ag_id_unique" UNIQUE("ag_id");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_pid_unique" UNIQUE("pid");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_order_id_unique" UNIQUE("order_id");--> statement-breakpoint

-- Partners list (super admin): aggregate numbers per partner, now with its PID. Counts and token
-- totals only, and only when the signed-in user is a super_admin; anyone else gets no rows.
DROP FUNCTION IF EXISTS acfb_platform_overview(timestamptz);--> statement-breakpoint
CREATE FUNCTION acfb_platform_overview(since timestamptz)
RETURNS TABLE (
  organization_id uuid,
  name text,
  slug text,
  pid text,
  created_at timestamptz,
  projects int,
  active int,
  live int,
  failed int,
  built int,
  clients int,
  design_in bigint,
  design_out bigint,
  ops_in bigint,
  ops_out bigint,
  open_incidents int
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    o.id, o.name, o.slug, o.pid, o.created_at,
    (SELECT count(*)::int FROM projects p WHERE p.organization_id = o.id),
    (SELECT count(*)::int FROM projects p WHERE p.organization_id = o.id AND p.status NOT IN ('live', 'cancelled', 'rejected')),
    (SELECT count(*)::int FROM projects p WHERE p.organization_id = o.id AND p.status = 'live'),
    (SELECT count(*)::int FROM projects p WHERE p.organization_id = o.id AND p.status IN ('design_failed', 'build_failed', 'qa_failed')),
    (SELECT count(DISTINCT a.entity_id)::int FROM audit_logs a
       WHERE a.organization_id = o.id AND a.action = 'project.status_changed' AND a.created_at >= since AND a.after->>'status' = 'ready_for_launch'),
    (SELECT count(*)::int FROM clients c WHERE c.organization_id = o.id),
    (SELECT coalesce(sum((d.ai_usage->>'inputTokens')::bigint), 0) FROM designs d JOIN projects p ON p.id = d.project_id
       WHERE p.organization_id = o.id AND d.created_at >= since),
    (SELECT coalesce(sum((d.ai_usage->>'outputTokens')::bigint), 0) FROM designs d JOIN projects p ON p.id = d.project_id
       WHERE p.organization_id = o.id AND d.created_at >= since),
    (SELECT coalesce(sum((x.ai_usage->>'inputTokens')::bigint), 0) FROM (
       SELECT ai_usage FROM ops_incidents WHERE organization_id = o.id AND created_at >= since
       UNION ALL SELECT ai_usage FROM ops_digests WHERE organization_id = o.id AND created_at >= since) x),
    (SELECT coalesce(sum((x.ai_usage->>'outputTokens')::bigint), 0) FROM (
       SELECT ai_usage FROM ops_incidents WHERE organization_id = o.id AND created_at >= since
       UNION ALL SELECT ai_usage FROM ops_digests WHERE organization_id = o.id AND created_at >= since) x),
    (SELECT count(*)::int FROM ops_incidents i WHERE i.organization_id = o.id AND i.state = 'open')
  FROM organizations o
  WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = acfb_user() AND m.role = 'super_admin')
  ORDER BY o.created_at
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_platform_overview(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_platform_overview(timestamptz) TO acfb_app;
--> statement-breakpoint
-- The public CC form is per partner: /start/{PID} (the old /start/{slug} keeps working).
CREATE OR REPLACE FUNCTION acfb_intake_org(agency text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT id FROM organizations WHERE (slug = agency OR pid = upper(agency)) AND COALESCE((settings->>'publicIntake')::boolean, true) LIMIT 1 $$;
