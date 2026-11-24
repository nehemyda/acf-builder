# ACF Builder

Platform that turns a client's Content Creation (CC) form into an AI-designed, ACF Pro–based WordPress site, with approvals, automatic provisioning, QA, backups, and an AI edit agent.

**Read first:** `docs/README.md`. The workflow map (`docs/02-workflow.md`) and design spec (`docs/04-design-spec-and-sections.md`) are the source of truth.

## Hard constraints

- **Local only.** Everything runs on the developer's Mac via Colima/Docker. No cloud services. Only outside calls: Gemini API, ACF Pro Composer/activation, Google Fonts, optional stock photo API.
- **AI = Gemini**, always through `packages/ai` (Vercel AI SDK). Never call a provider SDK from anywhere else.
- **Secrets** (`GEMINI_API_KEY`, `ACF_PRO_KEY`, etc.) live only in `.env`. Never commit, log, print, or put them in code, tests, or docs. Never ask the user to paste keys into chat.
- **Cloud-ready:** infrastructure (Docker, MariaDB, storage, routing, backups) is accessed only through interfaces in `packages/wp`, `packages/backup`, `packages/shared`.

## Rules

- `projects.status` changes **only** via the Temporal `ProjectWorkflow` (signals). UI/API never writes it directly.
- Every state-changing action writes an `audit_logs` row (actor: user / system / ai_agent).
- `form_submissions`, `designs`, `approvals`, `audit_logs`, `agent_actions` are append-only.
- Take a snapshot before any destructive WordPress operation (agent edit, restore, rebuild).
- AI output is always validated against the Zod schema in `packages/design-spec`; invalid → retry (max 3) → fail visibly.
- AI never invents facts (prices, credentials, reviews, awards) — use `[[NEEDS CONTENT: ...]]`.
- Keep Gemini output schemas small: one page of content or one section per call. A schema covering a whole page of sections + tokens is rejected ("too many states"). Gemini also doesn't enforce max lengths — `repairToSchema` in `packages/ai` trims/fixes before validating.
- Every AI step needs a non-AI fallback (starter design / starter section) so a single bad response never fails a whole design.
- Each section = Zod schema + React component (`packages/sections`) + PHP template/ACF layout (`packages/acf-compiler`). Change all three together.
- ACF field keys are stable: `field_acfb_{section}_{field}`.
- Tenant isolation through `organization_id` + Postgres RLS on every tenant table.

## Conventions

- TypeScript strict, pnpm workspaces, Turborepo.
- Next.js App Router, Tailwind, shadcn/ui. Drizzle ORM. Zod for all external input.
- Long-running work = Temporal workflow/activity, never inside a request handler.
- PHP: WordPress coding standards; theme escapes all output (`esc_html`, `esc_url`, `wp_kses_post`).
