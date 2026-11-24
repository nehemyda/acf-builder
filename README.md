# ACF Builder

From a client's Content Creation (CC) form to an AI-designed, ACF Pro–based WordPress site.
Everything runs locally on one Mac. Planning docs: [docs/README.md](docs/README.md).

## Status

**Phase 1 (Foundation) — done:** auth & roles, multi-tenant orgs, client portal, 7-step CC form (3 industries, autosave, uploads, completeness score), admin pipeline, review (approve / request changes with per-field flags / reject), hold / resume / cancel, Temporal `ProjectWorkflow` as the only writer of project status, append-only audit log, in-app + email notifications.

**Phase 2 (AI Design) — done:** Design Spec schema + validators (WCAG contrast auto-fix, link checks), 15-section React library (38 variants, no client JS), starter (no-AI) design from the CC form, Gemini generation (plan → per-page content, schema repair, starter fallback per section), Playwright screenshots (1440/768/375), AI self-review of its own screenshots (≤2 loops), preview with device toggle + pinned comments, per-page and full-design approval, revision rounds, AI revision per section, version history, signed preview tokens.

**Phase 3 (Build) — done:** MariaDB + Traefik + WordPress container per site, WP-CLI install, Composer plugin bundle (ACF Pro with license activation, Rank Math, Safe SVG), starter theme whose PHP sections mirror the React preview class-for-class, ACF field groups generated from the Design Spec schemas, content import (pages, sections, Theme Options, menu, media, SEO), git repo per site, restic snapshots (pre/post build, manual, pre-restore) with one-click restore, admin Site panel (live steps, staging link, credentials on demand, retry / rebuild). Measured parity with the approved preview: 0.02–0.09% pixel difference.

**Phase 4 (QA + AI agent) — done:** automated QA after every build and AI edit (visual parity at 3 widths, axe accessibility, Lighthouse on every page, SEO basics, internal links, real contact-form submission checked in Mailpit, PHP/console errors, missing-content placeholders) with a QA report page; AI edit agent (plain-language request → typed plan → snapshot → staging deploy → field diff + before/after screenshots → approve or discard/restore), durable approval wait in Temporal, append-only agent log. QA caught and fixed 3 real accessibility/SEO bugs in the generated sites.

**Phase 5 (Launch + demo) — done:** Launch (staging → separate live site with URL rewrite, search engines on, snapshots) and Publish staging → live with automatic rollback; stock photos from Unsplash/Pexels (key in `.env`); System health page; `pnpm demo:seed` backup project; demo script v1.0 (docs/07). Agent guardrails: broken links introduced by the AI are repaired or rejected.

**After the demo (needs cloud):** real domains + SSL, Kubernetes, billing (Stripe), care plans / scheduled updates, white-label agencies, Postgres row-level security.

## Run it

Needs: Homebrew, Node 24+. One-time install:

```bash
brew install colima docker docker-compose docker-buildx pnpm composer temporal mkcert restic
```

Each session, in separate terminals:

```bash
colima start --cpu 4 --memory 8 --disk 60
```

```bash
pnpm infra:up        # Postgres, Redis, S3 (SeaweedFS), Mailpit
```

```bash
pnpm temporal        # Temporal dev server (UI: http://localhost:8233)
```

```bash
pnpm dev             # web (http://localhost:3000) + worker
```

First time only:

```bash
cp .env.example .env   # then set APP_ENCRYPTION_KEY and BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm install && pnpm db:migrate && pnpm db:seed
pnpm demo:seed     # optional: builds the "Golden Fork" demo backup project (~10 min)
```

Demo logins are created by the seed — see `apps/web/scripts/seed.ts` (local test accounts only).

## Local services

| What | Where |
|---|---|
| App | http://localhost:3000 |
| Temporal UI | http://localhost:8233 |
| Mailpit (all outgoing email) | http://localhost:8025 |
| Postgres | localhost:**5433** (5432 is left free for your own Postgres) |
| Redis | localhost:**6380** |
| S3 API (SeaweedFS) | http://localhost:9000 |
| WordPress sites (Traefik) | http://{slug}-staging.acfb.localhost:8088 (dashboard: http://localhost:8089) |
| Live sites | http://{slug}.acfb.localhost:8088 |
| System health | http://localhost:3000/admin/health |
| MariaDB | localhost:3307 |

## Layout

```
apps/web        Next.js 16 — portal, admin, API routes (reads .env via symlink to root .env)
apps/worker     Temporal worker — workflows (deterministic) + activities (DB, email)
packages/db     Drizzle schema, migrations, audit helper, query ops
packages/shared Status map + transition rules, roles (used by web AND workflows)
packages/industries  CC form templates per industry, completeness scoring
infra/          docker-compose + SeaweedFS S3 credentials
docs/           Planning docs (source of truth)
```

## Rules worth knowing

- Project status changes **only** through the Temporal workflow (`lib/temporal.ts → transitionProject`).
- Import query helpers (`eq`, `and`, …) from `@acfb/db`, never from `drizzle-orm` directly (avoids duplicate drizzle copies).
- `audit_logs` and `approvals` are append-only — enforced by a database trigger.
- Secrets live only in the root `.env` (git-ignored). Gemini and ACF Pro keys are added by you in Phase 2/3.
