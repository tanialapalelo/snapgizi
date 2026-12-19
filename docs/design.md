# Snapgizi design

How every screen looks. The Developer follows it when building a screen; the Reviewer checks UI changes against it. The tokens live in `web/src/index.css`; this file says what they mean and when to use them. If a rule here is wrong, change it in its own PR.

The direction was made with unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Enamel plate"

- **Product:** Snapgizi shows someone who eats everyday Indonesian food their calories, protein, carbs and fat for today, against their own targets, by snapping the plate instead of typing.
- **Character:** calm, warm, matter-of-fact.
- **World:** the white enamel plate with a navy rim that every warung and home kitchen has, on a table in daylight. That gives warm enamel neutrals for every surface and enamel navy as the one accent.
- **Moments:** the only places with real colour. (1) Today's four nutrient bars, each in its own food tone. (2) The four suggested targets in onboarding, with the same tones. (3) Later, the meal photo on Check meal.
- **Signature:** the **rim** and the **target tick**. The day's totals (and the targets being set) sit inside a plate with a thick navy rim. Every nutrient bar has a thin ink tick at 100% of its target; eating past it just runs the bar past the line, lighter, with "150 kcal over" in grey. The rim and the tick appear there and nowhere else.

## 2. Tokens

Use the custom properties, never raw values. Need a value that is not here? Add a token in `web/src/index.css` in the same PR and say why.

### Colour

| Token | Use |
| --- | --- |
| `--color-bg` | the page (the table) |
| `--color-surface` | the plate, inputs |
| `--color-raised` | bar tracks, a pressed or selected surface |
| `--color-ink` | primary text, the target tick |
| `--color-ink-2` | secondary text, ledes |
| `--color-muted` | meta, captions, "why" lines, "over" amounts |
| `--color-hairline`, `--color-hairline-strong` | dividers; input borders |
| `--color-accent`, `--color-accent-hover`, `--color-on-accent` | the primary button, the rim, text links, focus ring |
| `--color-kcal`, `--color-protein`, `--color-carbs`, `--color-fat` | the four nutrients: navy, tempe brown, rice-straw gold, coconut brown. Only on bars and target ticks |
| `--color-error`, `--color-error-bg` | form errors (wrong password, server unreachable). Never for over target |

One accent. Navy marks the primary action on a screen, links, focus and the rim. Nothing else gets colour except the nutrient tones inside bars.

### Space (4px grid)

`--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 · `--space-8` 32 · `--space-10` 40 · `--space-12` 48 · `--space-16` 64

- Inside a group (label to its input, rows of one list): 4 to 12.
- Between groups (fields in a form, the plate and what follows): 20 to 24.
- Between sections: 32 to 64. Page edges: `--space-5`.

### Type

One family: **Bricolage Grotesque** (variable, bundled with the app from `@fontsource-variable/bricolage-grotesque`, never loaded from Google).

| Token | Size | Use |
| --- | --- | --- |
| `--text-xs` | 13 | meta, "why" lines, "over" amounts |
| `--text-sm` | 14 | labels, secondary text, nutrient rows |
| `--text-md` | 16 | body, inputs (16 stops phones zooming in) |
| `--text-lg` | 20 | the brand, editable figures |
| `--text-xl` | 32 | page titles (`h1`, one per screen) |
| `--text-figure` | 48 | the day's calories, once per screen |

Weights: `--weight-regular` 400 for text, `--weight-medium` 500 for labels and links, `--weight-strong` 600 for titles, buttons and figures. Nothing heavier. Numbers always use `font-variant-numeric: tabular-nums`.

### Shape and size

| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | 6 | small tags |
| `--radius-md` | 10 | inputs, alerts |
| `--radius-lg` | 16 | cards inside a screen (meal rows, sheets) |
| `--radius-plate` | 24 | the rimmed plate only |
| `--radius-round` | 999 | the primary button, bars, the brand mark |
| `--rim` | 4px navy | the plate only |
| `--tap` | 44 | the smallest tappable height |
| `--tap-primary` | 52 | the primary button |
| `--column` | 440 | the app column; on wide screens it is centred |

### Motion

One curve, `--ease`. `--dur-fast` (150 ms) for hover and press, `--dur-enter` (360 ms) for the one page entrance (fade and rise 8px). Animate only colour, opacity and transform. `prefers-reduced-motion` turns the entrance off.

## 3. Building blocks

- **Page:** `<main className="shell">`, then an optional `<p className="step">` ("Step 1 of 2"), one `<h1>`, an optional `<p className="lede">`.
- **Brand:** `<Brand />` (the plate mark and the name). Only on screens without a session.
- **Form field:** `<label className="field">Label <input /></label>`. Short numbers side by side in `.field-row` (three columns).
- **Primary button:** `className="button-primary"`, one per screen, full width.
- **Quiet action:** `className="button-text"` (navy text, underlined, aligned with the column). Back, switch mode, log out, "+ Manual".
- **Error:** `<p role="alert" className="alert">`.
- **Plate:** `<section className="plate">`, with the rim. Only for the day's totals and the targets being set.
- **Nutrient bar:** `<NutrientBar nutrient="protein" label="Protein" eaten={…} target={…} unit="g" />`, with `lead` for calories at the top of the plate. The maths is in `src/nutrients.ts` (`barGeometry`, `formatAmount`), tested on its own.

## 4. Planned screens

- **Today (ticket 03):** title "Today" and a lede with the count of meals; the plate with calories (`lead`), protein, carbs and fat bars; then the big "Snap meal" primary button, "+ Manual" as a quiet action and the weight chip; then meals grouped by slot as plain rows (name, portion in muted, kcal right-aligned). Over target: the bar runs past the tick, lighter, with "N kcal over" in muted text. Never red, never "failed", never a warning icon.
- **Check meal (04, 05):** the photo is the moment (full column width, `--radius-lg`), then items as rows with their numbers, then at most two question chips (`--radius-round`, hairline border, navy border and `--color-raised` when chosen), the slot picker, then "Save" as the primary button. Uncertain items say so in muted text ("estimate"), not with an alert colour.
- **History (06):** one row per day: the date, then kcal against target as a compact `NutrientBar` (no plate, no rim). Tap a day to see its meals as on Today.
- **Settings (07):** plain fields like onboarding, targets editable in the same layout as onboarding step 2 (move `Target` out of `Onboarding.tsx` into its own file when Settings needs it), log out as a quiet action at the bottom.

## 5. Do and don't

Do:
- Keep the chrome quiet: neutrals, hairlines, one navy accent. Let the bars and the photo carry the colour.
- Use sentence case and plain words. Titles name the place ("Today", "Your targets"), not a greeting.
- Show numbers one way: kcal as whole numbers without a thousands separator (`1560`); grams with one decimal only when needed and a point (`142.5`, `113`). Use `formatAmount`.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 412px (no sideways scroll) and 1280px (the column stays centred).

Don't (unslop's slop signs):
- No gradients between hues, gradient text, glows, coloured shadows, blobs or glass.
- No red or warning colours for over target, and no "you failed", "oops" or "!" anywhere.
- No emoji in the interface, no sparkles, no "New" or "AI" badges.
- No uppercase labels with wide tracking, no weights above 600, no italic for emphasis.
- No trailing period on titles, labels, buttons or one-line ledes; sentences of a paragraph keep theirs.
- No new font, accent colour or radius without adding a token here first.
- No pills for everything: only the primary button, bars, chips and the brand mark are round.
- No looping animation, bounce, `transition: all`, or hover that moves things.
- No second rim or tick anywhere else: they mean "your day against your targets".
