# 08 — AI Design Research (Design Engine v2)

Status: research complete, 2026-11-25. This is the evidence base for the AI design engine and its knowledge base. Design decisions that follow from it are in §9.

**The problem:** v1 lets Gemini only *pick and fill* 15 hand-built sections, so every site looks alike and "basic". The goal is for **Gemini to design the layouts itself, uniquely per client, at a premium level**, while keeping ACF editability, preview↔WordPress parity, QA and fallbacks.

Four research tracks ran: (1) published and leaked prompts of AI UI generators, (2) LLM layout generation (papers and industry), (3) premium web design principles, (4) visual self-critique loops and Gemini prompting. Sources are listed per section.

---

## 1. Key findings

1. **Unguided models converge on the same look** ("distributional convergence"). Banning one default only produces a new default (ban Inter → everything becomes Space Grotesk). Variety must be *engineered*, not requested.
2. **Pick the big structural choices in code, not in the LLM.** Deal hero archetype, palette family, type pairing, mask family and rhythm with seeded randomness plus a per-org "recently used" history. Then let Gemini art-direct within those choices. Asking Gemini to "be unique" does not work.
3. **Gemini specifically needs explicit design rules.** Google's own 3.6 Flash notes say its layout styling regressed and recommend explicit guidelines. Google's demolab skill documents Gemini's tells:
   - beige or cream backgrounds with rust/terracotta (triggered by "warm", "craft", "food")
   - dark slate with a neon purple glow
4. **Temperature no longer gives variety.** On Gemini 3.6+ and 4 it is ignored and deprecated; on 3.x keep the default of 1.0. Diversity must come from the inputs and from multi-candidate generation.
5. **Representation matters.** A flat, ID-referenced node list with CSS-like names works best:
   - LayoutGPT: CSS-style formatting raised accuracy from 55% to 81%.
   - Google A2UI and Vercel json-render both use flat lists.
   - Flat lists avoid Gemini's "too many states" schema error.
6. **The biggest quality lever is retrieved exemplars.** Few-shot examples picked by similarity beat random ones by a wide margin (LayoutPrompter mIoU 0.43 vs 0.25). The next levers are: plan before layout, best-of-n with ranking, and divide-and-conquer per block.
7. **Visual feedback only helps with concrete defects.** Generic "make it better" loops regress after about 2 rounds. What works:
   - a structured rubric
   - fix the weakest 1–2 dimensions per round
   - an append-only "already fixed" list
   - keep the best version (never the last)
   - a maximum of 2–3 rounds
   - deterministic checks (overlap, overflow, contrast) as the outside signal
8. **Vision LLM judges catch clear defects, not fine taste.** Pairwise agreement with humans is about 60% overall, rising to 90% when the quality gap is large. Even human designers agree poorly with each other (α≈0.25). So: use judges as gates and selectors among *clearly different* candidates, and keep the Admin as the final arbiter. Log judge scores against Admin decisions to calibrate later.

---

## 2. Prompt architecture (what the best tools do)

| Technique | Who does it | Apply as |
|---|---|---|
| **Design-direction step before any layout**, then a self-check: "does any part read like the generic default?" | Anthropic frontend-design skill, v0 `GenerateDesignInspiration`, Lovable, Orchids design-system agent | A "Direction" call per project → design brief + tokens, checked against the ban list and recent designs |
| **Tokens separate from layout.** Tokens are set once (DESIGN.md: atmosphere, named colours with hex + role, type rules, component styling, layout principles); screen prompts reference roles only | Google Stitch | `designDirection` + `tokens` in the spec; section calls get role names, never hex |
| **Physical vocabulary for tokens**: radius as "pill / softly rounded / sharp"; depth as "flat / whisper-soft / floating / inset" | Stitch | Enum descriptions in the schema |
| **Hard numeric limits**: 3–5 colours, at most 2 font families, at most 3 body sizes below the hero, body line-height 1.4–1.6, body ≤65ch, motion 140–240ms (UI) | v0, Google Gemini skill | Validator rules plus knowledge base |
| **Named anti-pattern list** | All of them | Knowledge base §ban list, rotated from QA history |
| **Pre-delivery checklist plus screenshot review at desktop and 390px** | Anthropic, Google skills | QA and critique loop |
| **"Spend your boldness in one place"**; remove one accessory before finishing | Anthropic | A "signature move" field per page |
| **Copy is design**: no "seamless/elevate/cutting-edge", no stacked adjectives, benefit-led headings | Google skill, Anthropic | Copy rules in the content prompts |
| **Ground in the subject's real materials, place and vernacular, not the category** | Anthropic, Google | The CC form gains design-input questions (§9.6) |

