# 05 — Data Model

**Status:** Draft v0.1
Database: **PostgreSQL** (platform). Each WordPress site has its **own MariaDB database** (not modeled here).
ORM: **Drizzle**. All IDs are UUIDs. All tables have `created_at`, `updated_at` unless noted.

---

## 1. Relationships

```mermaid
erDiagram
    organizations ||--o{ memberships : has
    users ||--o{ memberships : has
    organizations ||--o{ clients : has
    clients ||--o{ projects : has
    projects ||--o{ form_submissions : versions
    projects ||--o{ assets : uploads
    projects ||--o{ designs : versions
    designs ||--o{ design_comments : has
    projects ||--o{ approvals : records
    projects ||--o| sites : builds
    sites ||--o{ site_environments : has
    site_environments ||--o{ snapshots : has
    site_environments ||--o{ deployments : has
    sites ||--o{ qa_runs : has
    sites ||--o{ agent_sessions : has
    agent_sessions ||--o{ agent_actions : has
    projects ||--o{ workflow_runs : tracks
    organizations ||--o{ audit_logs : records
    users ||--o{ notifications : receives
```

## 2. Tables

### Tenancy & users

**organizations**
| column | type | notes |
|---|---|---|
| id | uuid | |
| name | text | |
| slug | text unique | |
| settings | jsonb | branding, defaults |

**users** — managed by Better Auth (id, email, name, image, email_verified, 2FA fields)

**memberships**
| column | type | notes |
|---|---|---|
| user_id | uuid → users | |
| organization_id | uuid → organizations | |
| role | enum | `super_admin`, `admin`, `designer`, `client` |
| client_id | uuid → clients, null | set when role = client (limits them to their own client) |

**clients**
| column | type | notes |
|---|---|---|
| organization_id | uuid | |
| business_name | text | |
| contact_name, contact_email, contact_phone | text | |

### Projects & intake

**projects**
| column | type | notes |
|---|---|---|
| organization_id | uuid | |
| client_id | uuid | |
| name | text | |
| industry | text | `dental`, `restaurant`, `law` |
| status | enum | see [02-workflow.md](02-workflow.md) — **written only by workflow engine** |
| previous_status | enum, null | for `on_hold` return |
| revision_round | int | default 0 |
| revision_limit | int | default 2 |
| approved_design_id | uuid → designs, null | locked version |
| assigned_to | uuid → users, null | |

**form_submissions** (immutable versions)
| column | type | notes |
|---|---|---|
| project_id | uuid | |
| version | int | 1, 2, 3… |
| template_version | text | e.g. `dental@1` |
| data | jsonb | answers (see [03](03-cc-form-spec.md)) |
| completeness | int | 0–100 |
| is_draft | bool | true while client editing; false once submitted |
| submitted_by | uuid | |
| review_notes | jsonb | per-field Admin flags/notes |

**assets**
| column | type | notes |
|---|---|---|
| project_id | uuid | |
| kind | enum | `upload`, `stock`, `generated` |
| tag | text | logo, team, location, product, other |
| storage_key | text | S3 storage object key |
| mime, width, height, bytes | | |
| source_meta | jsonb | stock photo credit/URL, generation prompt |

### Design

**designs** (immutable versions)
| column | type | notes |
|---|---|---|
| project_id | uuid | |
| version | int | |
| spec | jsonb | full Design Spec ([04](04-design-spec-and-sections.md)) |
| source | enum | `ai_generate`, `ai_revision`, `manual_edit`, `agent_edit` |
| parent_design_id | uuid, null | previous version |
| status | enum | `generating`, `ready`, `failed`, `superseded` |
| self_review | jsonb | issues found / fixed |
| screenshots | jsonb | {page: {375, 768, 1440: storage_key}} |
| ai_usage | jsonb | model, tokens, cost estimate, duration |

**design_comments**
| column | type | notes |
|---|---|---|
| design_id | uuid | |
| page_slug | text | |
| section_id | text | from spec |
| anchor | jsonb | {selector, x%, y%, viewport} |
| body | text | |
| author_id | uuid | |
| parent_id | uuid, null | replies |
| round | int | revision round it belongs to |
| resolved_at | timestamptz, null | |
| resolved_in_design_id | uuid, null | |

**approvals** (append-only)
| column | type | notes |
|---|---|---|
| project_id | uuid | |
| kind | enum | `cc_form`, `design_page`, `design_full`, `launch`, `agent_change` |
| target_id | uuid | form submission / design / agent action |
| page_slug | text, null | for per-page approvals |
| decision | enum | `approved`, `changes_requested`, `rejected` |
| by_user_id | uuid | |
| on_behalf_of | uuid, null | Admin approving for client |
| ip, user_agent | text | |
| note | text | |

