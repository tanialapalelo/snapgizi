# Night and lime: reference code

Working code of the new look, from a trial the maintainer approved. **It is not part of the app**: nothing imports it, and the last "Night and lime" ticket deletes this folder. `docs/design.md` decides; where the two differ, follow `docs/design.md`.

These are whole files as they were in the trial, based on `main` at `5669197`. Move over only what your ticket covers, into the same file under `web/src/`. The branch `trial/night-lime` has the same code as a running app.

| File | Ticket it belongs to |
|---|---|
| `night.css`: `:root` tokens, nav, "Inner pages, forms and buttons" | theme, navigation, forms and login |
| `App.tsx`, `Night.tsx`, the Today styles in `night.css` | Today |
| `History.tsx`, `NightChart.tsx`, the History styles | History and past days |
| `Scan.tsx`, `CheckMeal.tsx`, `OriginTiles` in `OriginChips.tsx`, their styles | Scan and Check meal |

What the trial left undone, and the tickets finish:
- `night.css` is a second stylesheet loaded after `index.css`, with fixed values. In the app it becomes tokens and rules in `index.css`, and the old rules it overrides go away. There is no `night.css` at the end.
- No tests were written or updated, so many old ones look for the old text and layout.
- Small changes outside these files: the font (`@fontsource-variable/work-sans` in place of `@fontsource-variable/figtree` in `main.tsx`), `theme-color` `#1b191a` in `web/index.html`, and the check mark in `index.css` drawn in `#161415` instead of white.
