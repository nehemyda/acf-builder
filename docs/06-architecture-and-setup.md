# 06 — Architecture & Local Setup

**Status:** Draft v0.1 — **planned; nothing installed yet**
Everything runs on one Mac (Apple M2, 16 GB RAM). Built **cloud-ready**: the same containers and code move to cloud by changing config.

---

## 1. System overview

```mermaid
flowchart LR
    subgraph Browser
        C[Client portal]
        A[Admin dashboard]
        P[Preview sites]
        W[WordPress sites]
    end

    T[Traefik<br/>*.acfb.localhost + mkcert HTTPS]
    C & A & P & W --> T

    subgraph Platform
        WEB[web<br/>Next.js]
        WK[worker<br/>Temporal worker, Node]
        TMP[Temporal dev server]
        PG[(Postgres)]
        RD[(Redis)]
        MIN[(SeaweedFS<br/>S3 storage)]
        MP[Mailpit]
    end

    subgraph Sites["WordPress sites (created on demand)"]
        WP1[site-a staging]
        WP2[site-a live]
        MDB[(MariaDB<br/>1 DB per env)]
    end

    T --> WEB
    T --> WP1 & WP2
    WEB --> PG & RD & MIN & TMP
    TMP --> WK
    WK --> PG & MIN & MP
    WK -->|Docker API| WP1 & WP2
    WK --> MDB
    WP1 & WP2 --> MDB
    WK -->|HTTPS| GEM[Gemini API]
    WP1 -->|Composer| ACF[ACF Pro server]
```

**Only outside calls:** Gemini API, ACF Pro download/activation, Google Fonts, stock photo API (Unsplash/Pexels, optional).

## 2. Technology

| Layer | Local (demo) | Cloud later |
|---|---|---|
| Container runtime | **Colima** + Docker CLI + Compose | Kubernetes (EKS or k3s) |
| Web app | **Next.js** (App Router, TypeScript) + Tailwind + shadcn/ui | same |
| Auth | **Better Auth** (orgs, roles, 2FA) | same (or WorkOS for SSO) |
| Database | **Postgres 17** container | RDS / Supabase |
| ORM | **Drizzle** | same |
| Workflows | **Temporal dev server** (`temporal server start-dev`) | Temporal Cloud / self-hosted |
| Fast jobs, cache | **Redis** container (BullMQ) | managed Redis |
| File storage | **SeaweedFS** (S3 API; MinIO stopped publishing Docker images) | S3 / R2 |
| AI | **Gemini** via **Vercel AI SDK** (`packages/ai`) | any provider, config switch |
| WordPress | **Docker container per env** (official `wordpress:php8.3-apache` + WP-CLI, `wordpress/image`); files in a Docker named volume (Colima file sharing ignores ownership, so bind mounts break uploads) | same image on K8s |
| WP databases | **MariaDB 11** container, 1 DB per env | Aurora / managed MySQL |
| Plugins | Composer (`wpackagist` + ACF Pro Composer repo) | same |
| Routing | **Traefik** on port **8088** (`{slug}-staging.acfb.localhost:8088`; HTTP only locally — 8080 was taken on the dev Mac) | Cloudflare for SaaS |
| Site git repos | Local bare repos in `data/git/` (Gitea optional) | GitHub / Gitea |
| Backups | **Restic** → S3 storage | Restic → S3 |
| QA | **Playwright**, **odiff**, **Lighthouse**, **axe-core**, **linkinator** | same |
| Email | **Mailpit** (catches all mail) | Resend / Postmark |
| Realtime UI updates | Server-Sent Events from Next.js + Redis pub/sub | same |
| Monorepo | **pnpm** workspaces + **Turborepo** | same |

## 3. Repository layout (planned)

```
acf-builder/
├── apps/
│   ├── web/                 # Next.js: client portal, admin, preview renderer, API
│   └── worker/              # Temporal worker: all workflows + activities
├── packages/
│   ├── db/                  # Drizzle schema, migrations, seed
│   ├── design-spec/         # Zod schema for Design Spec + validators (contrast, limits)
│   ├── sections/            # 15 React section components (preview)
│   ├── tokens/              # Design tokens → CSS variables (shared by preview + WP)
│   ├── acf-compiler/        # Spec → PHP templates + ACF JSON + CSS
│   ├── industries/          # Industry profiles + CC form templates (JSON)
│   ├── ai/                  # Gemini via AI SDK: prompts, generate, self-review, agent tools
│   ├── wp/                  # Docker + WP-CLI + MariaDB operations
│   ├── qa/                  # Playwright, odiff, Lighthouse, axe, link checks
│   ├── backup/              # Restic snapshot/restore
│   └── shared/              # types, utils, audit logger, encryption
├── wordpress/
│   ├── image/               # Dockerfile for WP container
│   ├── starter-theme/       # base theme: page loop, section templates, Theme Options
│   └── composer.json        # plugin stack incl. ACF Pro
├── infra/
│   ├── docker-compose.yml   # whole platform
│   └── traefik/             # routing + certs
├── data/                    # (gitignored) volumes, site repos, backups
├── docs/
├── .env.example
└── CLAUDE.md
```

