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
- In workflows, register signal/update handlers **before the first `await`** (an update sent right after start is otherwise rejected), and make handlers wait for state that loads later.
- Changing what a workflow *does* (adding/removing/reordering activities or loops) must use `wf.patched("name")` so in-flight runs replay deterministically.
- Workflow code is loaded by file path: `pnpm dev` watches `apps/worker/src` and `packages/shared`; restarting a long-running project workflow (terminate + start) is safe — it resumes from the DB status.
- Every state-changing action writes an `audit_logs` row (actor: user / system / ai_agent).
- `form_submissions`, `designs`, `approvals`, `audit_logs`, `agent_actions` are append-only.
- Take a snapshot before any destructive WordPress operation (agent edit, restore, rebuild).
- AI output is always validated against the Zod schema in `packages/design-spec`; invalid → retry (max 3) → fail visibly.
- AI never invents facts (prices, credentials, reviews, awards) — use `[[NEEDS CONTENT: ...]]`.
- Keep Gemini output schemas small: one page of content or one section per call. A schema covering a whole page of sections + tokens is rejected ("too many states"). Gemini also doesn't enforce max lengths — `repairToSchema` in `packages/ai` trims/fixes before validating.
- Every AI step needs a non-AI fallback (starter design / starter section) so a single bad response never fails a whole design.
- Each section = Zod schema + React component (`packages/sections`) + PHP template/ACF layout (`packages/acf-compiler`). Change all three together.
- ACF field keys are stable: `field_acfb_{section}_{field}`.
- Preview ↔ WordPress parity: `wordpress/starter-theme/inc/sections.php` mirrors `packages/sections` class-for-class. Change both together, keep class strings literal in PHP (Tailwind scans them; never build class names inside `printf`), then run `pnpm parity <projectId>`.
- ACF field groups and the import payload are generated from the Design Spec Zod schemas (`packages/acf-compiler`) — never hand-edit `acf-json/`.
- The AI agent only edits the Design Spec through typed operations (`packages/ai/src/agent.ts`) — never raw files, SQL or WP-CLI. Snapshot first; changes stay only after an Admin approves; discard/failure restores.
- QA (`apps/worker/src/qa/activities.ts`) is the safety net: when it finds a problem in generated sites, fix the generator (section components, validator, plugin setup), not just the one site.
- Site operations go through `apps/worker/src/sites/activities.ts`; each step must be idempotent and record itself in `site_environments.steps`. Snapshot before anything destructive.
- Tenant isolation through `organization_id` + Postgres RLS on every tenant table.

## Conventions

- TypeScript strict, pnpm workspaces, Turborepo.
- Next.js App Router, Tailwind, shadcn/ui. Drizzle ORM. Zod for all external input.
- Long-running work = Temporal workflow/activity, never inside a request handler.
- PHP: WordPress coding standards; theme escapes all output (`esc_html`, `esc_url`, `wp_kses_post`).
