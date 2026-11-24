# 02 — Workflow & Status Map

**Status:** Draft v0.1 — **needs review**
This is the backbone of the app. Every screen, button, notification, and background job follows this map.

---

## 1. Project status flow

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> submitted: Client submits CC form
    submitted --> in_review: Admin opens
    in_review --> changes_requested: Admin requests changes
    changes_requested --> submitted: Client resubmits
    in_review --> rejected: Admin rejects
    in_review --> approved: Admin approves

    approved --> design_generating: auto
    design_generating --> design_internal_review: AI done + self-review passed
    design_generating --> design_failed: AI error after retries
    design_failed --> design_generating: Admin retries

    design_internal_review --> design_generating: Admin regenerates (all / page / section)
    design_internal_review --> design_client_review: Admin sends preview

    design_client_review --> design_revision: Client requests changes
    design_revision --> design_generating: Staff applies comments with AI
    design_revision --> design_internal_review: Revision done manually
    design_client_review --> design_approved: Client approves all pages

    design_approved --> provisioning: auto
    provisioning --> building: WP ready
    building --> qa: Theme + ACF + content done
    provisioning --> build_failed
    building --> build_failed
    build_failed --> provisioning: Admin retries (from last good step)

    qa --> building: Admin rebuilds site
    ready_for_launch --> qa: Re-run QA (also automatic after an approved AI edit)
    qa_failed --> qa: Re-run QA (also automatic after an approved AI edit)
    qa --> qa_failed: Checks fail
    qa_failed --> qa: Fixed (Admin / AI agent) + re-run
    qa --> ready_for_launch: All checks pass

    ready_for_launch --> live: Admin launches
    live --> [*]

    rejected --> [*]
