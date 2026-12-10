# 15 · House style: clean, confident, restrained

This is the quality bar for every site. The reference is a well-built local-business site: calm cream or white pages, one dark brand colour, a warm accent, a serif or bold sans heading with an italic second voice, small labels, thin lines and real photos. It looks expensive because of **restraint and consistency**, not effects.

When this file and the dealt direction disagree, keep the direction's personality (fonts, palette, hero type) but apply these proportions and details.

## Proportions
- **Headline sizes:** hero `display` (or `display-xl` only for a type-only poster hero). Section titles `h2`. Card titles `h3`. Never `display` below the hero.
- **Body:** `body` for paragraphs, `small` for card descriptions, captions and facts. Use `lead` once per section at most, for the line under a headline.
- **Spacing:** sections use `pad: lg`; strips use `sm`; `xl` only for a single closing band. Big empty bands look unfinished, not premium.
- **Width:** keep copy narrow (`width: prose` or a 4–5 column span); headlines in 6–7 columns.

## The details that make it look designed
- **Label with a hairline:** a `label` with `variant: "rule"` above most section titles (short, informative: "What we do", "Visit us in Wells", "Simple from the start"). It replaces numbered section labels.
- **Two-tone headlines:** write the closing phrase of a hero or section title in asterisks: `"Your outdoors. *Our expertise.*"`. The starred phrase is set on its own line in the accent italic and accent colour. Use it on the hero and on 2–4 section titles per page; leave the rest plain. Only the **closing** phrase, never a single word in the middle. Every starred phrase is used **once on the whole site**, and no section heading repeats the tagline or the hero headline. Display headlines stay short: 4–9 words including the starred phrase; the rest goes in the lead text.
- **Split section headers:** title block on the left (span 7: label + h2), a short intro and an arrow `link` button on the right (span 4, start 9), aligned to the bottom (`align: end`).
- **Thin-bordered cards:** cards are `stack`s with `outline: true`, `radius: soft`, `pad: md`, no shadow, on the page background. Put a round icon chip (`icon` `variant: boxed`) at the top. Shadows are only for elements that float over a photo (a fact tag, an overhang card).
- **Framed photos:** a story or visit photo gets a thin frame offset behind it (`layer` → `image` + `shape` `variant: frame` with `place: offset`). Optionally a fact `badge` `variant: tag` (big number + small caption in `items`) overlapping a corner.
- **Hero:** a real photo hero is the default when photos exist: `image` `variant: scrim-side` with a left-aligned `stack` `place: inset-middle`, `surface: overlay`, `width: prose`. Follow it with an **info strip** (address · hours · phone, or three trust facts) on `primary` or `dark`, `pad: sm`.
- **Links:** secondary actions are `link` buttons with `arrow-up-right` ("Explore all services ↗"), not extra filled buttons.
- **Buttons:** one solid primary + one outline `secondary` at most per section. Buttons are compact; never stack three.
- **Dark anchor:** one dark section per page (process, numbers or the closing call) breaks the light rhythm.

## Specific beats generic (copy)
- Headlines state a **concrete fact** about this business, in plain words: "Twenty-four rooms at the end of the coast road", "Eight tables, one menu, whatever the boats bring in", "Most emergency calls reached within 90 minutes". Not slogans like "Excellence in every detail" or "Your trusted partner".
- Use the brief's real numbers, places, years, names and times. If the brief has none for a spot, write a plain description, never an invented figure (`[[NEEDS CONTENT: …]]` rules still apply).
- Lead lines under a headline add two concrete details, not adjectives.

## Editorial details (use 2–3 per page, where the brief has the facts)
- **Edge bar on the hero:** a light card overlapping the photo's bottom edge (`stack` `place: bottom-overhang` inside the hero `layer`, holding a `grid` `cols: 4`): three real facts (area, hours, response time or "from" price) and the main action. Good for trades, hotels, restaurants, clinics. Use it instead of a separate info strip, not as well.
- **Facts row:** under a hairline `divider`, three real numbers as small `h3` headings with a tiny unit line under each (24 / rooms · 40 m / above the tide). Only true numbers from the brief.
- **Numbered photo captions:** an image's `text` becomes a small caption under it: `"01 — The headland from above, at half tide"`. Plain, factual, numbered in page order. Max 3 per page; never on scrim photos.
- **Detail line on cards:** under a card title, one small line of real specifics separated by ` · ` (size · capacity · duration · count), and a footer row after a hairline with the real price on the left and a `link` ("View") on the right. Only with real prices/details; otherwise leave the footer out.
- **Quote band:** one full-width photo with a real review centred on it (`layer` → `image` `variant: scrim` + `stack` `place: inset-middle`, `align: center`, `surface: overlay` → `quote` `large`). Once per page at most, between two denser sections.

## Alignment
- Left-align by default. Centre only a short intro statement or a closing call, and never more than two centred sections in a row.
- Card text is left-aligned. Centred card text looks like a template.

## Restraint
- Two colours plus one accent. The accent (gold, terracotta, sage…) is for the italic voice, labels, icons and small rules — not for big panels.
- No decorative blobs, gradients, glow, or more than one decorative motif per page.
- Every section has one job and at most ~8 visible elements before its repeated items.