**Sources**
- https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
- https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics
- https://claude.com/blog/improving-frontend-design-through-skills
- https://github.com/google-gemini/demolab/blob/main/skills/gemini-frontend-design/SKILL.md
- https://github.com/google-labs-code/stitch-skills
- https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools (v0, Lovable, Same.dev, Orchids)
- https://github.com/Leonxlnx/taste-skill
- https://www.relume.io/resources/docs/building-a-sitemap-with-ai

**A conflict to resolve in the knowledge base.** Some sources disagree:

| Disputed element | Against | For |
|---|---|---|
| Eyebrows and badges | Google's skill bans eyebrows, kickers and badges | Practitioner and Awwwards practice uses them |
| Scroll fades | NN/g / "Death to scroll fade" bans fade on every element | Scroll fades used *once, choreographed* are standard |

The resolution is a **budget**, not a ban: each decorative device is allowed at most N times per page and must carry information. Our reference sites (Dentia, DentCure) use eyebrows and fades heavily; that is exactly the "template chrome" look we must stay above.

---

## 3. Layout representation (for Gemini structured output)

- **Shape:** one node type, no `anyOf` per element type, no recursion. A section is `nodes[]`, each node `{id, parent, order, type(enum), …nullable layout fields, …nullable content fields, …responsive overrides}`. `id` and `parent` come first, because output order follows schema order.
- **Vocabulary:** CSS-like names the model already knows: `grid`, `cols`, `colSpan`, `rowSpan`, `gap`, `justify`, `align`, `position`, `inset`, `aspect`, `radius`, `z`.
- **Enums:** small (~5–8 values each). Longer rules go in `description` strings plus Zod.
- **Gemini schema limits:**
  - *Ignored:* `minLength`, `maxLength`, `uniqueItems`, `min/maxProperties`.
  - *Enforced:* `enum`, `minimum`, `maximum`, `minItems`, `maxItems`.
  - Lengths are trimmed by `repairToSchema`.
- **Zod validation after generation:**
  - parents exist, no cycles
  - depth ≤ 5
  - allowed parent/child pairs, A2UI-style
  - leaf types have no children
  - text lengths, token membership
- **Overlap is the #1 failure mode in the literature.** Only allow it through a few named **layer recipes** (image + offset card, badge on corner, card straddling a section edge, headline over image, image bleeding off the container). Each uses token offsets, is verified by rendering, and falls back to a non-overlap layout if text collides.

**Sources**
- https://a2ui.org/specification/v1.0-a2ui/
- https://github.com/vercel-labs/json-render
- https://aistudio.google.com/docs/structured-output
- https://ar5iv.labs.arxiv.org/html/2305.15393 (LayoutGPT)
- https://ar5iv.labs.arxiv.org/html/2311.06495 (LayoutPrompter)
- https://arxiv.org/html/2504.10829v3 (LayoutCoT)
- https://ar5iv.labs.arxiv.org/html/2508.03560 (LaTCoder)

---

## 4. Generation pipeline (evidence-backed)

1. **Direction (per project, Pro, thinking high).**
   - Code deals the structural axes from curated lists, excluding the org's recently used combinations.
   - Gemini writes the design brief within them: atmosphere, signature move, tokens with roles, type pairing rationale, motion personality.
   - Verbalized sampling: ask for 3 directions with probabilities, then drop the most typical one. The Admin may choose between the remaining two.
