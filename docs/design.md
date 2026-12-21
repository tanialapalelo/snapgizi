# Snapgizi design

How every screen looks. The tokens live as CSS custom properties in `web/src/index.css`; this file says what they mean and how to use them. Every UI change follows it, and the Reviewer checks against it.

The direction is the maintainer's, built from a set of reference shots of friendly food and fitness apps (kept outside the repo). Only qualities were taken from them, never assets, art or branding. The working method (the five-line direction, the 4px grid, the copy rules, tabular numbers) comes from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Soft candy, Lilac ring"

- **Product:** a photo-first calorie and protein tracker for one person's own meals, mostly Indonesian food, logged in a few taps.
- **Character:** soft, playful, kind. It never scolds.
- **World:** a sweet shop and a lunch plate: lilac and pink pastels, rounded shapes, candy that squashes when you press it.
- **Moments:** the day's kcal ring with one big number, and the food itself (drawn plates now, meal thumbnails later).
- **Signature:** the candy button: a pill with a solid lip under it that squashes when pressed. The primary action, and only it, looks like this. The round Scan button in the nav is the one other candy element, because Scan is the app's main action.

Expressive and colourful on purpose. Don't steer it back to minimal. Keep the craft: AA contrast, the 4px grid, two fonts with fixed roles, tabular numbers where numbers line up.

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

Two families, both variable and bundled from Fontsource, never loaded from Google:

- **Fraunces Soft** (`@fontsource-variable/fraunces/soft.css`, `--font-display`): page titles, the ring's number, card figures and the Check meal total. Its soft, chunky shapes are the sweet-shop part of the look. Nothing else uses it.
- **Figtree** (`@fontsource-variable/figtree`, `--font-ui`): everything else: body, labels, buttons, inputs, lists, nav.

Anything that must line up in a column (kcal on the right of meal rows, history figures) is Figtree with `tabular-nums`. The hero number is Fraunces and may use proportional figures; check it does not jump as digits change.

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 12 | card labels, meta, "N g left" |
| `--text-sm` | 14 | secondary text, field labels |
| `--text-md` | 16 | body and inputs (16 stops phones zooming in) |
| `--text-lg` | 20 | card figures, section titles, editable targets |
| `--text-xl` | 28 | page titles |
| `--text-hero` | 52 | the number in the ring, once per screen |

Weights: `--weight-regular` 400 for text, `--weight-bold` 700 for labels, buttons and links, `--weight-heavy` 800 for titles and figures. Fraunces Soft at 800 to 900 is the one expressive voice; keep Figtree at 400 to 800 and let it stay quiet.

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
| `--column` | 440 | the app column on phones |
| `--column-wide` | 1080 | the page body from 960px up, beside the rail |
| `--icon` / `--icon-sm` | 24 / 18 | nav and slot icons / icons inside a small round chip |
| `--chip-icon` | 32 | the round chip behind a nutrient or slot icon |
| `--nav-height` / `--nav-scan` | 64 / 68 | the floating nav pill / the round Scan button that rises above it |
| `--rail` | 96 | the nav as a left rail from 960px up |
| `--thumb` | 56 | the round meal thumbnail in a meal row |
| `--week-ring` / `--day-ring` | 36 / 48 | a day's mini ring in the week strip / in History |

### Motion

One curve, `--ease`. `--dur-fast` 120ms for feedback (the candy squash, border colours), `--dur-enter` 360ms for the page's one entrance (a short fade and rise), `--dur-ring` 900ms for the kcal ring drawing itself in once. Reduced motion turns both off.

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
- **Icons:** one set, **lucide** (`lucide-react`, imported one by one), line style, 2px stroke, `currentColor`, `aria-hidden` when a label sits beside them. Sizes `--icon` and `--icon-sm`. Meaning is fixed: Home = Today, History = History, Camera (scan frame) = Scan, Pencil = Manual, Settings = Settings; Flame = kcal, Beef = protein, Wheat = carbs, Droplet = fat; Sunrise = breakfast, Sun = lunch, Moon = dinner, Cookie = snack. Icons never stand alone as the only label for an action.
- **Nutrient chip:** a `--chip-icon` circle filled with the nutrient's tone at 22% on white, the icon in ink. Sits at the top of a macro card.
- **Floating nav** (`<nav aria-label="Main">`): see section 4. Built once, shown on Today, History and Settings only.
- **Week strip:** seven day buttons Mon to Sun, each a `--week-ring` mini ring with the date inside. Today sits on a white pill with a candy date. A tap opens that day.
- **Slot section:** one per meal slot, in order. Header: slot icon chip, slot name (bold), the slot's kcal at the right, and a `--tap` plus button that adds a meal to that slot. With meals it holds meal rows; **without meals it is one dashed row** (`--color-field` border, 2px) with the slot's icon, its name, one plain line, and a plus. An empty day therefore shows four inviting rows, never a blank page.
- **Meal row:** `--thumb` round thumbnail (or a chip with a cookie icon for manual meals), "Slot · time" in muted, the name (one line, ends with an ellipsis), P/C/F with their dots, kcal right-aligned in Figtree.
- **Count pill** (Today header): a white pill with the cookie icon and "3 meals today" (hidden when there are none). Streaks are a v1 non-goal, so there is no streak anywhere.
- **Filter chips** (History): "This week", "Last week", "This month"; chosen = candy with its lip. This is the only place a second candy-lipped element sits next to the nav, and the nav's Scan button sits on a different layer.
- The maths and wording live in `src/nutrients.ts` (`progress`, `leftOrOver`, `formatAmount`, `parseAmount`) and the user's local day in `src/day.ts` (`formatDay`), each tested on its own.

