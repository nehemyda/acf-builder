# 01 — Product Brief

**Product:** ACF Builder (working name)
**Status:** Draft v0.1 — for internal demo
**Last updated:** 2026-11-25

---

## 1. Problem

Building a client WordPress site today is slow and manual:

- Content is collected over email/calls and is usually incomplete.
- Designers start from a blank canvas for every client.
- Converting an approved design into WordPress + ACF is repetitive developer work.
- Hosting setup, plugins, backups, and small post-launch edits all need a person.

This limits how many sites the company's agency can deliver, and makes it hard to serve SMBs at a low price.

## 2. Solution

ACF Builder is a platform that takes a client from **content form → AI design → approval → live WordPress site** with minimal manual work.

1. Client fills out a **Content Creation (CC) form**.
2. Admin reviews and approves it.
3. **AI designs the site** from the CC form and the client's industry.
4. Admin checks the design, then the client reviews a **preview link** and leaves comments.
5. On approval, the platform **provisions WordPress automatically** (ACF Pro + required plugins) and **builds the site** pixel-perfect and mobile responsive.
6. Automated **QA** checks the build against the approved design.
7. **Backups and full history** are kept for every step.
8. An **AI agent** lets admins fix and edit sites using plain language, safely.

### Core technical idea

The AI does not produce images or free-form code. It produces a **Design Spec** (structured JSON) built only from a fixed **Section Library**. That one spec:

- renders the **preview** the client approves,
- compiles into **ACF Flexible Content layouts + PHP templates**,
- is the **reference for pixel-diff QA**.

Same source → the build matches the preview. See [04-design-spec-and-sections.md](04-design-spec-and-sections.md).

## 3. Users and roles

| Role | Who | Can do |
|---|---|---|
| **Super Admin** | Platform owner | Everything, including orgs, users, settings |
| **Admin** | Agency project manager | Review CC forms, approve/reject, review AI designs, trigger builds, launch, use AI agent, restore backups |
| **Designer** | Agency designer | Edit AI designs, regenerate sections, resolve comments |
| **Client** | SMB / agency customer | Fill CC form, view project status, comment on and approve preview |

Multi-tenant from day one: **Organization → Clients → Projects → Sites**. The company's own agency is one organization; SMBs and new clients come in through it (white-label orgs are Phase 2).

## 4. Demo scope

### In scope (must work end to end)

- Client portal: login, multi-step CC form with autosave and uploads.
- Admin dashboard: project pipeline (kanban), review/approve/request changes.
- AI design generation for **3 industries**: Dental Clinic, Restaurant, Law Firm.
- **15-section library**, 2–3 visual variants each.
- Preview links with **pin comments** and per-page approval.
- One-click WordPress provisioning in a local Docker container, with ACF Pro and plugin stack.
- Automatic theme build + ACF fields + content filled from the CC form.
- Automated QA: visual diff (mobile/tablet/desktop), Lighthouse, accessibility, broken links.
- Snapshots before every risky step, one-click restore, full audit log.
- AI agent: plain-language edit → staging change → diff → approve → apply → rollback.

### Out of scope for demo (Phase 2+, after cloud access)

- Billing, payments, invoices (Stripe).
- White-label / agency reselling.
- Real domains, real SSL, DNS automation.
- Care plans, uptime monitoring, scheduled plugin updates.
- Post-launch client change-request tickets.
- Figma import.

## 5. Decisions made (defaults)

| Decision | Choice |
|---|---|
| Demo industries | Dental Clinic, Restaurant, Law Firm |
| Pages per site | Industry recommends a page set; client can add/remove; **max 8 pages** in demo |
| Section library size | **15 sections**, 2–3 variants each |
| Design approval | **Admin first** (internal check), **then client** |
| Revision rounds | **2 included**; Admin can grant extra rounds |
| AI provider | **Gemini** (via Vercel AI SDK, swappable) |
| Hosting | **Local only** (Docker on developer Mac) until demo is approved |
| WordPress model | **One container + one database per site** (no Multisite) |
| ACF approach | ACF Pro **Flexible Content**, one layout per section, Local JSON |

## 6. Constraints

- **No cloud access** until the demo is approved. Everything runs on one Mac (M2, 16 GB RAM).
- Only outside calls allowed: **Gemini API** and **ACF Pro download/activation**.
- Secrets (Gemini key, ACF Pro key) live only in local `.env`, never in git.
- Must be built **cloud-ready**: moving to cloud should be a config swap, not a rewrite (see [06-architecture-and-setup.md](06-architecture-and-setup.md)).

## 7. Demo success criteria

1. A new client goes from blank CC form to a working WordPress site **without anyone writing code**.
2. The built site visually matches the approved preview (visual diff report shown).
3. Site is responsive on mobile, tablet, desktop.
4. Client can edit content in WP admin through clean ACF fields.
5. AI agent makes a requested change, and it can be rolled back in one click.
6. Every action is visible in the audit log.

## 8. Open questions / risks

| # | Item | Action |
|---|---|---|
| 1 | "ACF" is a WP Engine trademark — name may need to change for a commercial product | Check with legal before public launch |
| 2 | How ACF counts local `*.localhost` installs against the license site limit | Check ACF account after first test site |
| 3 | Gemini rate limits / cost on our key | Measure during build; cache AI results |
| 4 | Docker Desktop / OrbStack need paid licenses for larger companies | Use **Colima** (free, open source) |
| 5 | Demo depends on internet for Gemini | Keep one pre-generated project as backup in demo |

## 9. Roadmap

| Phase | Scope |
|---|---|
| **0 — Docs** | These documents (now) |
| **1 — Foundation** | Local stack, auth, orgs/roles, CC form, admin pipeline, audit log |
| **2 — AI Design** | Section library, design spec, Gemini generation, preview, comments, approvals |
| **3 — Build** | WP provisioning, ACF compiler, content fill, snapshots/restore |
| **4 — QA + Agent** | Visual diff + QA suite, AI agent with diff/approve/rollback |
| **5 — Demo** | Polish, seed data, demo script rehearsal |
| **After demo** | Cloud migration, billing, white-label, care plans |
