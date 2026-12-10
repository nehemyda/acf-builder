# Design Knowledge Base

This is the design brain of ACF Builder. Every design call sends these files to Gemini as one fixed system prefix, so implicit caching can reuse it. They are written **to the model**: direct, specific and measurable.

Research and sources: `docs/08-ai-design-research.md`.

## Files and load order

| # | File | Used by |
|---|---|---|
| 00 | `00-role.md` — who you are, how you work, non-negotiables | all design calls |
| 01 | `01-principles.md` — composition, grid, hierarchy, whitespace, rhythm | all design calls |
| 02 | `02-typography.md` — scale, pairing, tracking, type as image | all design calls |
| 03 | `03-color.md` — palette roles, neutrals, dark sections, contrast | direction, sections |
| 04 | `04-imagery.md` — photos, masks, decoration and motif budget | direction, sections |
| 05 | `05-motion.md` — choreography, timing, easing, parallax, reduced motion | sections |
| 06 | `06-conversion.md` — trust, CTA placement, mobile, copy rules | page plan, sections |
| 07 | `07-industries.md` — mood levers per industry, breaking one convention | direction |
| 08 | `08-ban-list.md` — generic and AI patterns you must not produce | all calls + critic |
| 09 | `09-direction-deck.md` — the design axes, dealt by code, that you art-direct within | direction |
| 10 | `10-layer-recipes.md` — the only allowed overlap and layering patterns | sections |
| 11 | `11-critique-rubric.md` — how designs are scored and repaired | critic only |
| 12 | `12-node-vocabulary.md` — the node types and fields a section is built from | sections, critic |

## Editing rules

- Every rule must be something a model can apply and a reviewer can check. Write "Section padding 96–128px on desktop", never "use generous spacing".
- Keep numbers consistent across files. If you change a number, search for it everywhere.
- Add to `08-ban-list.md` whenever QA or Admin review finds a pattern Gemini keeps over-producing. The ban list is a living document.
- Bump `version` in `manifest.json` when you change content. Designs record the version they were made with.
- Never put client facts or examples copied from real sites here.
- Never put examples here that the model could copy literally. Describe principles, not finished layouts.
