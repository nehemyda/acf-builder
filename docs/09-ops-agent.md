# 09 — Ops Agent: watch, explain, learn (plan)

Status: **Phase 1 built** (incidents, rule matcher, Flash triage, daily digest, `/admin/ops`). Phases 2–3 planned.

Phase 1 in code: tables `ops_incidents`, `ops_digests` (migration 0019) · rules `apps/worker/src/ops/rules.ts` ·
activities `apps/worker/src/ops/activities.ts` · started from `applyTransition` via `apps/worker/src/ops/start.ts`
(no ProjectWorkflow change) · workflows `opsTriageWorkflow`, `opsDigestWorkflow` (schedule `ops-daily-digest`) ·
prompts `packages/ai/src/ops.ts` · page `apps/web/src/app/admin/ops`. By hand:
`pnpm --filter @acfb/worker ops backfill [days]` / `ops digest [YYYY-MM-DD]`.
Env: `OPS_AGENT=off` disables it · `OPS_BUDGET_USD_DAY` (default 2) · `OPS_DIGEST_CRON` (default `0 7 * * *`, UTC).

## 1. Goal

An agent that watches the platform, explains what went wrong, and turns repeated problems into
improvements — **without changing anything on its own**.

- Notice every failure and weak result (design, build, QA, AI fallbacks).
- Explain each one in plain words: cause, which part of the generator, suggested fix.
- Spot patterns across projects ("contrast fails on tinted shapes in 4 of the last 10 sites").
- Propose changes to the knowledge base, the automatic checks and settings — an Admin approves.
- Hand code-level fixes to the developer (Claude Code), with the evidence attached.

