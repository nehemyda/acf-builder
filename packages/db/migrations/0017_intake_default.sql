-- Short public form link (/start): the agency whose form it opens, when PUBLIC_FORM_AGENCY isn't set —
-- the oldest agency with its public form open. Returns only a slug.
CREATE OR REPLACE FUNCTION acfb_intake_default() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT slug FROM organizations WHERE COALESCE((settings->>'publicIntake')::boolean, true) ORDER BY created_at LIMIT 1 $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_intake_default() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_intake_default() TO acfb_app;
