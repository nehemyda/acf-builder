-- One website (order) per client. A business that wants a second website gets a separate order:
-- a new client entry (own AG-ID) with its own website (own order ID).
--
-- Existing clients with several websites are split: the client keeps one website (the live one,
-- else the one named like the business, else the first), and every other website moves to a new
-- client with the same business details. Portal logins stay with the original client.
DO $$
DECLARE
  r record;
  new_client uuid;
BEGIN
  FOR r IN
    SELECT p.id AS project_id, p.created_at AS project_created, c.organization_id, c.business_name, c.contact_name, c.contact_email, c.contact_phone
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    WHERE p.id <> (
      SELECT k.id FROM projects k
      WHERE k.client_id = c.id
      ORDER BY (k.status = 'live') DESC, (k.name = c.business_name) DESC, k.created_at, k.id
      LIMIT 1
    )
    ORDER BY p.created_at, p.id
  LOOP
    INSERT INTO clients (organization_id, business_name, contact_name, contact_email, contact_phone, created_at, updated_at)
    VALUES (r.organization_id, r.business_name, r.contact_name, r.contact_email, r.contact_phone, r.project_created, now())
    RETURNING id INTO new_client;
    UPDATE projects SET client_id = new_client WHERE id = r.project_id;
  END LOOP;
END
$$;--> statement-breakpoint
DROP INDEX "projects_client_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "projects_client_uq" ON "projects" USING btree ("client_id");