### Sites & hosting

**sites**
| column | type | notes |
|---|---|---|
| project_id | uuid unique | |
| slug | text unique | used in URLs and container names |
| git_repo_path | text | local bare repo |
| wp_admin_user | text | |
| wp_admin_password_enc | bytea | encrypted (app key from `.env`) |
| status | enum | `provisioning`, `ready`, `live`, `error`, `archived` |

**site_environments**
| column | type | notes |
|---|---|---|
| site_id | uuid | |
| name | enum | `staging`, `live` |
| url | text | `{slug}-staging.acfb.localhost` / `{slug}.acfb.localhost` |
| container_id | text | Docker container |
| db_name, db_user | text | MariaDB |
| db_password_enc | bytea | |
| theme_commit | text | git SHA currently deployed |
| wp_version, php_version | text | |

**deployments**
| column | type | notes |
|---|---|---|
| environment_id | uuid | |
| from_commit, to_commit | text | |
| trigger | enum | `build`, `agent`, `restore`, `manual`, `promote` |
| status | enum | `running`, `success`, `failed` |
| log_key | text | log file in S3 storage |

**snapshots**
| column | type | notes |
|---|---|---|
| environment_id | uuid | |
| reason | enum | `provisioned`, `built`, `pre_agent`, `pre_restore`, `launch`, `nightly`, `manual` |
| restic_snapshot_id | text | |
| theme_commit | text | |
| design_id | uuid, null | spec version at that time |
| size_bytes | bigint | |
| expires_at | timestamptz, null | retention |

**qa_runs**
| column | type | notes |
|---|---|---|
| site_id, environment_id | uuid | |
| design_id | uuid | baseline used |
| status | enum | `running`, `passed`, `failed` |
| results | jsonb | per page × viewport: diff %, Lighthouse, axe, links, forms |
| report_key | text | HTML report in S3 storage |

### AI agent

**agent_sessions**
| column | type | notes |
|---|---|---|
| site_id | uuid | |
| requested_by | uuid | |
| request | text | the plain-language ask |
| status | enum | `planning`, `working`, `awaiting_approval`, `applied`, `discarded`, `failed` |
| pre_snapshot_id | uuid | |
| summary | text | what the agent did |
| diff | jsonb | ACF field changes + file diffs |
| screenshots | jsonb | before/after |
| ai_usage | jsonb | |

**agent_actions** (every tool call)
| column | type | notes |
|---|---|---|
| session_id | uuid | |
| seq | int | |
| tool | text | `acf.get`, `acf.update`, `file.read`, `file.write`, `wp.cli`, `screenshot` |
| input, output | jsonb | |
| duration_ms | int | |

### System

**workflow_runs**
| column | type | notes |
|---|---|---|
| project_id | uuid | |
| workflow_type | text | `GenerateDesignWorkflow`… |
| temporal_workflow_id, temporal_run_id | text | |
| status | enum | `running`, `completed`, `failed` |
| current_step | text | for progress UI |

**audit_logs** (append-only; no `updated_at`; no update/delete grants)
| column | type | notes |
|---|---|---|
| organization_id | uuid | |
| actor_type | enum | `user`, `system`, `ai_agent` |
| actor_id | uuid, null | |
| action | text | e.g. `project.status_changed`, `design.generated`, `snapshot.restored` |
| entity_type, entity_id | text, uuid | |
| before, after | jsonb, null | |
| meta | jsonb | ip, reason, workflow id |
| created_at | timestamptz | |

**notifications**
| column | type | notes |
|---|---|---|
| user_id | uuid | |
| type | text | |
| title, body, link | text | |
| read_at | timestamptz, null | |
| emailed_at | timestamptz, null | |

**form_templates**
| column | type | notes |
|---|---|---|
| key | text | `base`, `dental`, `restaurant`, `law` |
| version | int | |
| schema | jsonb | step/field definitions |
| is_active | bool | |

## 3. Rules

- **Tenant isolation:** every tenant table carries `organization_id` (directly or via project); Postgres **Row-Level Security** enforces it. Clients only see rows for their `client_id`.
- **Immutable history:** `form_submissions`, `designs`, `approvals`, `audit_logs`, `agent_actions` are never updated or deleted (only new rows).
- **Secrets** (WP and DB passwords) are encrypted at rest with a key from `.env` (`APP_ENCRYPTION_KEY`).
- **Files** never go in Postgres; only S3 storage keys.
