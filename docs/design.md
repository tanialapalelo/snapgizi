# Snapgizi design

How every screen looks. The tokens live as CSS custom properties in `web/src/index.css`; this file says what they mean and how to use them. Every UI change follows it, and the Reviewer checks against it.

The direction is the maintainer's, built from a set of reference shots of friendly food and fitness apps (kept outside the repo). Only qualities were taken from them, never assets, art or branding. The working method (the five-line direction, the 4px grid, the copy rules, tabular numbers) comes from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Calm and exact"

- **Product:** a photo-first calorie and protein tracker for one person's own meals, mostly Indonesian food, logged in a few taps.
- **Character:** calm, exact, kind. It never scolds.
- **World:** a well kept food diary: warm white paper, hairline rules, figures that line up.
- **Moments:** the day's "kcal left" figure, and the food itself: the user's own photo while scanning, a thumbnail after.
- **Signature:** one plum accent on white, and the four viewfinder corners (the mark, Scan, the login photo).

Colour is rare. Nutrient colours appear only on bars and dots; no card or meal slot has a tinted background. Keep the craft: AA contrast, the 4px grid, one font, tabular numbers where numbers line up. Pass 3 (December 2026) replaced "Soft candy", which the maintainer found AI-made and like a school project.

While the pass 3 tickets are in progress, a screen keeps the old look until its ticket lands.

## 2. Tokens

### Colour

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#faf9f7` | page (warm off-white) |
| `--color-surface` | `#ffffff` | panels, rows, inputs, nav |
| `--color-track` | `#ece9ef` | the empty part of bars |
| `--color-selected` | `#f1edf5` | the current place in the side bar, the text thumbnail |
| `--color-ink` | `#1f1a24` | primary text |
| `--color-ink-2` | `#575160` | secondary text |
| `--color-muted` | `#726c79` | meta, captions (not on `--color-selected`) |
| `--color-hairline` | `#e8e5eb` | panel and row edges, dividers |
| `--color-field` | `#8f8899` | input borders (3:1 or more on white) |
| `--color-primary` / `--color-on-primary` | `#43245f` / `#ffffff` | the accent: primary buttons, links, the current place, progress |
| `--color-focus` | `#43245f` | focus ring (white on Scan) |
| `--color-scan-bg` | `#151317` | the Scan screen |
| `--color-scan-line` | `#77717f` | chip and button edges on Scan |
| `--color-scan-muted` | `#aaa4b2` | hints on Scan |
| `--color-error` / `--color-error-bg` | `#9c2f55` / `#fde4ee` | form errors only. Never for over target |

Nutrient tones are fills (bars, dots), never text. The kcal bar is `--color-primary`.

| Token | Value |
|---|---|
| `--color-protein` | `#c2477f` |
| `--color-carbs` | `#b97d0e` |
| `--color-fat` | `#2b8670` |

### Space (4px grid)

