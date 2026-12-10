-- Leads: mark where each client came from, and let the public CC form notify a partner's staff.
ALTER TABLE "clients" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_source_ck" CHECK ("source" IN ('manual', 'cc_form'));--> statement-breakpoint

-- Backfill: clients whose website was created by the public form (audited with meta.source = public_form).
UPDATE "clients" c SET "source" = 'cc_form'
FROM "projects" p, "audit_logs" a
WHERE p."client_id" = c."id"
  AND a."entity_id" = p."id"::text
  AND a."action" = 'project.created'
  AND a."meta"->>'source' = 'public_form';--> statement-breakpoint

-- Notifications are private to their user under RLS, so the public form (which runs as its partner,
-- with no user) can't write them directly. This function notifies the staff of the partner in the
-- current RLS context only: it can't reach any other partner.
CREATE OR REPLACE FUNCTION acfb_notify_staff(p_type text, p_title text, p_body text, p_link text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF acfb_org() IS NULL THEN
    RETURN 0;
  END IF;
  INSERT INTO notifications (user_id, type, title, body, link)
  SELECT m.user_id, p_type, p_title, p_body, p_link
  FROM memberships m
  WHERE m.organization_id = acfb_org() AND m.role IN ('super_admin', 'admin', 'designer');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_notify_staff(text, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_notify_staff(text, text, text, text) TO acfb_app;