2. **Page plan (per page):** section order, purpose, rhythm (surface, density, alignment alternation), CTA placement.
3. **Per section, two calls:**
   - (a) **Composition brief:** archetype, focal element, reading order, where the asymmetry or overlap goes, density, motion intent.
   - (b) **Nodes:** conditioned on the brief, the tokens and **3–6 retrieved exemplars** (by section kind, content shape and tone).
4. **Best-of-n (2–3 candidates per section, in parallel).** Rank with deterministic render checks, then a Flash triage.
5. **Critique and repair** (§5), then a page-level rhythm check.
6. **Fallback at every step:** starter direction, starter section. A single bad response never fails a design.

**Exemplar library.** 50–150 hand-crafted, high-quality section node-lists, tagged by kind, industry, tone and content shape. Admin-approved generations get promoted into it over time. This is the self-improving loop: UICoder used filtered generations this way.

**Sources**
- https://arxiv.org/abs/2510.01171 (Verbalized Sampling)
- https://arxiv.org/abs/2406.07739 (UICoder)
- https://arxiv.org/abs/2604.09577 (Google Generative UI)

---

## 5. Visual critique loop

- **Render** each section: desktop at 1440 wide, mobile at 390 wide (DPR 2). Send one image per section per viewport at `media_resolution: high` (1120 tokens), plus the neighbouring sections at low for flow. Put a text label before each image. **Send the node JSON with the screenshot**: code plus image beats image only by about 11 points (WebDevJudge).
- **Deterministic checks first** (Playwright plus axe). These are the outside signal that self-correction needs:
  - text overlap or clipping
  - horizontal overflow at 375
  - contrast
  - tap targets
  - empty or huge whitespace bands
  - alignment and overlap metrics on real DOM boxes
- **Critic** (Pro, a separate system prompt from the generator) returns small JSON:
  - 6 dimensions scored 1–10, each with a one-line reason: hierarchy/layout, typography, colour/contrast, spacing/rhythm, imagery/content fit, distinctiveness/premium
  - binary checks
  - at most 3 issues, each expressed as a typed spec operation with a node id
- **Control flow:**
  - If every dimension is ≥8 and every check passes, stop (designs that start strong gain nothing from rounds).
  - Otherwise run up to 2 rounds, each fixing the 1–2 weakest dimensions, with an append-only fixed list.
  - **Accept a revision only if it wins a pairwise comparison in both A/B orderings**; return the best so far.
- **Judge limits:** reliable for defects, hierarchy and clarity; weak on "interesting". The Admin approval stays the final gate.

**Sources**
- https://arxiv.org/html/2303.17651v1 (Self-Refine)
- https://arxiv.org/html/2604.05839 (Vision-Guided Iterative Refinement)
- https://arxiv.org/html/2608.24138v1 (Rubrics as Visual-Repair Context)
- https://arxiv.org/html/2603.14724 (GameUIAgent)
- https://arxiv.org/html/2510.11498v1 (ReLook)
- https://arxiv.org/html/2407.08850v3 (UICrit)
- https://arxiv.org/html/2510.18560v2 (WebDevJudge)
- https://arxiv.org/html/2510.08783v1 (MLLM as a UI Judge)
- https://arxiv.org/html/2511.20513v1 (DesignPref)
- https://arxiv.org/abs/2403.03163 (Design2Code)

---

## 6. Gemini specifics

- **Prompt structure:**
  - Persona, constraints, format and the **knowledge base go first** in the system instruction. Keep this prefix byte-identical across calls so implicit caching kicks in (minimum 4,096 tokens).
  - Variable inputs come last, ending with "Based on the above, produce …".
  - Use one delimiter style. Never end with a model turn.
  - Don't ask for visible step-by-step reasoning; use `thinking_level` instead.
