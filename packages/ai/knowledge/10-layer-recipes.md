# 10 · Layer recipes

Overlap and layering create depth, which is the biggest difference between a premium site and a flat template. Overlap is also where generated layouts break most often: text collides and mobile overflows. So **overlap is only allowed through these named recipes**. Each recipe states its mobile behaviour and its safety rule. The renderer verifies every overlap; if text collides, the section falls back to its non-overlap version automatically.

Limits: **at most 1–2 recipes per section and 1–2 per viewport.**

| Recipe | What it looks like | Desktop rule | Mobile (≤767px) |
|---|---|---|---|
| `image-offset-card` | A text or stat card overlaps one edge of a large image by 48–96px | The card covers at most 30% of the image; never over a face | Card stacks below the image with a −32px overlap, or no overlap |
| `badge-corner` | A circular or pill badge pinned to an image corner, half outside | Size 96–140px; carries a verified fact | Size 72–96px; stays inside the viewport |
| `edge-straddle` | A strip or card sits on the boundary between two sections (e.g. the info strip on the hero's bottom edge) | Overlaps each section by 40–80px; the next section's padding increases by the overlap | Overlap reduces to 24–32px, or none |
| `image-pair-stagger` | Two images of different ratios, one shifted down by 64–128px and overlapping the other by 10–20% | The larger image is behind | Side by side at 60/40 with a smaller shift, or stacked |
| `collage-3` | Three images: one large, two smaller overlapping its corners | The smaller ones overlap by at most 20% and never cover the main subject | Large image plus a row of two |
| `type-over-image` | Display headline partly overlapping an image edge | Only display size; protected by a solid surface or a scrim; at most 25% of the headline over the image | Headline above the image, no overlap |
| `text-on-photo` | Copy over a full-bleed photo (`inset` placement on a `scrim` image) | The scrim guarantees contrast; text is anchored bottom-left | Same; the photo gets a minimum height |
| `bleed-edge` | An image or colour block extends to the page edge beyond the container | One side only | Full width |
| `watermark` | A giant low-contrast word behind the section content | Contrast with bg ≤1.3:1; `aria-hidden`; never behind body text | Hidden or reduced to one line |
| `frame-offset` | An outline or solid frame offset 16–24px behind an image | Same radius family as the image | Kept, offset 12px |

## Safety rules (all recipes)
- Body text never overlaps an image or another element. Only display headlines, badges and cards (whose own background protects their text) may overlap.
- An overlapping element never covers faces, the focal product, logos or CTAs.
- Every overlap has a `z` order and stays within the safe area. Nothing causes horizontal scroll at 375px.
- The overlap is decorative. The section's content order in the DOM is the reading order, and screen readers ignore the layering.
