# Snapgizi design

How every screen looks. The tokens live as CSS custom properties in `web/src/index.css`; this file says what they mean and how to use them. Every UI change follows it, and the Reviewer checks against it.

The direction is the maintainer's, built from a set of reference shots of friendly food and fitness apps (kept outside the repo). Only qualities were taken from them, never assets, art or branding. The working method (the five-line direction, the 4px grid, the copy rules, tabular numbers) comes from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Soft candy, Lilac ring"

- **Product:** a photo-first calorie and protein tracker for one person's own meals, mostly Indonesian food, logged in a few taps.
- **Character:** soft, playful, kind. It never scolds.
- **World:** a sweet shop and a lunch plate: lilac and pink pastels, rounded shapes, candy that squashes when you press it.
- **Moments:** the day's kcal ring with one big number, and the food itself (drawn plates now, meal thumbnails later).
- **Signature:** the candy button: a pill with a solid lip under it that squashes when pressed. The primary action, and only it, looks like this.

Expressive and colourful on purpose. Don't steer it back to minimal. Keep the craft: AA contrast, the 4px grid, one font family, tabular numbers.

## 2. Tokens

### Colour

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#fcf8ff` | page |
| `--color-cap` | `#f3defc` | the lilac cap curving across the top of every screen |
| `--color-surface` | `#ffffff` | cards, inputs, the ring's face |
| `--color-chip` | `#f6ecfd` | soft pills: "250 kcal left", step labels |
| `--color-track` | `#f0e6f8` | the empty part of rings and bars |
| `--color-ink` | `#33184a` | primary text (12:1 or more on every surface) |
| `--color-ink-2` | `#5a4470` | secondary text (5.6:1 or more, candy included) |
| `--color-muted` | `#6f5c82` | meta, "why" lines (4.7:1 or more; never on candy) |
| `--color-hairline` | `#eee3f7` | dividers, the welcome plate's shadow |
| `--color-field` | `#9c84b6` | input borders (3.3:1 on white) |
| `--color-candy` / `--color-candy-lip` | `#f8c4ec` / `#df98d2` | the candy button and its lip |
| `--color-on-candy` | `#33184a` | text on candy |
| `--color-focus` | `#9b5de5` | focus ring |
| `--color-error` / `--color-error-bg` | `#9c2f55` / `#fde4ee` | form errors only. Never for over target |

The four nutrients each have a candy tone. They are fills (rings, bars, dots), never text.

| Token | Value | |
|---|---|---|
| `--color-kcal` | `#9b5de5` | lilac |
| `--color-protein` | `#ec6aa8` | pink |
| `--color-carbs` | `#f0ae3c` | butter |
| `--color-fat` | `#46b89a` | mint |

### Space (4px grid)

