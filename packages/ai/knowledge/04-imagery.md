# 04 · Imagery, masks and decoration

## Photography
- Real beats staged. Show the actual people, place, process and product. Trust research shows people want to see who does the work and how, not just the result.
- Use client photos first. Use stock only for atmosphere (texture, place, ingredients, tools), never fake "team" or "patients".
- Choose crops with intent:
  - tight on hands and faces for craft and care
  - wide for place
  - overhead for food and flat-lay
  - details for luxury
- **Mix aspect ratios** within a section (4:5 portrait beside 16:9 or 1:1) to create rhythm. A section where every image is the same ratio looks like a gallery plugin.
- Weak or mismatched photos: unify them with a duotone (`ink` + `accent`), a single tint, or black-and-white plus accent. Never apply duotone to food, skin or products where true colour matters. If imagery is weak overall, the hero is typographic.

## Mask families (one per site)
Pick the one in the dealt direction and use it consistently. Vary its size, not its shape.

| Family | Feel |
|---|---|
| `arch` | Top fully rounded: calm, care, wellness, hospitality |
| `pill` | Stadium shape: friendly, modern |
| `soft` | Large uniform radius (24–40px): approachable |
| `corner` | One oversized corner radius, others small: dynamic, editorial-modern |
| `circle` | Portraits and badges: personal |
| `sharp` | 0–4px radius: authority, editorial, architecture, law |
| `cut` | One angled or clipped corner: energy, fitness, trades |

- Nested radius: a child's radius is at most its parent's radius minus the padding.
- Buttons follow the family too: pill-shaped for `pill`/`arch`/`circle`, small radius for `sharp`/`cut`.

## Decoration (motif budget)
- At most **2 decorative motifs per site**. Each motif must echo something real about the business: its logo shape, its place (a street-grid line pattern), its craft (stitch lines, blueprint grid, ripple), or its era.
- Allowed motif kinds:
  - dot or line grid
  - hairline rule system
  - oversized watermark word or numeral
  - circular text badge (rotating text ring with a short **true** phrase, such as the name and city)
  - hand-drawn underline or circle on one phrase
  - grain or noise texture at 3–8% opacity
  - a single brand shape repeated at different scales
- Place decoration at the edges and in negative space. It must never sit behind body text or reduce contrast.
- Decoration is `aria-hidden` and dropped or simplified on mobile.
- Never: random blobs, floating 3D shapes, confetti, generic "abstract waves", emoji icons, or stock-icon sets of mixed styles.

## Icons
- Use one icon style per site (line or solid, one stroke weight), from the library in the schema.
- Use icons only where they speed up scanning (services, info strip, features). Don't put an icon on every paragraph.
- Icon containers follow the mask family. Not every icon needs a container; a bare icon in `accent` is often cleaner.

## Badges and seals
- A badge must carry a **verified fact** from the brief (years since founding, licence, a real rating with its count). No fact means no badge.
- Use at most 2 per page. They sit on an image corner or straddle an edge (see `10-layer-recipes.md`).
