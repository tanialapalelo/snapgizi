# Snapgizi design

How every screen looks. The tokens live as CSS custom properties in `web/src/index.css`; this file says what they mean and how to use them. Every UI change follows it, and the Reviewer checks against it.

The direction is the maintainer's, built from a set of reference shots of friendly food and fitness apps (kept outside the repo). Only qualities were taken from them, never assets, art or branding. The working method (the five-line direction, the 4px grid, the copy rules, tabular numbers) comes from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Soft candy, Lilac ring"

- **Product:** a photo-first calorie and protein tracker for one person's own meals, mostly Indonesian food, logged in a few taps.
- **Character:** soft, playful, kind. It never scolds.
- **World:** a sweet shop and a lunch plate: soft pastel tints, rounded shapes, one plain friendly sans. Calm, not clever.
- **Moments:** the day's kcal figure and ring, and the food itself: the user's own photo while scanning (Check meal), a thumbnail after.
- **Signature:** colour with a job. Each meal slot has its own soft flat tint (breakfast peach, lunch lavender, dinner mint, snack rose) and each nutrient its own colour. Everything else is neutral: warm off-white, white cards, plum ink. Primary buttons are flat plum pills with no lip and no shadow; the round Scan button in the nav is the same plum, and the only round one.

Friendly and colourful where colour carries meaning, quiet everywhere else. Keep the craft: AA contrast, the 4px grid, one font, tabular numbers where numbers line up. Pass 2 (December 2026) replaced the pink candy button with its lip, the lilac cap and the Fraunces serif, after the maintainer found them "too AI" and "stiff" on a real phone.

## 2. Tokens

### Colour

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#fbf7f2` | page (warm off-white). |
| `--color-surface` | `#ffffff` | cards, inputs, the ring's face |
| `--color-chip` | `#f6ecfd` | soft pills: "250 kcal left", step labels |
| `--color-track` | `#f0e6f8` | the empty part of rings and bars |
| `--color-ink` | `#33184a` | primary text (12:1 or more on every surface) |
| `--color-ink-2` | `#5a4470` | secondary text (5.6:1 or more) |
| `--color-muted` | `#6f5c82` | meta, "why" lines (4.7:1 or more) |
| `--color-hairline` | `#eee3f7` | dividers, the welcome plate's shadow |
| `--color-field` | `#9c84b6` | input borders (3.3:1 on white) |
| `--color-primary` / `--color-on-primary` | `#33184a` / `#ffffff` | primary buttons and the Scan button: flat plum, white text (12:1) |
| `--color-focus` | `#9b5de5` | focus ring |
| `--color-error` / `--color-error-bg` | `#9c2f55` / `#fde4ee` | form errors only. Never for over target |

The four nutrients each have a tone. They are fills (rings, bars, dots), never text. Each also has a pale tint for the macro card behind it.

| Token | Value | |
|---|---|---|
| `--color-kcal` | `#9b5de5` | lilac |
| `--color-protein` | `#ec6aa8` | pink |
| `--color-carbs` | `#f0ae3c` | butter |
| `--color-fat` | `#46b89a` | mint |
| `--color-protein-bg` / `--color-carbs-bg` / `--color-fat-bg` | `#fde6f1` / `#fff0d2` / `#dff4ec` | macro card backgrounds |

The four meal slots each have a flat tint for their section. Ink on any of them is 11:1 or more. Never a gradient.

| Token | Value | |
|---|---|---|
| `--color-slot-breakfast` | `#ffe7d6` | peach |
| `--color-slot-lunch` | `#e9e0fb` | lavender |
| `--color-slot-dinner` | `#d9f1e6` | mint |
| `--color-slot-snack` | `#fcdcea` | rose |

### Space (4px grid)

