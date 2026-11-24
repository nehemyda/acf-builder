# 04 — Design Spec & Section Library

**Status:** Draft v0.1 — **needs review**
This is the contract between the **AI**, the **preview renderer**, the **ACF compiler**, and **QA**. If it's not in this doc, the AI can't produce it and the builder can't build it.

---

## 1. How it fits together

```
CC form + industry profile
        │
        ▼
   Gemini (structured output, responseSchema)
        │
        ▼
  Design Spec (JSON) ── validated by Zod schema (packages/design-spec)
        │
        ├──► Preview renderer  (React section components)  → client approves
        ├──► ACF compiler      (PHP templates + ACF JSON + CSS) → WordPress
        └──► QA                (approved preview screenshots = pixel-diff baseline)
```

**Rule:** every section exists in **three matching forms** — a Zod schema, a React component, and a PHP template + ACF layout. They are built and tested together. The same CSS (generated from tokens + Tailwind) is used by both preview and WordPress, so they render identically.

## 2. Design Spec structure

```jsonc
{
  "specVersion": "1.0",
  "site": {
    "name": "Bright Smile Dental",
    "industry": "dental",
    "language": "en",
    "seo": { "titleTemplate": "%s | Bright Smile Dental", "defaultDescription": "..." }
  },

  "tokens": {
    "colors": {
      "primary": "#0E7C86",
      "primaryContrast": "#FFFFFF",
      "secondary": "#F2B544",
      "accent": "#E8505B",
      "background": "#FFFFFF",
      "surface": "#F5F8FA",
      "text": "#1B2A33",
      "textMuted": "#5B6B75",
      "border": "#DDE5EA"
    },
    "fonts": { "heading": "Poppins", "body": "Inter" },   // from allowed Google Fonts list
    "radius": "md",            // none | sm | md | lg | full
    "spacing": "comfortable",  // compact | comfortable | spacious
    "buttonStyle": "solid",    // solid | outline | pill
    "imageStyle": "rounded",   // square | rounded | soft-shadow
    "mood": ["clean", "friendly", "trustworthy"]
  },

  "global": {
    "header": { "type": "header", "variant": "logo-left-cta", "fields": { /* ... */ } },
    "footer": { "type": "footer", "variant": "columns", "fields": { /* ... */ } }
  },

  "pages": [
    {
      "slug": "home",
      "title": "Home",
      "seo": { "title": "Family & Cosmetic Dentist in Austin", "description": "..." },
      "sections": [
        {
          "id": "sec_hero_1",
          "type": "hero",
          "variant": "split-image-right",
          "background": "surface",          // background | surface | primary | image
          "fields": {
            "eyebrow": "Austin's Family Dentist",
            "headline": "Healthy smiles for the whole family",
            "subheadline": "Gentle care, modern technology, and same-week appointments.",
            "primaryCta": { "label": "Book Appointment", "url": "/contact" },
            "secondaryCta": { "label": "Our Services", "url": "/services" },
            "image": { "assetId": "upl_123" }   // or { "stock": "smiling family dentist office" }
          }
        }
      ]
    }
  ]
}
```

### Images

An image field is one of:
- `{ "assetId": "..." }` — a file the client uploaded in the CC form.
- `{ "stock": "search query" }` — resolved to an Unsplash/Pexels photo after generation (stored as an asset).
- `{ "generate": "prompt" }` — Gemini image generation (only when no upload/stock fits).

All resolved images are saved to S3 storage and become WordPress media on build.

## 3. Section library (15 sections)

`G` = global (on every page, edited in **Theme Options**). All others go in the page's **Flexible Content** field.

| # | Type | Variants | Fields (ACF) |
|---|---|---|---|
| 1 | `header` **G** | `logo-left-cta`, `centered`, `transparent-over-hero` | logo (image), menu (auto from pages), cta {label, url}, phone (text), showPhone (true/false) |
| 2 | `hero` | `split-image-right`, `full-bg-image`, `centered-text` | eyebrow, headline, subheadline, primaryCta, secondaryCta, image, overlayOpacity |
| 3 | `trust_bar` | `logos`, `badges-text` | title, items[] {logo/icon, label} |
| 4 | `features_grid` | `icons-3col`, `icons-4col`, `cards` | title, intro, items[] {icon, title, text} |
| 5 | `services_list` | `cards-image`, `list-with-price`, `alternating-rows` | title, intro, items[] {image, title, text, price, link} |
| 6 | `about_split` | `image-left`, `image-right` | eyebrow, title, text (wysiwyg), image, bullets[] {text}, cta |
| 7 | `stats` | `inline`, `cards` | title, items[] {value, suffix, label} |
| 8 | `testimonials` | `slider`, `grid` | title, items[] {quote, name, role, photo, rating} |
| 9 | `team` | `grid-photos`, `cards-bio` | title, intro, members[] {photo, name, role, bio, credentials} |
| 10 | `gallery` | `grid`, `masonry` | title, images[] (gallery) |
| 11 | `menu_pricing` | `menu-categories`, `pricing-tiers` | title, intro, categories[] {name, items[] {name, description, price, tags}} |
| 12 | `faq` | `accordion`, `two-column` | title, intro, items[] {question, answer} |
| 13 | `cta_banner` | `solid`, `image-bg` | title, text, cta, secondaryCta, image |
| 14 | `contact` | `form-map`, `info-cards` | title, intro, address, phone, email, hours[] {days, time}, mapEmbed, formId, bookingUrl |
| 15 | `footer` **G** | `columns`, `simple` | logo, about, columns[] {title, links[]}, social[] {platform, url}, legalText, disclaimer |