- **Thinking:** high for direction, page plan and hero; medium for other sections; low or minimal for Flash triage.
- **Few-shot:** always use examples, but rotate 1–2 from different archetypes per call, or use neutral content, to avoid copying the example.
- **Models:**
  - Keep design and critique on Pro (Flash styling regressed).
  - `gemini-pro-latest` silently retargets, so **pin explicit model IDs** for evals and the judge.
- **Images:** PNG or WEBP, ≤20 MB inline per request.

**Sources**
- https://aistudio.google.com/docs/prompting-strategies
- https://aistudio.google.com/docs/thinking
- https://aistudio.google.com/docs/media-resolution
- https://aistudio.google.com/docs/caching
- https://aistudio.google.com/docs/whats-new-gemini-3.6

---

## 7. Design principles (raw material for the knowledge base)

**Meta-rule: decide, don't default.** Every design names, with a one-line justification each, these five choices:
1. a signature move
2. a type pairing
3. a palette with roles
4. a hero archetype
5. a section rhythm

### Composition
- **Grid and spacing**
  - 12-column grid; max width 1200–1440; 8pt scale (4…160).
  - Section padding 96–128 desktop, 48–64 mobile.
  - Spacing between groups is clearly larger than spacing within them.
- **Asymmetry and overlap**
  - Asymmetric splits (5/7, 4/8) instead of 6/6.
  - At most 1–2 overlaps per viewport.
  - Design in grayscale first.
- **Bento:** tiles sized by importance, with varied treatments (photo, solid accent, big number, quote); one column on mobile.
- **Rhythm**
  - Alternate density and surface; at most 2–3 dark "anchor" sections.
  - Neighbouring sections differ in at least 2 of: alignment, column split, surface, media type.
  - Never two identical layouts in a row.
- **Hero archetypes**
  - Choose from: split, full-bleed photo, typographic, editorial, layered depth (type behind the subject), poster/colour-block, centred monumental.
  - **Choose by asset quality** (weak photos → typographic).
  - Hero copy ≤25 words, one primary action. No carousels.

### Typography
- **Scale:** ratio ~1.2 on mobile, 1.25–1.333 on desktop, fluid via `clamp()`.
- **Sizes and leading**
  - Body 16–20px. Hero display about 56–96px on desktop (up to `clamp(3.5rem,7.5vw,8rem)`), 40–56px on mobile.
  - Measure 60–75ch. Leading: body 1.4–1.6, headings 1.1–1.3, display 0.9–1.05.
- **Tracking**
  - Display −0.01 to −0.04em.
  - Uppercase labels +0.05 to +0.12em.
  - Never negative tracking on body text.
- **Pairing:** one characterful display face plus one quiet body face. Contrast comes from category or extreme weight (300 vs 800), not 500/600 everywhere. Use `tabular-nums` for numbers.
- **Font pool:** a broad, rotated Google Fonts pool, with Inter and Poppins never used as the display face. Example pairings: Fraunces/Instrument Serif/DM Serif Display/Cormorant/Playfair (headlines only), plus Bricolage Grotesque, Syne, Archivo, Familjen Grotesk, Unbounded, Epilogue, Manrope, Sora, Outfit.

### Colour
- **Palette:** 60-30-10; 4–6 named colours with roles (bg, surface, ink, muted, accent, on-accent).
- **Tinted neutrals:** OKLCH chroma ~0.005–0.015 toward the brand hue. Never pure #000 or #FFF slabs.
- **Accent:** one accent, spent only on actions and a few highlights.
- **Dark sections:** deep brand-tinted, with the accent lightened and desaturated.
- **Gradients:** only analogous, close in lightness, with grain. No indigo→violet, no gradient text.
- **Contrast:** AA 4.5:1 for body text, 3:1 for large text and UI.

