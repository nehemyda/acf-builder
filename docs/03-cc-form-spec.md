# 03 — Content Creation (CC) Form Spec

**Status:** Draft v0.1
The CC form is the only input the AI designs from. Better input → better site.

---

## 1. Form behavior

- **Multi-step** wizard, 7 steps, progress bar.
- **Autosave** on every change (debounced 1s); client can leave and come back.
- **Completeness score** (0–100%) shown to client and Admin. Submit is allowed once every required field is filled. The score is a quality signal for the Admin, not a gate (optional fields would otherwise block clients who answered everything required).
- **"Write it for me"** toggle on long-text fields → AI writes a draft during design (marked in data as `aiWrite: true`).
- **Form is data-driven:** fields are defined in JSON form templates (`base` + one per industry), versioned. Adding an industry = adding a JSON file.
- When Admin requests changes, only the flagged fields are reopened, with the Admin's note next to each.
- Every submit stores a **new immutable version** of the answers.

## 2. Steps and fields

Legend: **R** = required, **AI** = "write it for me" allowed.

### Step 1 — Business basics
| Field | Type | Notes |
|---|---|---|
| Business name **R** | text | |
| Industry **R** | select | Dental Clinic, Restaurant, Law Firm (demo) — loads industry questions |
| Tagline **AI** | text ≤ 80 | |
| About the business **R** **AI** | long text | Story, what makes them different |
| Year founded | number | |
| Phone **R** | phone | |
| Email **R** | email | |
| Address(es) | address[] | Multiple locations allowed |
| Business hours | hours table | Per day, with "closed" |
| Service area | text | e.g. "Austin & Round Rock" |

### Step 2 — Brand & style
| Field | Type | Notes |
|---|---|---|
| Logo | upload (SVG/PNG) | If none → AI uses styled text logo |
| Brand colors | color[] (0–3) | "I don't have brand colors" option |
| Style keywords **R** | multi-select (1–3) | Modern, Classic, Bold, Minimal, Playful, Luxury, Warm, Clinical, Natural |
| Websites you like | url[] (0–3) + "what you like" note | Used as style hints only |
| Websites you don't like | url[] (0–2) + note | |
| Photos | upload[] | Team, location, products, work. Tag each: team / location / product / other |

### Step 3 — Goals & audience
| Field | Type | Notes |
|---|---|---|
| Main goal **R** | select | Phone calls, Bookings, Online orders, Contact form leads, Visit location |
| Booking / ordering URL | url | e.g. Zocdoc, OpenTable, Calendly |
| Target customers **R** **AI** | long text | |
| Why customers choose you (USPs) **R** | list (3–6) | |
| Competitors | url[] (0–3) | |

### Step 4 — Pages
- Shows the **industry's recommended pages**, pre-checked. Client can uncheck/add.
- Extra page options: Blog (placeholder only in demo), Careers, Privacy Policy, Terms.
- Max 8 pages (demo).

### Step 5 — Page content
Dynamic per selected page. Common blocks:

| Block | Fields |
|---|---|
| Services / offerings | items[] {name **R**, description **AI**, price (optional), photo} |
| Team | members[] {name, role, bio **AI**, photo, credentials} |
| Testimonials | items[] {quote, name, source (Google, Yelp…), rating} — **only real ones**; AI never invents |
| FAQs | items[] {question, answer **AI**} or "suggest FAQs for me" |
| Gallery | photos picked from Step 2 uploads or new uploads |

### Step 6 — Industry-specific
See section 3.

### Step 7 — Extras & review
| Field | Type | Notes |
|---|---|---|
| Social links | {platform, url}[] | |
| Has a domain? | yes/no + domain name | **No credentials collected in demo** (vault is Phase 2) |
| Google Maps link | url | For map embed |
| Anything else | long text | |
| Review screen | — | Summary of all answers, completeness, missing items, Submit |

## 3. Industry-specific questions

### Dental Clinic
| Field | Type |
|---|---|
| Services offered **R** | multi-select (General, Cleaning, Whitening, Implants, Invisalign, Crowns, Root Canal, Pediatric, Emergency, Cosmetic) + custom |
| Insurance accepted | list |
| Accepting new patients | yes/no |
| Emergency appointments | yes/no + phone |
| New-patient special offer | text |
| Patient forms (PDF) | upload[] |

### Restaurant
| Field | Type |
|---|---|
| Cuisine type **R** | text |
| Menu **R** | upload (PDF/image) **or** structured items {category, name, description, price, tags: vegan/GF/spicy} |
| Price range | select ($ – $$$$) |
| Reservations URL | url |
| Delivery platforms | {platform, url}[] |
| Dietary options | multi-select |
| Private events / catering | yes/no + details |

### Law Firm
| Field | Type |
|---|---|
| Practice areas **R** | list {name, description **AI**} |
| Attorneys **R** | {name, title, bio **AI**, photo, bar admissions, education} |
| Notable results | {description, amount (optional)} — real only |
| Free consultation | yes/no |
| Languages spoken | list |
| Legal disclaimer | long text (default template offered) |

## 4. Completeness score

| Area | Weight |
|---|---|
| Business basics (required fields) | 25% |
| Brand & style | 15% |
| Goals & audience | 15% |
| Page content (per selected page) | 30% |
| Industry-specific required | 15% |

A field marked "write it for me" counts as complete. Photos boost the score (sites with real photos look much better).

## 5. Admin review aids

When Admin opens a submission:
- **AI summary**: 5-line business summary + list of weak/missing content ("No team photos", "Only 1 testimonial").
- Per-field **flag** button → adds to "Request changes" list with a note.
- **Approve / Request changes / Reject** (reject requires a reason).

## 6. Data shape (stored)

```jsonc
// form_submissions.data
{
  "templateVersion": "dental@1",
  "answers": {
    "business.name": "Bright Smile Dental",
    "business.industry": "dental",
    "business.about": { "value": "", "aiWrite": true },
    "brand.styleKeywords": ["Modern", "Warm"],
    "pages.selected": ["home", "about", "services", "team", "contact"],
    "dental.services": ["General", "Implants", "Whitening"],
    "brand.photos": [{ "assetId": "upl_123", "tag": "team" }]
  },
  "completeness": 82
}
```
