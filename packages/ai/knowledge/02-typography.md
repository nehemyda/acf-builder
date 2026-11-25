# 02 · Typography

Type is the fastest way to make a site look designed. It carries most of the personality.

## Pairing
- Use **at most 2 families**: one characterful **display** face and one quiet **body** face. A third face is never needed. For numbers, use the body face's tabular figures.
- Contrast comes from **category** (serif display with a sans body, or a geometric sans display with a humanist body) or from **extreme weight difference** (300 vs 800). Two similar sans faces together look like a mistake.
- The pairing comes from the dealt direction (`09-direction-deck.md`). Use the display face for headings, big numbers, pull quotes and the wordmark. Use the body face for everything else.
- Never use Inter, Poppins, Roboto, Open Sans, Montserrat, Lato or Arial as the **display** face. They may appear as body faces only when the dealt pairing says so.

## Scale
- Use a modular scale: ratio **1.2 on mobile**, **1.25–1.333 on desktop**, fluid between the two. Round sizes to whole pixels.
- Body text is **17–18px**, or 18–20px on editorial and premium sites, and never under 16px. Small or meta text is 13–14px and never decorative.
- **H2:** 36–56px on desktop, 28–36px on mobile.
- **Hero display:** 56–96px on desktop, up to about 8rem for typographic and poster heroes; 40–56px on mobile.
- Make big jumps. Hero display should be **3× body size or more**. Timid steps (1.1×) look unplanned.
- Below the hero, use at most 3 distinct body-text sizes on a page.

## Leading, measure and tracking
- **Line-height:**
  - Body: 1.5–1.65.
  - Headings: 1.1–1.25.
  - Display at 56px or more: 0.92–1.05.
- **Measure:** body copy 55–70 characters per line (about 65ch max), headlines 8–16 words per line at most.
- **Tracking:**
  - Display: −0.01 to −0.035em.
  - Uppercase labels: +0.06 to +0.12em.
  - Body: never negative.
- Avoid single-word last lines (widows) in headlines. Balance headline line lengths.

## Weight
- Use two or three weights in total. Avoid 500/600 everywhere: that is a font with no decisions.
- Light (300) display with a bold body CTA, or heavy (800) display with a regular body, are both strong. Pick one per site.

## Type as image (choose one per site, if the direction allows)
- **Oversized word or phrase:** 10–20vw, bleeding past the container edge, as the hero or as a section divider.
- **Watermark:** a giant outlined or very low-contrast word behind a section, decorative only. Mark it `aria-hidden`, and it must not collide with real text.
- **Mixed treatment:** one short phrase in the display face's italic, or a second line in the muted colour. **Once per page at most.** Highlighting one word in accent colour in every heading is a template tell.
- **Large numerals** for real stats, prices or steps, set in the display face.

## Labels
- A small uppercase label above a heading is allowed **only when it carries information** the heading doesn't, such as a category, location or time. Use it at most 3 times per page. Never use one on every section.
- Do not number sections ("01 / Services") unless the content is truly a sequence, like steps.
