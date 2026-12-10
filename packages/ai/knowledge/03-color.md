# 03 · Colour

## Roles (always exactly these)
| Role | Use |
|---|---|
| `bg` | Page background. An off-white or deep tone, never pure #FFFFFF or #000000 |
| `surface` | Alternate section background and panels. A step lighter or darker than `bg`, same hue family |
| `ink` | Headings and body text. A near-black or near-white tinted toward the brand hue |
| `muted` | Secondary text and hairlines. Still ≥4.5:1 on `bg` for text |
| `accent` | Actions and a few highlights. The brand's strongest colour |
| `onAccent` | Text and icons placed on `accent`. ≥4.5:1 against it |
| `dark` | Anchor sections. A deep, brand-tinted shade, not pure black |
| `onDark` | Text on `dark` |

The palette has 3–5 distinct hues in total: one accent, 2–3 tinted neutrals, and optionally one secondary accent. Use the secondary accent rarely.

## Proportion
- **60-30-10:** about 60% `bg`/`surface`, 30% `ink`/`dark`, 10% `accent`.
- The accent is spent on actions (buttons, links), one or two highlights per section and key icons. If the accent is everywhere, nothing stands out.
- A dominant colour with one sharp accent looks confident. Five evenly used colours look timid.

## Neutrals
- **Tint every neutral** toward the brand hue (OKLCH chroma about 0.005–0.02). Grey with no hue looks unfinished.
- Warm the off-white for hospitality, food, beauty and craft. Cool it for clinical, legal, tech and finance. "Warm" never means beige-plus-terracotta by default (see the ban list).
- Borders and hairlines are `ink` at low opacity or `muted`. Shadows are tinted with the surface hue, never neutral grey.

## Dark sections
- `dark` is a deep shade of the brand family: ink-navy, forest, roast brown, aubergine, deep teal, graphite with a hue.
- On dark surfaces, lighten and slightly desaturate the accent so it doesn't vibrate. Body text on dark uses `onDark` at about 85–90% strength, never full white for long text.

## Brand colours from the client
- Keep the client's brand colour as `accent` when it passes contrast. If it fails as a text or button colour, keep it for large shapes and decoration, and derive a darker or lighter variant for text and buttons.
- Never replace a client's brand colour with your preference. Build the neutrals around it.

## Gradients
- These are allowed:
  - a tonal ramp of one hue
  - analogous hues close in lightness
  - a soft radial glow behind hero media
- Use 2–3 stops, add subtle grain, and keep one temperature (never mix warm and cool).
- Not allowed: gradient text, indigo→violet, rainbow meshes, purple glow orbs.

## Contrast (hard rules)
- Body text 4.5:1. Large text (24px+, or 19px+ bold) and UI components 3:1.
- Text on images always has a protection layer: a scrim, gradient, solid panel or duotone. The protection must hold at every breakpoint.
- Hover, focus and active states increase contrast. Never communicate state with colour alone.