## 4. Local URLs

| URL | What |
|---|---|
| `https://app.acfb.localhost` | Platform (client portal + admin) |
| `https://preview-{designId}.acfb.localhost` | Design preview |
| `https://{slug}-staging.acfb.localhost` | WP staging |
| `https://{slug}.acfb.localhost` | WP "live" |
| `https://mail.acfb.localhost` | Mailpit inbox |
| `http://localhost:9000` | S3 API (SeaweedFS) |
| `http://localhost:8233` | Temporal UI |

`*.localhost` resolves to 127.0.0.1 automatically in **Chrome** and **Firefox**. Use Chrome for the demo. (Safari/CLI tools may need a `dnsmasq` entry — optional.)

## 5. WordPress plugin stack (every site)

| Plugin | Why |
|---|---|
| **ACF Pro** | Fields, Flexible Content, Options pages (Composer + license key) |
| **Rank Math** (or Yoast) | SEO meta from the Design Spec |
| Theme contact form | Built into the theme (`admin-post` handler → `wp_mail`) — no form plugin needed |
| Theme SMTP hook | `phpmailer_init` → Mailpit (container `mailpit` on network `acfb-sites`) |
| **Safe SVG** | Logo uploads |
| Image optimization (e.g. **Converter for Media**) | WebP |
| Caching | Skipped locally (Redis object cache + page cache in cloud) |

Standard install steps: core install → admin user → timezone/permalinks (`/%postname%/`) → delete Hello Dolly, Akismet, sample post/page → install stack → activate ACF Pro license → activate starter theme → `blog_public=0` on staging.

## 6. Resource budget (16 GB Mac)

| Item | RAM |
|---|---|
| macOS + browser + editor | ~6 GB |
| Colima VM | **8 GB** (4 CPU) |
| ↳ Platform (Postgres, Redis, S3 storage, Temporal, Traefik, Mailpit, MariaDB) | ~2 GB |
| ↳ Next.js + worker + Playwright | ~2.5 GB |
| ↳ WP environments (~200 MB each) | ~3 GB → **~8 environments = 4 sites** (staging + live) |

Disk: ~20–30 GB for images, volumes, and backups. Old demo sites can be archived to free space.

## 7. Secrets (`.env`)

```bash
# AI
GEMINI_API_KEY=            # you fill this in — never commit
AI_MODEL_DESIGN=gemini-pro-latest    # alias for the newest stable Pro (gemini-1.5-* are retired)
AI_MODEL_FAST=gemini-flash-latest
# WordPress
ACF_PRO_KEY=               # you fill this in — never commit
# App
APP_ENCRYPTION_KEY=        # generated at setup
BETTER_AUTH_SECRET=        # generated at setup
DATABASE_URL=postgres://acfb:acfb@localhost:5433/acfb
REDIS_URL=redis://localhost:6380
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY=acfb
S3_SECRET_KEY=             # generated at setup
TEMPORAL_ADDRESS=localhost:7233
SMTP_HOST=localhost
SMTP_PORT=1025
BASE_DOMAIN=acfb.localhost
# Optional
UNSPLASH_ACCESS_KEY=
```

`.env` is in `.gitignore` from the first commit. `.env.example` (no values) is committed.

## 8. Setup steps (to run in Phase 1)

```bash
brew install colima docker docker-compose docker-buildx pnpm composer temporal mkcert restic
```

```bash
colima start --cpu 4 --memory 8 --disk 60
```

```bash
mkcert -install && mkcert "*.acfb.localhost" acfb.localhost
```

```bash
cp .env.example .env   # then add GEMINI_API_KEY and ACF_PRO_KEY yourself
```

```bash
pnpm install && pnpm infra:up && pnpm db:migrate && pnpm db:seed
```

```bash
pnpm dev   # web + worker + temporal dev server
```