### Imagery and decoration
- **Photos:** real people, place and process over staged stock.
- **Masks:** one mask family per site (arch, pill, single-corner, circle, hard rectangle). Mix aspect ratios within a section.
- **Duotone:** for unifying mixed client photos (not food or people).
- **Grain:** `feTurbulence` at about 3–8% opacity.
- **Motifs:**
  - At most 2 decorative motifs per site, each echoing the brand: dot or line grid, hairline rules, watermark word or numeral, circular text badge, hand-drawn underline on one word.
  - No random blobs.
- **Radius:** vary deliberately; a child's radius ≤ its parent's.

### Motion
- **Easing**
  - Enter and exit: ease-out `cubic-bezier(0.16,1,0.3,1)` / `(0.23,1,0.32,1)`.
  - Move: in-out `(0.77,0,0.175,1)`.
  - Never ease-in for UI.
- **Durations**
  - UI 140–240ms; buttons 100–160ms.
  - Reveals 400–600ms (NN/g: over 500ms starts to feel slow).
  - The hero intro may run 600–900ms.
- **Reveals**
  - Fade plus translateY 16–40px (start scale at 0.95–0.97, never 0).
  - Trigger at about 85% of the viewport; play once.
  - Stagger 30–80ms (100–150ms for 3–4 big cards).
  - Order: label → headline (masked lines) → body → CTA → media (`clip-path` inset).
- **Restraint**
  - **One orchestrated moment beats uniform fade-up everywhere** (uniform fade-up reads as AI-generated).
  - Never animate body text into unreadability. Animate only transform, opacity and clip-path.
- **Parallax:** decorative only, 10–20% speed difference, never on text.
- **Reduced motion:** under `prefers-reduced-motion`, keep opacity and colour fades and drop transform, parallax and marquees.
- **Motion by mood:** less motion for task-focused sites (medical, legal, finance); snappier 200–300ms for fitness.
- **Micro-interactions:** `scale(.97)` on press. Hover gated by `(hover:hover) and (pointer:fine)`.

### Conversion (small business)
- **Trust (NN/g):**
  - design quality
  - upfront disclosure (prices, contact, policies)
  - real people and process
  - third-party reviews
- **Placement:**
  - Primary CTA in the hero and a sticky header (click-to-call on mobile).
  - Repeat the CTA after proof sections, and close with a final CTA band.
  - One primary action per viewport.
- **Info strip under or overlapping the hero:** rating with count, years in business, licence/insurance, area, hours.
- **Restaurants:** hours, address, phone, menu and reservations reachable in seconds; a text menu, never a PDF.
- **Mobile:** tap targets ≥44px; inputs ≥16px; explicit image dimensions.

### Industry moods (principles, not templates)
Meet the industry's trust baseline, then **break exactly one convention**, and derive a signature motif from the business itself (place, founder story, craft, logo).

| Industry | Mood levers |
|---|---|
| **Law / finance** | Restraint, serif authority, hairlines, rectangular crops, fades only |
| **Dental / medical** | Calm, warm-not-sterile, soft masks, real team, prominent booking, low motion |
| **Restaurant** | Sensory full-bleed photography, editorial type, menu-first |
| **Fitness** | High contrast, heavy or condensed grotesk, angled crops, snappy motion |
| **Salon / spa** | Light serif or italic, whitespace, arch masks, slow soft fades |
| **Trades** | Sturdy sans, strong brand colour, phone CTA everywhere, licence strip, before/after |
| **Real estate** | Aspirational imagery, refined type, editorial listing grids |
| **SaaS** | Product shots, bento, one vivid accent, crisp micro-interactions |

**Light/dark and effect budget by business type:** dark pages and heavy effects suit tech and nightlife; local service businesses get photography, flat colour and type.

### Ban list (seed; rotate from QA history)
- **Fonts:** Inter/Poppins/Roboto/system fonts as the display face.
- **Colour:**
  - indigo→violet gradients, gradient text, purple glow orbs
  - Gemini's cream + terracotta and dark slate + neon purple defaults
  - pure #000/#FFF slabs, untinted greys, accent used everywhere