`--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Page edges 20, card padding 12 to 16, gaps between cards 8 to 12, between sections 32.

### Type

One family: **Figtree** (`@fontsource-variable/figtree`, bundled, never loaded from Google). Anything that lines up in a column or counts up uses `tabular-nums`.

| Token | Size | Use |
|---|---|---|
| `--text-2xs` | 11 | nav labels |
| `--text-xs` | 12 | tags on photos |
| `--text-sm` | 13 | meta, field labels |
| `--text-md` | 15 | body |
| `--text-input` | 16 | inputs (16 stops phones zooming in) |
| `--text-lg` | 20 | section titles |
| `--text-xl` | 24 | page titles and headlines |
| `--text-hero` | 44 | the "kcal left" figure, once per screen |

Weights: `--weight-regular` 400 for text, `--weight-medium` 500 for names and labels, `--weight-bold` 600 for titles, figures and buttons. Nothing heavier.

### Shape and size

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8 | tags |
| `--radius-md` | 10 | buttons, chips, inputs, thumbnails |
| `--radius-lg` | 12 | panels, rows, photos |
| `--radius-xl` | 16 | the Check meal sheet's top corners |
| `--radius-round` | 999 | bars, dots and the shutter only |
| `--bar-height` / `--bar-height-hero` | 4 / 8 | macro bars / the kcal bar |
| `--tap` / `--tap-primary` | 44 / 48 | smallest tappable thing / primary button |
| `--column` | 440 | the app column on phones |
| `--column-wide` | 1080 | the side bar plus the widest body, from 960px up |
| `--rail` | 200 | the side bar |
| `--column-side` | 400 | Today's left column on wide screens |
| `--icon` / `--icon-sm` | 20 / 16 | nav icons / inline icons |
| `--thumb` | 48 | the meal thumbnail, a rounded square |

### Motion

One curve, `--ease`. Things move when you touch them, or once when a screen opens, and never on their own afterwards.

- **Press** (`--dur-fast` 120ms): buttons, rows, chips and the week days shrink a little (scale 0.94 for small round controls, 0.97 for wide buttons, 0.98 for rows). Nothing sinks, nothing has a lip.
- **Fill** (`--dur-fill` 900ms, once on opening Today): the kcal bar and the three macro bars fill, and the big kcal figure counts up to the real number. Counting figures use `tabular-nums`.
- **Sheet** (about 500ms): the Check meal result slides up from the bottom after a scan, so the answer feels like it arrives.
- **Page** (`--dur-enter` 360ms): a short fade and rise, once per screen.

Reduced motion turns all of it off and shows the final state. No looping, pulsing, staggered entrances on every card, bounce or confetti.

## 3. Building blocks

- **Page:** `<main className="shell">`, then `<header className="page-head">` with one `<h1>` and an optional date, step or lede.
- **Mark:** the viewfinder icon and "Snapgizi", in the accent.
- **Form field:** `<label className="field">Label <input /></label>`, `--radius-md`, `--color-field` border. Short numbers side by side in `.field-row`. Decimal numbers are `type="text" inputMode="decimal"` and read with `parseAmount`, which takes "62,5" or "62.5".
- **Primary button:** `className="button-primary"`, one per screen, full width on phones, flat accent, `--radius-md`, `--tap-primary` tall.
- **Quiet action:** `className="button-text"`, accent text at 600, no underline.
- **Error:** `<p role="alert" className="alert">`.
- **Panel:** white, `--radius-lg`, hairline edge, no shadow.
- **Day summary:** one panel. "380 kcal left" (the hero figure), "1120 eaten of 1500", a `--bar-height-hero` bar; then three macro columns (dot, name, "54 / 95 g", bar, "41 g left"); then a hairline and the "Weight today" row with **Log weight**. Past the target the bar stays full and the words say "over". No ring.
- **Week strip:** seven day buttons Mon to Sun (letter over date). A day with something logged has a small accent dot. Today is filled with the accent.
- **Slot:** a plain heading (name, the slot's kcal) over its meal rows, no tint and no slot icon. A filled slot keeps a `--tap` plus button, named "Add to Lunch" and so on. An empty slot is one line: its name and "+ Add".
- **Meal row:** a panel row: `--thumb` thumbnail (or the name's first letter for a manual meal), name (one line, ellipsis), "P 14 · C 52 · F 17" in muted, kcal on the right. Origin chips stay where they are shown today.
- **Workouts:** a slot of its own under the meals: "about 190 kcal burned", one row per workout, **+ Add workout**.
- **Empty state:** one plain line, no drawing.
- **Icons:** lucide only, line style, `currentColor`. Meaning is fixed: Home = Today, History = History, scan frame = Scan, Pencil = Manual, Settings = Settings. Icons never stand alone as the only label for an action.
- The maths and wording live in `src/nutrients.ts` and the user's local day in `src/day.ts`, each tested on its own.

## 4. Screens

- **Nav, phones:** a white bar fixed to the bottom edge with a hairline on top. Five places: Today, History, **Scan** in the middle, Manual, Settings; icon over label. The current place is accent. Scan is an accent block with white icon and label, `--radius-lg`, inside the bar (it does not rise above it). Hidden on Scan, Check meal, Add meal and Edit screens.
- **Nav, 960px and up:** a `--rail` wide white side bar with the mark, then the places as icon beside label; the current one on `--color-selected`. Scan is not in the side bar: it is a **Scan a meal** button at the top right of the page. The side bar stays while adding or editing a meal or workout. Scan and Check meal have no side bar. From 600px to 960px the phone layout stays, centred at `--column`.
- **Body, 960px and up:** the side bar sits on the left edge of the window; the body is centred in the space beside it, at most `--column-wide` less `--rail` wide. Today is two columns: week strip and day summary at `--column-side`, the diary beside them. History's day rows are at most 720px wide. Forms keep one column of `--column`.
- **Today:** mark and date, week strip, day summary, the four slots, workouts.
- **History:** title, filter chips (chosen = accent), one panel with the average, one row per day: weekday and date, "N meals", kcal "of N kcal" and a thin accent bar. No mini rings.
- **Login and sign up:** a real meal photo with four white viewfinder corners, the mark, the headline "Snap your plate, see the calories", the line "Calories and protein for Indonesian food, from one photo", the fields and the button. The photo is the maintainer's own, or a CC0 / public domain photo of a meal with its source page recorded next to it, stored in the repo with no EXIF or GPS data.
- **Scan:** `--color-scan-bg`. **Today** back link; the viewfinder with four white corners (the photo once taken); **Take photo** and **Choose from gallery** as two separate actions; "Where is it from?" with "pick any" and the three origin chips, which toggle on their own (chosen = solid white, ink text, check mark); the note box; **Analyze** (solid white, ink text) and "Skip, just analyze". The webcam flow on computers and the three-photo limit work as before. While the AI reads: "Reading your plate" and a soft progress.
- **Check meal:** the photo at `--photo-height`, a close button back to Scan, and the result as a sheet over its lower part, rendered with `createPortal` on `document.body`, at most `--sheet-max-height` tall with the item list scrolling inside and the page behind never scrolling. Items as rows with a check (an unticked item is not counted), a small "estimate" tag on uncertain ones, at most two questions as chips, slot chips, **Edit items**, the primary "Add to Dinner · 450 kcal", and a neutral "Today after this" line.
- **Forms** (Onboarding, Add meal, Edit, workouts, Settings): the fields, buttons and panels above; targets are panels with a nutrient dot.

## 5. Do and don't

Do:
- Let colour mean something: the accent is kcal and what you can tap; pink protein, amber carbs, green fat.
- Say what is left or over in plain words. Use `leftOrOver`.
- Use sentence case and plain words.
- Show numbers one way: kcal whole, no thousands separator (`1410`); grams with one decimal only when needed. Use `formatAmount`.
- Separate with space and hairlines. The only shadow is the one that lifts the Check meal sheet.
- Edit and Delete sit apart (at least `--space-2`), each at least `--tap`; Delete asks first.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 390px (no sideways scroll) and 1440px (side bar on the left edge, content centred beside it).

Don't:
- No red, warning icons or "you failed" for over target.
- No tinted card or slot backgrounds, pills as a default shape, rings, gradients, glows, glass or drop shadows.
- No drawn food, stock avatars or emoji. A picture of food is a real photo.
- No second primary button on a screen.
- No uppercase tracked labels, italic for emphasis, or second font.
- No "!" anywhere, and no trailing period on titles, labels, buttons or one-line ledes.
- No new colour, size or radius without adding a token here and in `index.css` first.
- No looping animation, bounce, `transition: all`, or hover that moves things.
