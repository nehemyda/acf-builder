# 12 · Node vocabulary (how to build a section)

You build each section as a **flat list of nodes**. Each node has an `id` ("n1", "n2", …) and a `parent` (the id of a container, or `null` for the section root). **List parents before their children.** The order of children in the list is their visual order, which is also the reading order for screen readers.

Every value is a design token. You never write CSS, hex colours or pixel sizes; the tokens of the current design supply them.

## Section settings
| Field | Values | Meaning |
|---|---|---|
| `container` | `contained` (max ~1280px), `wide` (~1440px), `full` (edge to edge, no side padding) | Use `full` only when an image or colour block must touch the page edges |
| `pad` | `none` `xs` `sm` `md` `lg` `xl` | Vertical section padding, scaled by the site's density. Use `lg` normally, `md`/`sm` for strips and lists, `xl` at most once per page (14-craft), `none`/`xs` for strips |
| `background` | `background` `surface` `primary` `dark` | Chosen in the page plan for rhythm; set per section |

Root nodes stack vertically with a large gap between them. Most sections have **one root container**, usually a `grid` or a `stack`.

## Containers
| Type | Behaviour | Key fields |
|---|---|---|
| `stack` | Vertical flow | `gap`; `align` (start/center/end: also sets text alignment); `justify`; `width` (narrow ≈ 28rem, prose ≈ 62ch, full) |
| `row` | Horizontal, wraps on small screens. Use it for button pairs, icon + text, rating + caption, inline facts | `gap`, `align` (cross-axis), `justify` (start/center/end/between) |
| `grid` | **Two modes.** (1) Omit `cols` → a 12-column grid where children set `span` (1–12) and optionally `start` (column offset). (2) Set `cols` (1–6) → equal columns for repeated items; children may use `rowSpan` (2–3) for bento | `gap`, `align` (vertical alignment of children) |
| `layer` | Overlap container. The **first child without `place` is the base** (normal flow). Children with `place` overlap it | children use `place` |