## 4. Planned screens

Built with their tickets, in this style:

- **Floating nav:** a white pill, `--nav-height` tall, floating 16px above the bottom edge, hairline ring (no shadow). Five places: Today, History, **Scan** in the centre, Manual, Settings. Line icon over a label (11px, bold). The current place: ink label and a lilac icon. Scan is a `--nav-scan` round candy button with its lip, rising 28px above the pill, camera icon and the word "Scan". Hidden on Scan, Check meal, Add meal and Edit screens, so the Save button stays the only candy button there.
- **Today:** the lilac cap, the date (eyebrow) with the title "Today" and the count pill; the week strip; the ring card (ring, "N kcal left"); macro cards with nutrient chips; then "Meals" as four slot sections. The ring draws itself in once on load (900ms, `--ease`); that is the page's one entrance. Content ends 120px above the bottom so the nav never covers it.
- **History:** title "History", filter chips, one white card with the average ("1120 kcal a day", "average this week, 82% of target"), then one row per day: a 48px mini ring with the date, the weekday, "N meals", kcal and "of N kcal" at the right. A day opens its slot sections.
- **Wide screens (960px and up):** the nav becomes a left **rail** (`--rail` wide, white, `--radius-xl`, Scan on top, the four places below it). The body is centred up to `--column-wide`. Today becomes two columns: ring and macro cards on the left (420px), meals on the right. The cap stays and the week strip stays 520px wide. Forms (Onboarding, Settings, Add meal, Edit) keep a single column of `--column` width, centred. From 600px to 960px the phone layout stays, centred at `--column`.
- **Scan (04):** a dark plum screen (`--color-ink` as the background), the camera view inside four rounded candy viewfinder corners, "Fit the whole plate inside the corners", a big round candy shutter and a gallery button. While the AI reads: "Reading your plate" and a soft progress, never a spinner alone.
- **Check meal (04, 05):** the photo is the moment (column width, `--radius-xl`); then the total kcal big with P/C/F dots beside it and a line "Today after this: 1510 of 1410 kcal, 100 kcal over"; the items as rows (name, portion in muted, kcal right); uncertain items get a small "estimate" chip, never an alert colour; at most two questions as round chips (chosen = candy with its lip); the meal-slot chips; then the candy Save.
- **Settings (07):** plain fields like onboarding; targets as the same cards as onboarding step 2 (move `Target` out of `Onboarding.tsx` when Settings needs it); log out as a quiet action at the bottom.

Not in v1, so not designed for: recipes, community, meal plans, water, heart rate, workouts (parked for v2), premium or upsell screens.

## 5. Do and don't

Do:
- Let colour mean something: lilac is kcal, pink protein, butter carbs, mint fat, everywhere.
- Say what is left or over in plain words: "100 g protein left", "150 kcal over". Use `leftOrOver`.
- Use sentence case and plain words. Titles name the place ("Today", "Your targets"), not a greeting.
- Show numbers one way: kcal whole, no thousands separator (`1410`); grams with one decimal only when needed, with a point (`142.5`, `113`). Use `formatAmount`.
- Draw food simply and in code (flat SVG plates, a few shapes), in the candy palette. Icons come from lucide only.
- Make every screen answer "what do I do next?": an empty slot is a row you can tap, not a blank card.
- Edges come from the hairline ring or the white-on-lilac contrast. The candy lip is the only shadow.
- Edit and Delete sit apart (at least `--space-2` between them), each at least `--tap`, and Delete is a quiet action that asks first.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 412px (no sideways scroll) and 1280px (the column stays centred).

Don't:
- No red, warning icons or "you failed" for over target. Over is the same lilac, lighter, with the word "over".
- No neon, glows, glass, gradients between hues, or gradient text. Pastels are flat. No soft drop shadows under cards or the nav.
- No stock avatars, stock food photos or emoji in the interface. No second icon set, and no icon-only buttons without an accessible name. Food is drawn, or it is the user's own meal thumbnail.
- No second candy button on a screen, and nothing else with a lip.
- No uppercase labels with wide tracking, no italic for emphasis, and no third font. Fraunces is for titles and big figures only.
- No "!" anywhere, and no trailing period on titles, labels, buttons or one-line ledes.
- No new colour, size or radius without adding a token here and in `index.css` first.
- No looping animation, bounce, `transition: all`, or hover that moves things. The squash on press is the only movement besides the entrance.
