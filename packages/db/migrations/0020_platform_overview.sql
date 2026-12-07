-- Platform dashboard (super_admin only): one row of aggregate numbers per agency.
-- The web app runs as acfb_app under RLS and can't read other agencies' rows, so this narrow
-- SECURITY DEFINER function returns ONLY counts and token totals (no names of clients or projects,
-- no content), and only when the signed-in user (app.user_id) is a super_admin. Anyone else gets no rows.
CREATE OR REPLACE FUNCTION acfb_platform_overview(since timestamptz)
RETURNS TABLE (
  organization_id uuid,
  name text,
  slug text,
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
    o.id, o.name, o.slug, o.created_at,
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