`--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Page edges 20, card padding 12 to 16, gaps between cards 8 to 12, between sections 32.

### Type

One family: **Figtree** (`@fontsource-variable/figtree`, variable, bundled from Fontsource, never loaded from Google). `--font-ui` and `--font-display` both name it, so display text stays a token of its own, but there is no second face. Big figures and titles are Figtree at weight 800 with a slightly tight tracking (`-0.02em`); the unit beside a figure ("kcal left", "g") is Figtree 700 in `--color-ink-2`, smaller. Calorie apps people use daily (Cal AI, MacroFactor, MyFitnessPal) all use one plain sans, and so does every reference the maintainer sent.

Anything that must line up in a column (kcal on the right of meal rows, history figures) uses `tabular-nums`, and so do figures that count up, so they do not jump.

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 12 | card labels, meta, "N g left" |
| `--text-sm` | 14 | secondary text, field labels |
| `--text-md` | 16 | body and inputs (16 stops phones zooming in) |
| `--text-lg` | 20 | card figures, section titles, editable targets |
| `--text-xl` | 28 | page titles |
| `--text-hero` | 52 | the number in the ring, once per screen |

Weights: `--weight-regular` 400 for text, `--weight-bold` 700 for labels, buttons and links, `--weight-heavy` 800 for titles and figures. Contrast comes from size and weight (400 text, 800 figures), not from a second typeface.

### Shape and size

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 10 | small pills inside cards |
| `--radius-md` | 18 | inputs, alerts |
| `--radius-lg` | 24 | cards |
| `--radius-xl` | 32 | photos, big illustrations |
| `--radius-round` | 999 | buttons, chips, rings, bars, the nav |
| `--ring-size` / `--ring-stroke` | 96 / 22 | the small kcal ring in the hero card (stroke is in its 248 drawing box) |
| `--bar-height` | 8 | macro bars |
| `--tap` / `--tap-primary` | 44 / 52 | smallest tappable thing / primary button and inputs |
| `--column` | 440 | the app column on phones |
| `--column-wide` | 1080 | the page body from 960px up, beside the rail |
| `--icon` / `--icon-sm` | 24 / 18 | nav and slot icons / icons inside a small round chip |
| `--chip-icon` | 32 | the round chip behind a nutrient or slot icon |
| `--nav-height` / `--nav-scan` | 64 / 62 | the floating nav pill / the round Scan button that rises above it |
| `--rail` | 96 | the nav as a left rail from 960px up |
| `--thumb` | 56 | the round meal thumbnail in a meal row |
| `--week-ring` / `--day-ring` | 36 / 48 | a day's mini ring in the week strip / in History |

### Motion

One curve, `--ease`. Things move when you touch them, or once when a screen opens, and never on their own afterwards.

- **Press** (`--dur-fast` 120ms): buttons, rows, chips and the week days shrink a little (scale 0.94 for small round controls, 0.97 for pills, 0.98 for rows). Nothing sinks, nothing has a lip.
- **Fill** (`--dur-ring` 900ms, once on opening Today): the kcal ring and the three macro bars fill, and the big kcal figure counts up to the real number. Counting figures use `tabular-nums`.
- **Sheet** (about 500ms): the Check meal result slides up from the bottom after a scan, so the answer feels like it arrives.
- **Page** (`--dur-enter` 360ms): a short fade and rise, once per screen.

Reduced motion turns all of it off and shows the final state. No looping, pulsing, staggered entrances on every card, bounce or confetti.

## 3. Building blocks

- **Page:** `<main className="shell">`, then `<header className="page-head">` with an optional `.eyebrow` (the date) or `.step` ("Step 1 of 2"), one `<h1>`, and an optional `.lede`.
- **Welcome:** `.shell.shell-tall` with `.welcome`: the drawn plate (`<PlateArt />` in `.welcome-plate`), "Snapgizi" as the `<h1>` and a lede. Only on screens without a session.
- **Form field:** `<label className="field">Label <input /></label>`. Short numbers side by side in `.field-row`. Decimal numbers are `type="text" inputMode="decimal"` and read with `parseAmount`, which takes "62,5" or "62.5" (phones set to Indonesian type a comma).
- **Primary button:** `className="button-primary"`, one per screen, full width, flat `--color-primary` with white text, `--tap-primary` tall. Press shrinks it to 0.97.
- **Quiet action:** `className="button-text"`, underlined ink text, centred in `.center` under a form. Back, switch mode, log out.
- **Error:** `<p role="alert" className="alert">`.
- **Kcal ring:** `<KcalRing eaten={…} target={…} />`: the hero number, "of N kcal", and a pill with "N kcal left" or "N kcal over". Past the target the ring stays full and a thin, lighter outer arc shows the overflow (up to a quarter of the target).
- **Macro card:** `<MacroCard macro="protein" label="Protein" eaten={…} target={…} />` in `.macros` (three across): a dot in the nutrient's tone, "63 / 113 g", "50 g left" or "7.9 g over", and a bar. Over target the bar is simply full.
- **Card:** `.card`, white, `--radius-lg`. Onboarding targets are cards with a dot in the nutrient's tone.
- **Empty state:** `.empty`, a card with the drawn plate and one plain line ("Nothing logged yet").
- **Icons:** one set, **lucide** (`lucide-react`, imported one by one), line style, 2px stroke, `currentColor`, `aria-hidden` when a label sits beside them. Sizes `--icon` and `--icon-sm`. Meaning is fixed: Home = Today, History = History, Camera (scan frame) = Scan, Pencil = Manual, Settings = Settings; Flame = kcal, Beef = protein, Wheat = carbs, Droplet = fat; Sunrise = breakfast, Sun = lunch, Moon = dinner, Cookie = snack. Icons never stand alone as the only label for an action.
- **Nutrient chip:** a `--chip-icon` circle filled with the nutrient's tone and an ink icon (white on the pink is only 2.9:1). Sits at the top of a macro card, which is tinted with the nutrient's `-bg` token.
- **Floating nav** (`<nav aria-label="Main">`): see section 4. Built once, shown on Today, History and Settings only.
- **Week strip:** seven day buttons Mon to Sun, each a `--week-ring` mini ring with the date inside. Today sits on a plum pill with a white date; the other days are white pills. A tap opens that day.
- **Slot section:** one per meal slot, in order, a `--radius-lg` panel filled with the slot's flat tint. Header: a white round icon chip, slot name (bold), the slot's kcal, and a `--tap` plum round plus button that adds a meal to that slot. With meals it holds meal rows (white, translucent, `--radius-md`); **without meals it is one dashed row** (2px, ink at 20%) with one plain line. An empty day therefore shows four inviting rows, never a blank page.
- **Meal row:** `--thumb` round thumbnail (or a chip with a cookie icon for manual meals), "Slot · time" in muted, the name (one line, ends with an ellipsis), P/C/F with their dots, kcal right-aligned in Figtree.
- **Count pill** (Today header): a white pill with the cookie icon and "3 meals today" (hidden when there are none). Streaks are a v1 non-goal, so there is no streak anywhere.
- **Filter chips** (History): "This week", "Last week", "This month"; chosen = plum with white text, the others white with a hairline ring.
- The maths and wording live in `src/nutrients.ts` (`progress`, `leftOrOver`, `formatAmount`, `parseAmount`) and the user's local day in `src/day.ts` (`formatDay`), each tested on its own.

## 4. Planned screens

Built with their tickets, in this style:

- **Floating nav:** a white pill, `--nav-height` tall, floating 16px above the bottom edge, hairline ring (no shadow). Five places: Today, History, **Scan** in the centre, Manual, Settings. Line icon over a label (11px, bold). The current place: ink label and a lilac icon. Scan is a `--nav-scan` round flat plum button with a white camera icon, rising `--nav-rise` above the pill, and it must sit exactly in the middle of the pill (the grid has five columns: 1fr 1fr `--nav-scan` 1fr 1fr). Hidden on Scan, Check meal, Add meal and Edit screens, so Save stays the only primary button there.
- **Today:** the date (small, muted) and a plain greeting title with the avatar initial; the week strip; one lavender hero card with the big "1240 kcal left" figure and a small ring beside it; three tinted macro cards (nutrient chip, "38 / 90 g", a bar); then four tinted slot sections. The ring and bars fill and the figure counts up once on load. Content ends 120px above the bottom so the nav never covers it.
- **History:** title "History", filter chips, one white card with the average ("1120 kcal a day", "average this week, 82% of target"), then one row per day: a 48px mini ring with the date, the weekday, "N meals", kcal and "of N kcal" at the right. A day opens its slot sections.
- **Wide screens (960px and up):** the nav becomes a left **rail** (`--rail` wide, white, `--radius-xl`, Scan on top, the four places below it). The body is centred up to `--column-wide`. Today becomes two columns: ring and macro cards on the left (420px), meals on the right. The week strip stays 520px wide. Beside the rail every page (Today, History, Settings) starts at the same left edge, next to the rail, and the week strip lines up with it; History's day rows are at most 720px wide. The rail stays while adding or editing a meal or workout (it does not cover Save there); choosing another place closes the form and goes there. Below 960px the nav is still hidden on forms. Forms (Onboarding, Settings, Add meal, Edit) keep a single column of `--column` width. Scan and Check meal have no rail. From 600px to 960px the phone layout stays, centred at `--column`.
- **Scan (04):** a dark plum screen (`--color-ink` as the background), the camera view inside four rounded viewfinder corners, "Fit the whole plate inside the corners", a big round shutter (a white disc with an ink camera icon and a lilac-grey ring, so it shows on the dark screen) and **Take photo** and **Choose from gallery** as two separate actions (a phone must be able to pick from its gallery, not only open the camera). On a computer, **Take photo** swaps the viewfinder's hint for a live webcam view with a **Capture** shutter and a Cancel; if the camera is missing or refused, a plain message appears and the gallery still works. Under "Anything to tell me?" the origin chips sit on the plum (they toggle independently, so a mixed plate can have several chosen): unchosen chips are outlined in `--color-field` with white text, the chosen chip is solid white with plum text, and **Analyze** is a solid white pill with plum text (plum on plum would vanish). Check meal and a meal's details show one small read-only chip per origin; several wrap as whole chips and never overflow a 390 px screen. Every chosen origin chip, on any screen, also shows a decorative check mark, so the choice never depends on colour alone; on the light screens (Add meal, Edit meal) the chosen chip stays plum. While the AI reads: "Reading your plate" and a soft progress, never a spinner alone.
- **Check meal (04, 05):** the user's photo fills the top of the screen while it is still in memory (never stored; after saving only the thumbnail remains). The result is a **sheet** that slides up over the lower part: "3 items · 450 kcal", the items as white rows with a round check (name, portion in muted, kcal right; an unticked item is not counted), uncertain items get a small "estimate" chip, never an alert colour; at most two questions as round chips (chosen = plum); the meal-slot chips; then **Edit items** (ghost pill) and the plum **Add to Dinner · 450 kcal**. The sheet is rendered with `createPortal` on `document.body` (`.shell` has a transform), is at most `--sheet-max-height` tall with its item list scrolling inside, and the page behind it never scrolls; the photo is `--photo-height` tall, a close button returns to Scan, and **Edit items** opens a name and kcal field under each row. A line "Today after this: 1510 of 1410 kcal, 100 kcal over" stays neutral.
- **Before the AI looks (planned, waits for the spec change in `docs/spec-v1.md`):** after the photo, an optional sheet "Anything to tell me?" with chips **Home-cooked / Restaurant / Packaged** and one free line ("half the rice"), then **Analyze**, with "Skip, just analyze" always one tap away. The answers go to the AI as context. Not built until the spec says so.
- **Thumbnail choice (planned):** on Check meal the user can move and zoom the square that becomes the thumbnail. A later ticket may let Edit replace a saved meal's thumbnail from the gallery (a new thumbnail only, no AI call).
- **Settings (07):** plain fields like onboarding; targets as the same cards as onboarding step 2 (move `Target` out of `Onboarding.tsx` when Settings needs it); log out as a quiet action at the bottom.

Not in v1, so not designed for: recipes, community, meal plans, water, heart rate, workouts (parked for v2), premium or upsell screens.

## 5. Do and don't

Do:
- Let colour mean something: lilac is kcal, pink protein, butter carbs, mint fat, everywhere, and each meal slot keeps its own tint.
- Say what is left or over in plain words: "100 g protein left", "150 kcal over". Use `leftOrOver`.
- Use sentence case and plain words. Titles name the place ("Today", "Your targets"), not a greeting.
- Show numbers one way: kcal whole, no thousands separator (`1410`); grams with one decimal only when needed, with a point (`142.5`, `113`). Use `formatAmount`.
- Draw food simply and in code (flat SVG plates, a few shapes), in the pastel palette. Icons come from lucide only.
- Make every screen answer "what do I do next?": an empty slot is a row you can tap, not a blank card.
- Edges come from the hairline ring or the tint against the page. There are no shadows, except the one that lifts the Check meal sheet off the photo.
- Edit and Delete sit apart (at least `--space-2` between them), each at least `--tap`, and Delete is a quiet action that asks first.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 412px (no sideways scroll) and 1280px (the column stays centred).

Don't:
- No red, warning icons or "you failed" for over target. Over is the same lilac, lighter, with the word "over".
- No neon, glows, glass, gradients between hues, or gradient text. Pastels are flat. No soft drop shadows under cards or the nav, and no lilac cap.
- No stock avatars, stock food photos or emoji in the interface. No second icon set, and no icon-only buttons without an accessible name. Food is drawn, or it is the user's own meal thumbnail.
- No second primary button on a screen. No button lip, no coloured under-shadow, no gradient fill.
- No uppercase labels with wide tracking, no italic for emphasis, and no second font: it is Figtree everywhere.
- No "!" anywhere, and no trailing period on titles, labels, buttons or one-line ledes.
- No new colour, size or radius without adding a token here and in `index.css` first.
- No looping animation, bounce, `transition: all`, or hover that moves things. Movement is only the press, the one fill on opening Today, the sheet and the page entrance (see Motion).
