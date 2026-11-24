# 07 — Demo Script

**Status:** v1.0 — matches the built product (Phase 5)
**Length:** ~15 minutes + Q&A
**Goal:** prove a client can go from form to a live WordPress site with no code written, and get cloud access approved.

---

## Before the demo (checklist)

Start everything (each in its own terminal):

```bash
colima start
```

```bash
pnpm infra:up
```

```bash
pnpm temporal
```

```bash
pnpm dev
```

- [ ] **Admin → Health** (`/admin/health`) is all green. Restart `pnpm dev` after changing `.env`.
- [ ] Optional but recommended: `UNSPLASH_ACCESS_KEY` in `.env` (free at unsplash.com/developers) so designs get real photos instead of placeholders.
- [ ] **Backup project built:** `pnpm demo:seed` (≈ 10 min) → "Golden Fork Trattoria" waits at *Ready for launch*.
- [ ] Chrome, zoom 100%, notifications off. **Admin** in one Chrome profile, **Client** in another (logins in `apps/web/scripts/seed.ts`).
- [ ] Sample logo + 3–4 photos for the new client in a folder.
- [ ] Tabs open: Mailpit (`localhost:8025`), Temporal UI (`localhost:8233`, optional).
- [ ] Internet checked (Gemini, ACF Pro, Google Fonts, stock photos).

## Script

| # | Time | Screen | Do | Say |
|---|---|---|---|---|
| 1 | 0:00 | Admin → Pipeline | Show the board (Golden Fork waiting at Launch) | "Today a site takes weeks and several people. Here's the same job with ACF Builder." |
| 2 | 1:00 | Client portal | **Start a new website**, pick **Dental Clinic** | "The form adapts to the industry and recommends pages." |
| 3 | 2:00 | CC form | Fill basics, upload logo + photos, **Write it for me** on About | "Clients without copy get AI help." Point at the completeness score + autosave. |
| 4 | 3:30 | CC form | **Submit** | Mailpit: the admins were emailed. |
| 5 | 4:00 | Admin → project | **Start review**, flag nothing, **Approve** | "Admins see exactly what's missing before anything is built." |
| 6 | 4:30 | Preview | Watch **Designing your site…** (1–3 min) | "Gemini plans pages from our 15-section library, writes the copy, then checks its own screenshots and fixes what it sees." |
| 7 | 6:00 | Preview | Desktop → tablet → mobile; AI notes tab | "A real website, not a mock-up. These are the problems it fixed by itself." |
| 8 | 6:30 | Preview | **Send preview to client** | — |
| 9 | 7:00 | Preview (Client) | **Comment** → click the hero → "Change the headline to …" → **Request changes** | "Clients point at what they want changed. 2 revision rounds included." |
| 10 | 7:30 | Preview (Admin) | **Apply 1 comment with AI** | "The AI applies exactly that comment, nothing else." |
| 11 | 9:00 | Preview (Client) | Approve each page → **Approve whole design** | "Every approval is recorded — who, when, from where." |
| 12 | 9:30 | Admin → project | Watch the WordPress site build (database → WordPress → ACF Pro → theme → content) | "A fresh WordPress with ACF Pro, built from the approved design. No developer." |
| 13 | 11:00 | Staging site | Scroll; resize to mobile | — |
| 14 | 11:30 | QA report | Visual match per page × 3 widths, Lighthouse, accessibility, form test | "Pixel-perfect is measured: under 0.1% of pixels differ from what the client approved." |
| 15 | 12:00 | wp-admin | Edit Home → clean **Page sections** → change a headline → view | "Clients edit content safely; the design can't break." |
| 16 | 12:45 | AI agent | "Make the Book Appointment buttons green and add an FAQ about insurance" | Plan, field diff, before/after screenshots. |
| 17 | 13:45 | AI agent | **Discard — restore snapshot** (then optionally run again and **Approve**) | "Every change is snapshotted and reversible in one click." |
| 18 | 14:15 | Golden Fork → **Launch site** | Confirm → watch *Launching* → open the live URL | "Staging is copied to live, URLs rewritten, opened to search engines." |
| 19 | 14:45 | Activity | Scroll the audit log | "Everything is recorded — including the AI." |
| 20 | 15:00 | Slide | Roadmap + ask | "Cloud access lets us run this for every client: real domains, scale, billing." |

## Fallbacks

| Problem | Do |
|---|---|
| Gemini slow / down | Skip to **Golden Fork** (built by `pnpm demo:seed`): show its preview, QA report, wp-admin, then Launch it |
| Design or build fails | Show **Retry** — "it resumes from the failed step" — then use Golden Fork |
| A service is red on Health | The fix command is shown on the Health page |
| Laptop slow | Close other apps; each WordPress site uses ~200 MB |

## Questions to prepare for

- **Cost per site?** AI usage is stored per design version and per agent change (calls, tokens) — see the preview's *AI notes* tab.
- **How many sites?** The local demo runs ~4 sites (staging + live). In the cloud each site is a container on Kubernetes and scales out.
- **Security?** Encrypted secrets, roles per organization, append-only audit log, every AI change snapshotted and approved by a person.
- **What if the AI gets it wrong?** Admin reviews before the client sees anything; regenerate a page; client comments; QA catches regressions; the agent's guardrails reject broken links and out-of-scope requests.
- **Licensing?** ACF Pro license (activated per site), Colima (free). The name "ACF Builder" uses WP Engine's ACF mark — confirm before any public launch.
- **What's next?** Cloud account, real domains + SSL, billing, care plans (see README "Next").