```

**Any status** can also move to `on_hold` (and back to its previous status) or `cancelled` by an Admin.

## 2. Status reference

| Status | Owner | What the user sees | What happens automatically |
|---|---|---|---|
| `draft` | Client | CC form in progress, completeness % | Autosave every change |
| `submitted` | Admin | New item in "To Review" column | Notify Admins; form version locked |
| `in_review` | Admin | Form + completeness score + AI summary of gaps | AI flags missing/weak content |
| `changes_requested` | Client | Specific fields reopened with Admin notes | Notify client (email) |
| `rejected` | — | Reason shown to client | Notify client; project closed |
| `approved` | System | — | Start design workflow |
| `design_generating` | System | Progress bar ("Designing Home page…") | AI generates spec → validate → render → vision self-review |
| `design_failed` | Admin | Error + Retry button | Notify Admin. Retry repeats the failed run (generate or revise) |
| `design_internal_review` | Admin / Designer | Preview + editor; regenerate page/section | — |
| `design_client_review` | Client | Preview link, device toggle, pin comments, approve per page | Notify client; link expires in 14 days |
| `design_revision` | Admin / Designer | Comment list; "Apply with AI" per comment | Revision round +1 |
| `design_approved` | System | Approval certificate (name, time, IP) | Design spec version frozen; start build |
| `provisioning` | System | Step list with live progress | Create container + DB, install WP, plugins, ACF Pro |
| `building` | System | Step list with live progress | Compile theme, write ACF JSON, fill content, upload media |
| `build_failed` | Admin | Failed step + logs + Retry | Notify Admin |
| `qa` | System | Running checks | Visual diff, Lighthouse, a11y, links, forms |
| `qa_failed` | Admin | QA report; "Fix with AI agent" | Notify Admin |
| `ready_for_launch` | Admin | QA report all green, staging link | — |
| `live` | Admin | Site URL, AI agent, backups, history | Snapshot "launch"; notify client |

## 3. Rules

### Who can move what

| Transition | Allowed roles |
|---|---|
| Submit CC form | Client, Admin (on behalf) |
| Approve / reject / request changes on CC form | Admin |
| Regenerate design, send preview | Admin, Designer |
| Comment on preview | Client, Admin, Designer |
| Approve design | Client (Admin can approve on behalf — recorded as such) |
| Grant extra revision round | Admin |
| Retry failed steps, launch | Admin |
| Use AI agent on a site | Admin |
| Restore snapshot | Admin |

### Revision rounds

- 2 rounds included. A round starts when the client clicks **"Request changes"** (comments are batched; they don't each start a round).
- After round 2, the client sees "Contact your project manager". Admin can grant +1.

### Status changes are only done by the workflow engine

- UI never writes `projects.status` directly. It sends a **signal** to the project's Temporal workflow, which checks the rule, changes status, writes the audit log, and sends notifications.
- Every transition writes one `audit_logs` row: who, from, to, reason, timestamp.

## 4. Background workflows (Temporal)

| Workflow | Started by | Steps |
|---|---|---|
| `ProjectWorkflow` | CC form submitted | Long-running; one per project. Waits for signals (approve, send preview, client approve, launch). Starts child workflows below. |
| `GenerateDesignWorkflow` | `approved`, regenerate | 1. Build AI prompt from CC form + industry profile 2. Gemini → design spec JSON 3. Validate against schema (retry ×3 on fail) 4. Render preview 5. Screenshot 3 sizes 6. Gemini vision self-review → fix (max 2 loops) 7. Save design version |
| `ApplyRevisionWorkflow` | "Apply with AI" on comments | Comments + current spec → Gemini → patched spec → validate → render → new design version |
| `ProvisionSiteWorkflow` | `design_approved` | 1. Create MariaDB database + user 2. Start WP container 3. `wp core install` 4. Settings (permalinks, timezone, delete defaults) 5. Install plugin stack + ACF Pro via Composer 6. Activate licenses 7. Snapshot `provisioned` |
| `BuildSiteWorkflow` | after provisioning | 1. Compile spec → theme (PHP, CSS, ACF JSON) 2. Commit to site git repo 3. Deploy theme to container 4. Create pages + menus 5. Upload media 6. Fill ACF fields 7. Snapshot `built` |
| `QAWorkflow` | after build, re-run | Visual diff ×3 viewports per page, Lighthouse, axe, link check, form test → QA report |
| `AgentEditWorkflow` | Admin request | Snapshot → agent plans + edits staging → diff + screenshots → wait for approve → apply / discard |
| `BackupWorkflow` | before risky steps, nightly, manual | DB dump + files → Restic → S3 storage |
| `RestoreWorkflow` | Admin | Snapshot current → restore selected snapshot → re-run QA (smoke) |

Each step is a Temporal **activity**: retried automatically, and a failed workflow resumes from the failed step, not from the start.

## 5. Snapshots (automatic)

A snapshot (database + `wp-content` + theme git commit) is taken:

- after `provisioned` and `built`,
- before **every** AI agent edit,
- before every restore,
- at `live` (launch),
- nightly for live sites (keep 7 daily, 4 weekly in demo).

## 6. Notifications (demo: in-app + email to Mailpit)

| Event | To |
|---|---|
| CC form submitted | Admins |
| Changes requested / rejected | Client |
| Design ready for internal review | Admins, Designers |
| Preview ready | Client |
| Client commented / requested changes / approved | Admins, Designers |
| Build failed / QA failed | Admins |
| Site ready for launch / live | Admins, Client |
| AI agent change waiting for approval | Admin who requested it |

## 7. Site-level flow after launch (AI agent)

```mermaid
sequenceDiagram
    actor A as Admin
    participant P as Platform
    participant AI as Gemini Agent
    participant S as Site (staging)
    A->>P: "Make the hero button green on all pages"
    P->>S: Snapshot
    P->>AI: Request + site context (spec, ACF fields, theme files)
    AI->>S: Tool calls (read/update ACF fields, edit theme files, wp-cli)
    P->>S: Screenshots before/after
    P->>A: Diff + before/after screenshots
    A->>P: Approve / Discard
    P->>S: Apply (or restore snapshot)
    P->>P: Audit log + updated design spec
```

**Agent guardrails:**
- Prefers changing **ACF field values or design tokens** over editing code.
- Cannot delete pages, users, or the database; cannot install plugins (demo).
- Max 20 tool calls per request; all calls logged.
- Nothing is final until an Admin approves.
