# 07 — Demo Script

**Status:** Draft v0.1
**Length:** ~15 minutes + Q&A
**Goal:** prove a client can go from form to working WordPress site with no code written, and get cloud access approved.

---

## Before the demo (checklist)

- [ ] `pnpm infra:up && pnpm dev` running; all services green on the health page.
- [ ] Chrome open, zoom 100%, notifications off.
- [ ] Logged in as **Admin** in one Chrome profile, **Client** in another.
- [ ] Seeded: 1 org ("Company Agency"), 1 Admin, 1 Client account, empty pipeline.
- [ ] **Backup project** "Golden Fork Restaurant" already fully built (in case Gemini is slow / offline).
- [ ] Sample photos + logo for "Bright Smile Dental" ready in a folder.
- [ ] Mailpit open in a tab.
- [ ] Internet checked (Gemini).

## Script

| # | Time | Screen | Do | Say |
|---|---|---|---|---|
| 1 | 0:00 | Slide / Admin dashboard | Show empty pipeline | "Today a site takes X weeks and Y people. Here's the same job with ACF Builder." |
| 2 | 1:00 | Client portal | Start CC form, pick **Dental Clinic** | "The form adapts to the industry." |
| 3 | 2:00 | CC form | Fill basics fast, upload logo + photos, toggle **Write it for me** on About | "Clients without content get AI help." Show completeness %. |
| 4 | 3:30 | CC form | Submit | Show Mailpit: Admin notified. |
| 5 | 4:00 | Admin | Open submission, show AI gap summary, **Approve** | "Admin sees what's missing before anything is built." |
| 6 | 4:30 | Admin | Watch **Designing…** progress (live) | "The AI designs from the form and industry best practice, then reviews its own screenshots." |
| 7 | 6:00 | Preview | Open Home on desktop → mobile toggle; open Services | "This is a real web page, not a mock-up." |
| 8 | 7:00 | Preview (Client) | Pin comment on hero: "Use a warmer photo"; **Request changes** | Revision round 1 of 2. |
| 9 | 7:30 | Admin | **Apply with AI** on comment → new version | Before/after. |
| 10 | 8:30 | Preview (Client) | **Approve** | Show approval record (name, time, IP). |
| 11 | 9:00 | Admin | Watch provisioning + build steps live | "Fresh WordPress, ACF Pro, plugin stack, theme, content — automatic." |
| 12 | 10:30 | WP site | Open `bright-smile.acfb.localhost`; scroll; resize to mobile | "Pixel-perfect match with the approved design." |
| 13 | 11:00 | QA report | Show visual diff % per page/viewport, Lighthouse, accessibility | "Proved by automated checks, not just claimed." |
| 14 | 11:30 | WP admin | Edit Home → show clean ACF fields → change headline → view | "Clients edit content safely without breaking design." |
| 15 | 12:30 | Admin → AI agent | Type: "Make the Book Appointment buttons green and add an FAQ about insurance" | Show diff + before/after screenshots → **Approve**. |
| 16 | 14:00 | Admin → History | **Restore** the pre-agent snapshot | "Every change is backed up and reversible in one click." |
| 17 | 14:30 | Audit log | Scroll the full history | "Everything is recorded: who, what, when — including the AI." |
| 18 | 15:00 | Slide | Roadmap + ask | "Cloud access lets us run this for every client: real domains, scale, billing." |

## Fallbacks

| Problem | Do |
|---|---|
| Gemini slow / down | Switch to **Golden Fork Restaurant** (pre-built); continue from step 7 |
| Build fails | Show retry from failed step (it's a feature: "resumes, doesn't start over"), then use backup project |
| Laptop slow | Close other apps; archive old demo sites before the demo |

## Questions to prepare for

- **Cost per site?** Show AI usage per design (tokens / cost estimate stored per version).
- **How many sites can it handle?** Local demo ≈ 4 sites; cloud plan is one container per site on Kubernetes — scales horizontally.
- **Security?** Tenant isolation (RLS), encrypted secrets, audit log, AI changes need approval.
- **What if the AI design is bad?** Admin reviews first; regenerate page/section; designer can edit; 2 client revision rounds.
- **Licensing?** ACF Pro agency license, Colima (free); "ACF" trademark — name to be confirmed.
- **What's needed next?** Cloud account, domain, budget estimate (prepare a one-page cost sheet).