Not in scope: editing code, editing client sites (that's the existing edit agent), changing
`projects.status` (only the workflow does that), anything without approval.

## 2. Principles

| Rule | Why |
|---|---|
| **Event-driven, never polling** | A looping agent re-sends its context every time: cost grows without limit. |
| **Proposes, never applies** | Self-edited prompts drift and slowly make designs worse. Every change is approved and versioned. |
| **Small context** | Send the failing check + the 1–2 sections involved, not whole specs or logs. Context is the cost. |
| **Flash first, Pro only to draft fixes** | Triage doesn't need Pro. Thinking "low" like the critic. |
| **Budget caps** per job and per day (`OPS_BUDGET_USD_DAY`) | Same idea as `REVIEW_BUDGET_USD`. Over budget → a non-AI summary, never silence. |
| **Non-AI fallback** | Every job has a plain rule-based version (counts, grouped errors) if Gemini fails. |
| **Gemini through `packages/ai` only** | Project rule. |
| **Proven before kept** | A knowledge-base change ships only after test sites score at least as well as before. |

## 3. What it reads (signals that already exist)

| Signal | Where | Tells us |
|---|---|---|
| Failed statuses (`design_failed`, `build_failed`, `qa_failed`) | `audit_logs` (`project.status_changed`) | Something broke |
| QA checks + scores | `qa_runs.checks`, `qa_runs.summary` | Accessibility, links, visual, Lighthouse problems |
| Generator warnings | `designs.issues`, `designs.error` | Repairs, retries, soft-check problems, H1 guard, id dedupe |
| Starter fallbacks | `designs.source = 'starter'` | Gemini failed / 503 — the client got a plain design |
| Critic results | `designs.self_review` (`fixed`, `remaining`), critic scores | What the AI reviewer had to fix, what it couldn't |
| AI usage + time | `designs.ai_usage`, audit timings | Cost or time spikes |
| **Admin edit requests** | `agent_sessions.request` + `agent_actions` | What humans had to fix by hand — the strongest quality signal |
| **Client comments** | `design_comments` | What clients disliked |
| Worker errors | activity failures in Temporal | Infra problems (Docker, WP-CLI, timeouts) |

## 4. Jobs

### 4.1 Incident triage (Phase 1) — on every failure
Trigger: the workflow reaches a `*_failed` status, or a design falls back to the starter.

1. Collect a small evidence pack (non-AI): failing checks, the sections involved (`id`, type, node
   summary), `designs.issues`, last worker error, knowledge-base version, design speed.
2. **Rule matcher first** (no AI): known causes — Gemini 503, duplicate id, contrast on tint,
   missing H1, timeouts. Known → write the incident with the stored explanation. Cost $0.
3. Unknown → Gemini **Flash** explains: cause, component (`generate.ts`, `validate.ts`, a section,
   QA check, infra), severity, suggested fix, "safe to retry?" yes/no.
4. Save an `ops_incidents` row; notify Admins (existing `notifications`) with a link.
5. Group with earlier incidents by a **fingerprint** (check name + component + normalised error).

Cost: $0 for known causes, ~$0.05–0.20 for unknown ones.

### 4.2 Daily digest (Phase 1) — once a day
A Temporal cron workflow (local, `0 7 * * *`).

- Non-AI part: counts per status, pass rate, average time and cost per speed, top fingerprints,
  starter fallbacks, QA scores trend.
- Flash writes a short summary: what got worse, what repeated, top 3 things to fix.
- Shown on a new `/admin/ops` page and as one notification. Also exported as
  `data/ops/digest-YYYY-MM-DD.md` so Claude Code can read it.

Cost: ~$0.25/day.

### 4.3 Learning: improvement proposals (Phase 2) — weekly, or when a fingerprint repeats ≥ 3 times
Looks at repeated fingerprints, admin edit requests and client comments, and drafts one of:

| Proposal kind | Example | Who applies it |
|---|---|---|
| `knowledge` | Add to `15-house-style.md`: "no accent text on tinted shapes" | Admin approves → stored as a new KB version |
| `check` | A new soft check in `softProblems` / a QA rule | Developer (Claude Code) |
| `setting` | "Standard speed scores the same as Best for law firms" | Admin |
| `code` | "`tidyAccents` misses headings in `quote` nodes" | Developer (Claude Code) |
| `exemplar` | Add/remove an exemplar from retrieval | Admin approves |

Each proposal stores: evidence (incident ids, sites, screenshots), the exact diff (for
`knowledge`), expected effect, risk. Gemini **Pro** drafts it (it's rare and needs quality).

Cost: ~$0.30–1 per proposal.

### 4.4 Proving a proposal (Phase 2) — before anything is kept
A `knowledge` or `exemplar` proposal is tried on a fixed **benchmark set** (e.g. 3 clients:
spa, law, trades) with `v2-try` / lab mode, **without touching real projects**:

- Generate with the current KB and with the proposed KB (same seed clients, same speed).
- Compare: automatic checks, critic rubric scores, pairwise judge (both orders), QA a11y.
- Keep only if it's no worse on any site and better on the targeted problem.
- Result + screenshots attached to the proposal; the Admin decides.

Cost: ~3 designs × $3 = **~$9 per proposal** — the biggest item; run it only on approved-for-test
proposals, Fast speed where the change doesn't concern the review.

### 4.5 Ask the agent (Phase 3)
Read-only chat on `/admin/ops`: "why did Harbor Pine v2 fail?", "what's our QA pass rate this
month?". Flash with tools that only **read** (incidents, digests, project timeline). ~$0.05/question.

## 5. Knowledge base versioning (needed for §4.3–4.4)

Today the KB lives in files (`packages/ai/knowledge/`, `manifest.json` version). Proposals need:

- `kb_versions` table (append-only): version, files changed, diff, proposal id, approved by, date.
- Generation reads files + any approved DB overrides for that version, and records the KB
  version on `designs` (so results can be compared per version — the learning loop depends on it).
- Rollback = approve the previous version again. The developer can fold approved overrides back
  into the files in a normal commit (Claude Code), keeping git the source of truth.

## 6. Data model (new tables, all tenant-scoped with RLS, append-only where noted)

| Table | Key columns |
|---|---|
| `ops_incidents` | org, project, design, kind (design/build/qa/fallback/infra), fingerprint, evidence jsonb, explanation, component, severity, source (rule/ai), created_at |
| `ops_digests` | org, date, stats jsonb, summary text, ai_usage |
| `ops_proposals` | org, kind, title, evidence jsonb, diff, status (draft → testing → ready → approved / rejected / applied), test_result jsonb, ai_usage, decided_by |
| `kb_versions` (append-only) | version, files, diff, proposal_id, approved_by |

Every state change writes `audit_logs` with `actor_type = 'ai_agent'` or `user`.
`pnpm --filter @acfb/db rls:check` must pass.

## 7. Where things run

```
Temporal (worker, local)
 ├─ ProjectWorkflow ── on *_failed / starter fallback ──► opsTriageWorkflow (child, best effort)
 ├─ opsDigestWorkflow   (cron daily)
 ├─ opsLearnWorkflow    (cron weekly / fingerprint ≥ 3)
 └─ opsProveWorkflow    (on Admin "Test this proposal")
packages/ai/src/ops/   prompts + Zod schemas (small, one item per call)
apps/worker/src/ops/   activities (evidence packs, rule matcher, budget)
apps/web/admin/ops     incidents, digest, proposals (approve / reject / test), ask
```

Adding the triage child to `ProjectWorkflow` must use `wf.patched("ops-triage")`, and it must
never fail or block the project (fire-and-forget, errors swallowed).

## 8. Who does what

| Work | Tool | Paid by |
|---|---|---|
| Triage, digest, proposals, proving, ask | In-app agent (Gemini) | Gemini API key (already have) |
| Code fixes from `check` / `code` proposals | Claude Code (developer) | Claude subscription (already have) |
| Optional: a nightly local Claude Code task reads `data/ops/digest-*.md` and prepares fixes on a branch for review | Claude Code scheduled task | Claude subscription |

## 9. Phases

| Phase | Builds | Effort | Monthly AI cost (50 sites, 15% failing) |
|---|---|---|---|
| **1. See** | `ops_incidents`, rule matcher, Flash triage, daily digest, `/admin/ops` page, digest file export | ~2–3 days | **~$10–15** |
| **2. Learn** | `ops_proposals`, `kb_versions`, KB version on designs, benchmark set, proving workflow, approve flow | ~4–6 days | **+ $10–40** (mostly proving) |
| **3. Ask** | Read-only chat over incidents/digests | ~1–2 days | **+ ~$2–5** |

Success measures (watch in the digest): QA first-pass rate, starter-fallback rate, admin edit
requests per site, client revision rounds, cost and time per site — each should trend down
after approved proposals.

## 10. Decisions (2026-12-08)

| # | Question | Decision |
|---|---|---|
| 1 | Notifications | **Admins only** (super_admin + admin roles). In-app for incidents; the daily digest also by email. Designers and clients get nothing. |
| 2 | Daily budget cap | **$2/day** per platform (`OPS_BUDGET_USD_DAY=2`). When reached: no more AI calls until midnight; incidents still get the rule-based explanation, the digest is the numbers-only version. Proving runs (§4.4) have their own cap per proposal (~$10). |
| 3 | Benchmark set | **Premium quality**: 3 varied demo clients — Stillwater (spa), Harbor & Pine (law), Golden Fork (restaurant) — at **Best** speed. |
| 4 | Learning signals | **Everything**: client comments, CC form content, admin edit requests, critic results, QA, generator warnings, design knowledge. |
| 5 | Shared or per agency | **Shared across agencies.** One platform knowledge base. Because data from one agency must never reach another (RLS), proposals carry only **general rules** — no business names, client text, photos or URLs. The proposal drafter is told this and a non-AI filter rejects proposals that contain names/phrases from the evidence. Shared proposals are approved by a **super_admin** (platform owner); agency Admins see only their own incidents and digests. |
| 6 | Claude Code's role | **Claude Code builds the application only.** Once built, the ops agent maintains quality on its own (with Admin approval). To make that possible without code changes, the things it improves are **data, not code** (§11). |

## 11. Making the agent self-sufficient (from decision 6)

The agent can't edit code, so what it maintains must live in data it can propose changes to:

| Today (code) | Becomes (data, versioned in `kb_versions`) |
|---|---|
| Knowledge files `packages/ai/knowledge/*.md` | KB entries: file + text, versioned; files are the seed |
| Soft checks in `softProblems` (word limits, card consistency) | **Rule table**: name, scope (heading / grid / section), measure, threshold, message — evaluated by one generic checker |
| Ban list, accent limits, headline length | Numbers/lists in the rule table |
| Exemplar selection (`pickExemplars` tags) | Exemplar on/off + tags per industry, as data |
| Rule-matcher known causes (§4.1) | Fingerprint → explanation table; the agent adds entries |

What still needs a developer: a brand-new kind of check, a new section type, a renderer or
infra bug. The agent files those as `code` proposals with evidence, so a developer (or Claude Code)
can pick them up whenever needed — expected to become rare.