- **Layout:**
  - centred hero → 3 identical icon cards → carousel → CTA
  - the 50/50 "H1 + paragraph + button + stats" hero
  - uniform card size, padding and radius; card inside card
  - more than one CTA per section
- **Motion and widgets:** identical fade-up on every element; hero carousels; fake "LIVE/SCROLL" cues.
- **Decoration:**
  - eyebrows, chips and numbering with no information (budgeted, see §2)
  - decorative blobs, floating 3D shapes, emoji icons
- **Copy:**
  - vague superlatives ("elevate", "seamless", "cutting-edge"), stacked adjectives
  - fake stats or reviews (→ `[[NEEDS CONTENT: …]]`)
- **Content:** PDF menus; contact details hidden in the footer.

**Sources**
- https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/
- https://nngroup.com/articles/trustworthy-design/
- https://www.nngroup.com/articles/scroll-fading-101/
- https://vercel.com/design/guidelines
- https://practicaltypography.com/line-length.html
- https://alistapart.com/article/more-meaningful-typography
- https://m1.material.io/motion/duration-easing.html
- https://web.dev/articles/choosing-the-right-easing
- https://raw.githubusercontent.com/emilkowalski/skills/main/skills/review-animations/STANDARDS.md
- https://frontendmasters.com/blog/death-to-scroll-fade/
- https://frontendmasters.com/blog/grainy-gradients/
- https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html
- https://www.w3.org/WAI/WCAG21/Understanding/animation-from-interactions
- https://www.925studios.co/blog/ai-slop-web-design-guide
- https://blog.hubspot.com/website/broken-grid-layouts
- https://tilda.education/en/web-design-trends-2026

---

## 8. Caveats

- Most loop studies used HTML or code generation, not a JSON spec. The closest analogue (GameUIAgent) is small.
- Thresholds (≥8, 2 rounds, n=2–3) are starting points; tune them on our own Admin-labelled data.
- Many design "rules" come from practitioners, not peer-reviewed research. Treat the numbers as defaults.
- Cost: direction, then per section 2 calls × n candidates, plus critique. For about 30 sections that is roughly 150–250 Gemini calls per design. This is acceptable locally but needs concurrency limits and caching.

---

## 9. Decisions for Design Engine v2 (proposed)

1. **Knowledge base** in `packages/ai/knowledge/` as versioned Markdown:
   - `principles.md`, `motion.md`, `typography.md`, `color.md`, `industries.md`, `ban-list.md`, `layer-recipes.md`
   - Injected as a cached system prefix.
2. **Direction deck:** curated axis lists in code (hero archetype, palette strategy, type pairing pool, mask family, motif, density, light/dark, motion personality). Dealt with a seed, excluding the org's recent history (a new `design_directions` history table).
3. **Layout spec v2:** a flat node list per section, rendered by one generic React renderer and a mirrored PHP renderer (class strings literal, parity tests). Content nodes map to ACF fields with stable keys; the structure is stored as JSON and edited only by the AI agent through typed operations.
4. **Pipeline:** direction (3 directions, verbalized sampling) → page plan → per section: brief → nodes with retrieved exemplars, best-of-2 → deterministic checks → critic → ≤2 repair rounds with keep-best → page rhythm check. A fallback at every step.
5. **Exemplar library:** about 60 hand-crafted seed sections to start, plus promotion of Admin-approved ones.
6. **CC form additions** (design inputs):
   - the place and neighbourhood
   - the founder story
   - materials and textures of the business
   - 3 words customers use
   - brands the client admires or dislikes
   - photo quality and availability
7. **Motion runtime:** a small vanilla-JS file (IntersectionObserver, masked-line reveals, clip-path, count-up, light parallax), driven by per-node `motion` enums; `prefers-reduced-motion` respected; QA checks it.
8. **Measure:** log critic scores, deterministic metrics and Admin decisions per section; track the distinctiveness of new designs against the org's past designs.