`--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Page edges 20, card padding 12 to 16, gaps between cards 8 to 12, between sections 32.

### Type

One family: **Nunito** (variable), bundled from Fontsource (`@fontsource-variable/nunito`), never loaded from Google. Numbers always use `tabular-nums`.

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 12 | card labels, meta, "N g left" |
| `--text-sm` | 14 | secondary text, field labels |
| `--text-md` | 16 | body and inputs (16 stops phones zooming in) |
| `--text-lg` | 20 | card figures, section titles, editable targets |
| `--text-xl` | 28 | page titles |
| `--text-hero` | 52 | the number in the ring, once per screen |

Weights: `--weight-regular` 400 for text, `--weight-bold` 700 for labels, buttons and links, `--weight-heavy` 800 for titles and figures. Nunito's rounded strokes carry the heavy weights softly. That is part of the look.

### Shape and size

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 10 | small pills inside cards |
| `--radius-md` | 18 | inputs, alerts |
| `--radius-lg` | 24 | cards |
| `--radius-xl` | 32 | photos, big illustrations |
| `--radius-round` | 999 | buttons, chips, rings, bars, the nav |
| `--lip` | 4 | the candy button's lip |
| `--cap-height` / `--cap-curve` | 240 / 64 | the lilac cap (`.shell-tall` makes it 400, for log in) |
| `--ring-size` / `--ring-stroke` | 248 / 22 | the kcal ring |
| `--bar-height` | 8 | macro bars |
| `--tap` / `--tap-primary` | 44 / 52 | smallest tappable thing / primary button and inputs |
| `--column` | 440 | the app column, centred on wide screens |

### Motion

One curve, `--ease`. `--dur-fast` 120ms for feedback (the candy squash, border colours), `--dur-enter` 360ms for the page's one entrance (a short fade and rise). Reduced motion turns the entrance off.

## 3. Building blocks

- **Page:** `<main className="shell">`, then `<header className="page-head">` with an optional `.eyebrow` (the date) or `.step` ("Step 1 of 2"), one `<h1>`, and an optional `.lede`.
- **Welcome:** `.shell.shell-tall` with `.welcome`: the drawn plate (`<PlateArt />` in `.welcome-plate`), "Snapgizi" as the `<h1>` and a lede. Only on screens without a session.
- **Form field:** `<label className="field">Label <input /></label>`. Short numbers side by side in `.field-row`. Decimal numbers are `type="text" inputMode="decimal"` and read with `parseAmount`, which takes "62,5" or "62.5" (phones set to Indonesian type a comma).
- **Candy button:** `className="button-primary"`, one per screen, full width.
- **Quiet action:** `className="button-text"`, underlined ink text, centred in `.center` under a form. Back, switch mode, log out.
- **Error:** `<p role="alert" className="alert">`.
- **Kcal ring:** `<KcalRing eaten={…} target={…} />`: the hero number, "of N kcal", and a pill with "N kcal left" or "N kcal over". Past the target the ring stays full and a thin, lighter outer arc shows the overflow (up to a quarter of the target).
- **Macro card:** `<MacroCard macro="protein" label="Protein" eaten={…} target={…} />` in `.macros` (three across): a dot in the nutrient's tone, "63 / 113 g", "50 g left" or "7.9 g over", and a bar. Over target the bar is simply full.
- **Card:** `.card`, white, `--radius-lg`. Onboarding targets are cards with a dot in the nutrient's tone.
- **Empty state:** `.empty`, a card with the drawn plate and one plain line ("Nothing logged yet").
- The maths and wording live in `src/nutrients.ts` (`progress`, `leftOrOver`, `formatAmount`, `parseAmount`) and the user's local day in `src/day.ts` (`formatDay`), each tested on its own.

## 4. Planned screens

Built with their tickets, in this style:

- **Week strip (with History, 06):** seven date circles above "Today", Mon to Sun, each a mini kcal ring for that day; today filled with candy pink. Tapping a day opens it. It ships when past days have data, not as decoration before.
- **Floating nav (when there are two or more places to go):** a white pill floating above the bottom edge: Today, History, a big round candy **Scan** button in the centre, Manual, Settings. Line icons, one set, labels under them.
- **Scan (04):** a dark plum screen (`--color-ink` as the background), the camera view inside four rounded candy viewfinder corners, "Fit the whole plate inside the corners", a big round candy shutter and a gallery button. While the AI reads: "Reading your plate" and a soft progress, never a spinner alone.
- **Check meal (04, 05):** the photo is the moment (column width, `--radius-xl`); then the total kcal big with P/C/F dots beside it and a line "Today after this: 1510 of 1410 kcal, 100 kcal over"; the items as rows (name, portion in muted, kcal right); uncertain items get a small "estimate" chip, never an alert colour; at most two questions as round chips (chosen = candy with its lip); the meal-slot chips; then the candy Save.
- **Meal rows (Today, History):** a white card per meal: the meal's thumbnail in a round frame (a drawn plate for manual entries), slot and time in muted, the name, P/C/F with their dots, and kcal right-aligned.
- **History (06):** the week strip, then one card per day with a mini ring and the day's kcal against target; a day opens its meal rows.
- **Settings (07):** plain fields like onboarding; targets as the same cards as onboarding step 2 (move `Target` out of `Onboarding.tsx` when Settings needs it); log out as a quiet action at the bottom.

Not in v1, so not designed for: recipes, community, meal plans, water, heart rate, workouts (parked for v2), premium or upsell screens.

## 5. Do and don't

Do:
- Let colour mean something: lilac is kcal, pink protein, butter carbs, mint fat, everywhere.
- Say what is left or over in plain words: "100 g protein left", "150 kcal over". Use `leftOrOver`.
- Use sentence case and plain words. Titles name the place ("Today", "Your targets"), not a greeting.
- Show numbers one way: kcal whole, no thousands separator (`1410`); grams with one decimal only when needed, with a point (`142.5`, `113`). Use `formatAmount`.
- Draw food simply and in code (flat SVG plates, a few shapes), in the candy palette.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 412px (no sideways scroll) and 1280px (the column stays centred).

Don't:
- No red, warning icons or "you failed" for over target. Over is the same lilac, lighter, with the word "over".
- No neon, glows, glass, gradients between hues, or gradient text. Pastels are flat.
- No stock avatars, stock food photos or emoji in the interface. Food is drawn, or it is the user's own meal thumbnail.
- No second candy button on a screen, and nothing else with a lip.
- No uppercase labels with wide tracking, no italic for emphasis, no second font.
- No "!" anywhere, and no trailing period on titles, labels, buttons or one-line ledes.
- No new colour, size or radius without adding a token here and in `index.css` first.
- No looping animation, bounce, `transition: all`, or hover that moves things. The squash on press is the only movement besides the entrance.
