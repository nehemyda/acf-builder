-- Public CC form (/start/<agency>): the page starts without a session, so it can't read
-- organizations under RLS. This narrow lookup returns only the agency id for a slug whose public
-- form is enabled (settings.publicIntake, default on); the caller then sets its context.
CREATE OR REPLACE FUNCTION acfb_intake_org(agency text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT id FROM organizations WHERE slug = agency AND COALESCE((settings->>'publicIntake')::boolean, true) $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION acfb_intake_org(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION acfb_intake_org(text) TO acfb_app;