(Script names are planned; they're created in Phase 1.)

## 9. Moving to cloud later

| Local | Swap to | Change |
|---|---|---|
| Colima + Compose | Kubernetes | Helm charts from same images |
| WP containers via Docker API | K8s pods via K8s API | `packages/wp` driver swap (interface already abstracted) |
| SeaweedFS | S3/R2 | env vars only |
| Postgres / Redis containers | Managed | env vars only |
| Temporal dev server | Temporal Cloud | env vars + certs |
| Traefik + mkcert | Cloudflare for SaaS | new routing driver |
| Mailpit | Resend/Postmark | env vars only |

**Design rule now:** anything that touches infrastructure goes through an interface in `packages/wp`, `packages/backup`, or `packages/shared` — never called directly from app code.

## 10. Site build pipeline (Phase 3, as built)

```
design_approved → provisioning → building → qa
```

| Step | What happens | Where |
|---|---|---|
| Site record | `sites` + `site_environments` (staging), passwords AES-GCM encrypted | `ensureSite` |
| Database | `CREATE DATABASE wp_{slug}_stg` + user in MariaDB | `provisionEnvironment` |
| Container | `acfb/wordpress:1`, named volume, Traefik labels, network `acfb-sites` | `provisionEnvironment` |
| WordPress | `wp core install`, permalinks, timezone, delete defaults, `blog_public=0` | `provisionEnvironment` |
| Plugins | Composer bundle in `data/wp-plugins` (ACF Pro via license, Rank Math, Safe SVG) → copied in, license activated | `installPlugins` |
| Snapshot | `pre_build` (restic: DB dump + wp-content → S3 bucket `acfb-backups`) | `takeSnapshot` |
| Theme | `pnpm theme:build` → commit to `data/sites/{slug}/repo` → copy to `wp-content/themes/acfb` | `deployTheme` |
| Content | client images → media library; Design Spec → ACF payload → `tools/import.php` (pages, sections, Theme Options, menu, Rank Math titles) | `importContent` |
| Check | every page HTTP 200, has sections, no PHP errors | `smokeCheck` |
| Snapshot | `built` | `takeSnapshot` |

Every step records itself in `site_environments.steps`, so **Retry build** resumes where it failed.
**Rebuild site** (Admin, from QA) redeploys theme + content from the approved design.
**Restore** always takes a `pre_restore` snapshot first.

**Parity check:** `pnpm parity <projectId>` screenshots preview vs WordPress for every page at 1440/375 and reports pixel difference (first build: 0.02–0.09%).

## 11. QA and the AI edit agent (Phase 4, as built)

**QA** runs automatically whenever a project reaches `qa` (after every build, and after an approved AI edit). One run ≈ 1 minute for 5 pages.

| Category | How | Fails when |
|---|---|---|
| Visual | Playwright screenshots of `/render` (approved design) vs WordPress at 1440/768/375, `pixelmatch` | > 2% pixels differ (warning > 0.5%) |
| Errors | broken requests on the site's own host, console errors | any broken request |
| Accessibility | `@axe-core/playwright`, WCAG 2.1 A/AA | serious/critical violations |
| Performance | Lighthouse 13 (mobile, simulated throttling) on every page | score < 50 (warning < 90) |
| SEO | title, meta description, one H1, alt text, lang, viewport; Lighthouse SEO audits (except `is-crawlable` on staging) | missing title / viewport / alt text |
| Links | every internal link fetched; tel:/mailto: format | any 4xx/5xx |
| Forms | the contact form is submitted for real; the email must arrive in Mailpit | no email within 10s |
| Content | `[[NEEDS CONTENT]]` placeholders | (warning only) |

Pass → `ready_for_launch`; any failure → `qa_failed` (Re-run QA, Rebuild, or fix with the agent).

**AI edit agent** (`/admin/projects/{id}/agent`, Admins):

```
request → plan (≤ 8 typed operations) → pre_agent snapshot + "before" screenshots
        → edit Design Spec → new design version (agent_edit) → deploy to staging
        → field-level diff + "after" screenshots → wait for Admin (Temporal signal, up to 7 days)
approve → design becomes the approved design (rebuilds keep it) → QA re-runs
discard / failure / 7-day timeout → restore the pre_agent snapshot
```

Operations: `edit_section`, `add_section`, `remove_section`, `update_tokens`, `update_header`, `update_footer`.
The agent cannot add or delete pages, run code, install plugins or touch users; it refuses such requests.
Every step is logged in `agent_actions` (append-only).

## 12. Launch, publish, photos, health (Phase 5, as built)

```
ready_for_launch → launching → live          (failure → back to ready_for_launch, staging untouched)
```

| Action | What happens |
|---|---|
| **Launch** (Admin) | snapshot staging "as launched" → create live env (`{slug}.acfb.localhost`, own DB + container, `WP_ENVIRONMENT_TYPE=production`) → copy DB (URLs rewritten with `wp search-replace`) + wp-content + ACF license → `blog_public=1` → smoke check → snapshot live "launch" |
| **Publish staging → live** (Admin, after launch) | snapshot live → copy staging → check → snapshot "published"; any failure restores live automatically |
| **Stock photos** | Unsplash (`UNSPLASH_ACCESS_KEY`) → Pexels (`PEXELS_API_KEY`); filled after design generation and via the agent ("replace the placeholder images"). Without a key, placeholders stay (Openverse public-domain is opt-in with `STOCK_PHOTOS_OPENVERSE=1`: results were mostly government archive photos). Saved as project assets with credit + license. |
| **Health** | `/admin/health`: Postgres, Redis, S3, Temporal + worker pollers, Mailpit, MariaDB, Traefik, and which keys are set (read from `.env` fresh) |
| **Demo backup** | `pnpm demo:seed` builds the fictional "Golden Fork Trattoria" through the real pipeline and stops at *Ready for launch* |
