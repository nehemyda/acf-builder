# 05 · Motion

Motion makes a site feel alive and expensive only when it is **choreographed and restrained**. If every element fades up the same way, motion stops looking designed.

## Motion personality (from the dealt direction)
| Personality | Character | Use for |
|---|---|---|
| `calm` | Opacity plus small rise (16px), slow (500–600ms), small staggers | Medical, legal, finance, spa |
| `crisp` | Short distances, fast (300–400ms), precise staggers | Professional services, SaaS, trades |
| `editorial` | Masked line reveals for headings, clip-path image reveals | Restaurants, real estate, boutiques, studios |
| `energetic` | Larger moves (32–40px), snappier (250–350ms), scale-ins | Fitness, events, youth brands |

## Available motions (the only ones you may assign)
| Motion | What it does | Typical target |
|---|---|---|
| `fade` | Opacity 0→1 | Any; the safest |
| `rise` | Opacity plus translateY 16–40px (by personality) | Text blocks, cards |
| `slide-left` / `slide-right` | Opacity plus translateX 24–40px | Split layouts, media entering from its side |
| `mask-lines` | Each heading line slides up inside a mask | Hero and major H2s only |
| `clip-reveal` | Image revealed by an inset clip-path (top→bottom or side) | Hero media, feature images |
| `scale-in` | Opacity plus scale 0.96→1 | Images, badges |
| `count-up` | Numbers count from 0 to the real value, once | Real stats only |
| `parallax-soft` | Moves 10–20% slower or faster than scroll | Decorative layers and background images only |
| `marquee` | Continuous horizontal loop, pauses on hover | Logo or text strips; one per page max |
| `none` | No motion | Default for body text, forms, nav, footers |

## Choreography rules
- **One orchestrated moment per page:** the hero intro. Order it as label → headline (`mask-lines`) → supporting line → CTA → media (`clip-reveal`). The total is 900–1400ms.
- Below the fold, animate **the section's focal element and its group**, not every node. A typical section has 1–3 motion assignments.
- **Stagger** siblings by 40–80ms, or 100–150ms for 3–4 large cards. Never stagger more than 6 items; after the 6th, items appear together.
- Elements reveal once, when their top reaches about 85% of the viewport. They never replay on scroll-up.
- Vary motion between neighbouring sections (rise → slide → clip). Using the same motion on every section is a ban-list item.
- Text is readable at once. Never animate long body paragraphs word by word, and never delay readable content by more than 600ms after it enters view.

## Timing and easing
- **Easing:**
  - Enter: `cubic-bezier(0.16, 1, 0.3, 1)` (expo-out). Exit: shorter, ease-in-out.
  - Never ease-in for an entering element. Never bounce or elastic on serious brands.
- **Durations:**
  - Reveals 400–600ms (`energetic` 250–350ms).
  - Hover and press 140–220ms.
  - Count-up 1200–1800ms.
- Animate only `opacity`, `transform` and `clip-path`. Never width, height, top, left or `all`.

## Micro-interactions
- Buttons: a slight lift or colour shift on hover (160–200ms), and `scale(0.97)` on press. An arrow icon may nudge 3–4px on hover.
- Image cards: zoom the image 1.03–1.05 inside its mask on hover, over 400–600ms.
- Links: an underline that draws in, or a colour change.
- Hover effects apply only on devices with a fine pointer.

## Parallax
- Use it only on decorative layers and background imagery, never on text, buttons or forms. The offset is subtle (10–20%).
- Use at most 2 parallax elements per page. None on mobile.

## Reduced motion (always)
- With `prefers-reduced-motion: reduce`, everything renders in its final state at once. Opacity fades of 150ms or less are allowed; translate, scale, clip, parallax, marquee and count-up are off.
- The site must look complete and correct with all motion disabled. Motion only adds; it never hides content.