### Industry defaults (AI starting point, not hard rules)

| Industry | Default pages | Typical Home sections | Mood | Must-haves |
|---|---|---|---|---|
| **Dental** | Home, About, Services, Team, Contact | hero → trust_bar → services_list → about_split → testimonials → faq → cta_banner | clean, calm, trustworthy | Book Appointment CTA, insurance info, emergency phone |
| **Restaurant** | Home, Menu, About, Gallery, Contact | hero(full-bg) → about_split → menu_pricing → gallery → testimonials → contact | warm, appetizing, bold | Reserve / Order CTA, hours, menu, location map |
| **Law Firm** | Home, Practice Areas, Attorneys, About, Contact | hero → stats → services_list → team → testimonials → cta_banner | serious, confident, premium | Free consultation CTA, practice areas, attorney credentials, legal disclaimer in footer |

Industry profiles live in `packages/industries/<industry>.json` so new industries are data, not code.

## 4. ACF mapping

| Spec | WordPress / ACF |
|---|---|
| `tokens` | Theme Options page → "Design" tab (colors, fonts, radius…) → output as CSS variables |
| `global.header` / `global.footer` | Theme Options page → "Header" / "Footer" tabs |
| `pages[]` | WP Pages (slug, title); menu order = array order |
| `pages[].seo` | SEO plugin fields (Rank Math / Yoast meta) |
| `pages[].sections[]` | One Flexible Content field `page_sections` on all pages |
| `section.type` | Flexible Content **layout** (name = type) |
| `section.variant` | `variant` select field inside each layout |
| `section.background` | `background` select field inside each layout |
| `section.fields.*` | Sub-fields with the same names (camelCase → snake_case) |
| `items[]` arrays | Repeater sub-fields |
| image | Image field (returns ID) |

**Field key convention:** `field_acfb_{section}_{field}` (stable, so re-builds never lose content).
**Local JSON:** compiled field groups are written to `theme/acf-json/` and committed in the site's git repo.

**Theme template:** `page.php` loops `page_sections` and loads `template-parts/sections/{type}.php`; each template reads `variant` to pick markup.

## 5. Rules the AI must follow

Enforced by the schema and by the validator — invalid output is rejected and retried (max 3).

1. Use **only** section types and variants from the library.
2. Every page: 3–9 sections. Home: 5–9.
3. Text length limits (examples): headline ≤ 70 chars, subheadline ≤ 160, feature text ≤ 140, FAQ answer ≤ 400.
4. Colors: must pass **WCAG AA contrast** (text on background, primaryContrast on primary). Validator checks and auto-adjusts.
5. Fonts from the allowed Google Fonts list only (≈20 curated pairs).
6. Use the client's real content from the CC form first. If a field was marked "write for me", AI writes it. **Never invent** facts like prices, credentials, awards, or reviews — use placeholders marked `[[NEEDS CONTENT: ...]]`, which show as warnings to the Admin.
7. Respect client brand: if logo/colors given, derive palette from them.
8. All CTAs link to a real page in the spec or a URL from the CC form.

## 6. Self-review loop (vision)

After rendering the preview, screenshots at **375 / 768 / 1440 px** are sent to Gemini vision with a checklist:
- text overflow / cut-off, cramped spacing, low contrast,
- images that don't fit the business,
- repeated sections that look the same back-to-back,
- weak visual hierarchy on mobile.

Gemini returns a list of fixes as **spec patches**. Applied, re-rendered, max 2 loops. Remaining issues are listed for the Admin.

## 7. Versioning

- Every generation, regeneration, revision, or manual edit creates a new **design version** (full spec stored).
- Client approval locks a version (`approved_version`). The build always uses the locked version.
- After launch, AI agent edits that change content/design also save a new spec version, so the spec always matches the live site.