**Shared box fields** (any container, also image, badge):
- `surface`: `none` `bg` `surface` `tint` `accent` `dark` `overlay`. This makes a panel or card and switches its text colours automatically. `overlay` has no background and white text; use it only on a stack placed `inset` over a `scrim` image.
- `pad`: `none` … `xl`
- `radius`: `none`, `mask` (the site's mask family), `soft`, `pill`, `circle`
- `shadow`: `none` `soft` `lift`
- `outline`: `true` gives a thin 1px border: the default look for cards (no shadow)
- `width`: `auto` `small` (≈40%, for images placed on a corner) `narrow` `prose` `full`

**Responsive rules (automatic):**
- Below 768px, every grid becomes one column in list order. Spans, starts, shifts and `cols` apply from 768px up; `cols` 3+ shows 2 columns on tablets.
- `shift` (`down-sm` `down-md` `down-lg` `up-sm` `up-md`) offsets a grid child vertically on desktop only. Use it for staggered compositions.
- `hide`: `mobile` or `desktop` removes a node on that viewport. Use it for decoration that would crowd a phone.

## Layer placements (`place`, only for children of a `layer`)
| Value | Desktop | Mobile |
|---|---|---|
| `top-left` `top-right` `bottom-left` `bottom-right` | Pinned to that corner, hanging ~32px outside the base | Pinned, smaller offset |
| `center` | Centred over the base | Same |
| `left-overhang` `right-overhang` | A card overlapping the base's lower side, sticking out ~64px past its edge, max 62% wide | Drops below the base, overlapping it by 48px |
| `bottom-overhang` | A card overlapping the base's bottom edge by ~112px, inset from the sides | Overlap reduced to 56px |
| `top-overhang` | The same at the top edge | Same, reduced |
| `behind` | A decorative block offset behind the base (shape, colour panel, frame) | Same, smaller |
| `inset` | Fills the base and anchors its content to the bottom: text **over a photo**. Use only with an `image` base that has `variant: scrim`, and give the placed `stack` `surface: overlay` (white text) | Same |
| `inset-middle` | Like `inset`, but the content is vertically centred and left-aligned. Use with `variant: scrim-side` (photo darkened from the left) | Same |
| `offset` | Fills the base, shifted ~20px down-right, behind it. Only for `shape` `variant: frame` | Same, smaller |

**Allowed to overlap:** images, badges, shapes, cards (containers with a `surface`), display headings. **Never:** `text` or `list` (body text must not overlap anything).

## Content nodes
| Type | Fields | Notes |
|---|---|---|
| `heading` | `text`, `size`, `font`, `weight`, `italic`, `tone`, `align` | `size`: `display-xl` (type-only poster hero), `display` (hero), `h1`, `h2` (section titles), `h3` (item titles). The first heading in a hero becomes the page's `<h1>` automatically. **Two-tone:** put the closing phrase in asterisks, `"Locally rooted. *Personally invested.*"`; it goes on its own line in the accent italic |
| `text` | `text`, `size` (`lead`, `body`, `small`), `tone`, `width` | Body copy. Defaults to muted tone; `lead` defaults to ink. Keep it under ~65 characters per line (`width: prose`) |
| `label` | `text`, `tone`, `variant` (`plain` `rule`) | Small uppercase tracked label. `rule` adds a short hairline before it (the house-style section label). Short and specific; at most 2 per section |
| `button` | `text`, `url`, `variant` (`primary` `secondary` `link`), `icon` | At most **one primary** per section. `link` gets an arrow automatically |
| `image` | `img` (a client photo id, or a stock search of 3–6 concrete words), `alt`, `aspect`, `radius`, `shadow`, `width`, `variant` (`plain` `scrim` `scrim-side`), `text` (optional caption under the photo) | `aspect`: `square` `portrait` (4:5) `tall` (2:3) `landscape` (4:3) `wide` (16:9) `cinema` (21:9), or `auto` (fills its cell, e.g. a bento tile or a stretched grid child). `radius` defaults to the mask family |
| `icon` | `icon`, `variant` (`plain` `boxed`), `tone`, `size` (`h3` / `h2` for bigger) | Use only where it speeds scanning |
| `badge` | `text`, `icon`, `variant` (`pill` `circle` `seal` `tag`), `surface`, `items` | **Only with a verified fact** from the brief. `tag` = a small card: `text` is the big figure ("15 years"), `items[0]` the small caption ("of putting down roots"); place it on a photo corner |
| `quote` | `text`, `items` = [name, source], `variant` (`large` `card`) | **Only real reviews** from the brief |
| `list` | `items`, `variant` (`check` `dot` `number` `plain`), `icon`, `size` | `number` only for real sequences (steps) |
| `rating` | `text` = 1–5 | Only with a real rating from the brief |
| `divider` | `variant` (`line` `short`) | `short` is a small accent bar |

## Decoration nodes (count toward the motif budget)
| Type | Fields | Notes |
|---|---|---|
| `shape` | `variant` (`dot-grid` `line-grid` `circle` `ring` `arch` `bar` `grain` `frame`) | Usually a `layer` child with `place: behind` or a corner; often `hide: mobile`. `frame` + `place: offset` = a thin outline offset behind a photo (house style; not counted as a motif) |
| `watermark` | `text` (1–2 words), `align`, `variant` (`solid` `outline`) | A giant low-contrast word behind the section, decorative only. Max one per page |
| `marquee` | `items` (3–8 short phrases), `variant` (`text` `outline`) | A scrolling strip of real phrases (services, neighbourhoods, dishes). Max one per page |

## Motion (`motion` on any node)
`fade` · `rise` · `slide-left` · `slide-right` · `mask-lines` (display headings only) · `clip-reveal` (images) · `scale-in` (images, badges) · `count-up` (headings whose text holds a real number) · `parallax-soft` (decorative shapes and images only) · `none`

- Siblings that animate are staggered automatically in list order. **Put motion on the focal element and its group, not on every node.** A typical section has 2–4 motion nodes.
- Vary motion between neighbouring sections.

## Typical constructions
These are patterns to combine, not layouts to copy.

- **Asymmetric split:** `grid` (12-col) → `stack` span 5 + `image` span 6 start 7. Or 7 / 5, or 4 / 8 with `shift: down-md` on the smaller side.
- **image-offset-card:** `layer` → `image` (base) + `stack` with `surface: bg`, `pad: md`, `shadow: lift`, `place: right-overhang`.
- **badge-corner:** `layer` → `image` (base) + `badge` `variant: circle`, `place: top-right`.
- **image-pair-stagger:** `grid` (12-col) → `image` span 7 + `image` span 5 with `shift: down-lg`. Use different aspects.
- **collage-3:** `grid` (12-col) → `image` span 6 `rowSpan` (via the cols mode) or `layer` → large `image` + small `image` (`place: bottom-left`) + `badge` (`place: top-right`).
- **frame-offset:** `layer` → `image` (base) + `shape` `variant: arch`/`circle` with `place: behind`.
- **Bento:** `grid` `cols: 4` (or 3) → tiles as `stack`s with different `surface`s; the key tile gets `rowSpan: 2`; images with `aspect: auto` fill tiles.
- **Editorial column:** `grid` (12-col) → `label` + `divider` span 3; `stack` span 8 start 5 with a large heading and `prose` text.
- **Info strip on a hero edge:** the next section uses `pad: none` and a `grid` `cols: 3` with `surface: dark`, `pad: md`, `radius: soft`, `shadow: lift` at the top. Only use this when the hero has room.
- **Poster:** `stack` `align: start` → `heading` `size: display-xl`, then a `row` with `text` + `button`, then `marquee`.
- **Clean photo hero (house style):** section `container: full`, `pad: none` → `layer` → `image` (`variant: scrim-side`, `radius: none`, `aspect: auto`) + `stack` (`place: inset-middle`, `surface: overlay`, `width: prose`, `align: start`) with a rule label, a two-tone `display` heading, a `lead` line and a button pair.
- **Full-bleed photo hero:** section `container: full`, `pad: none` → `layer` → `image` (`variant: scrim`, `radius: none`, `aspect: auto`) + `stack` (`place: inset`, `surface: overlay`) with the heading, text and buttons. The scrim guarantees text contrast.
- **Statement:** a `stack` with `align: center` and `width: prose` → `heading` `size: h1` + `text` `lead`, with `pad: xl` on the section. One per page.

## Renderer facts worth knowing
- With the `arch`, `circle` and `pill` mask families, `radius: mask` only applies to `portrait`, `tall` and `square` images. Wide crops automatically get the soft radius, so pair arch masks with portrait images.
- A `stack` with `align: center` and a `width` is centred on the page.
- A heading in a narrow column at a large size wraps word by word. Size headings to their column: `display`/`display-xl` need 7+ columns, `h1` needs 5+, and `h2` fits 4+.
