# Snapgizi design

How every screen looks. The tokens live as CSS custom properties in `web/src/index.css`; this file says what they mean and how to use them. Every UI change follows it, and the Reviewer checks against it.

The direction is the maintainer's, built from a set of reference shots of food and fitness apps (kept outside the repo). Layout, sizes and spacing follow them closely; assets, illustrations, photos and branding are never taken. The working method (the 4px grid, the copy rules, tabular numbers) comes from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## 1. Direction: "Night and lime"

- **Product:** a photo-first calorie and protein tracker for one person's own meals, mostly Indonesian food, logged in a few taps.
- **Character:** dark, bright where it counts, kind. It never scolds.
- **Moments:** the day's ring, and the food itself: the user's own photo gives each meal card its colour.
- **Signature:** lime on near-black, and the four viewfinder corners (Scan, the login photo).

The page stays dark and quiet; colour belongs to the ring, the three nutrients, the primary button and the food photos. There is one theme.

## 2. Tokens

### Colour

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#1b191a` | page |
| `--color-surface` | `#242122` | cards, tiles, inputs, round buttons |
| `--color-deep` | `#121112` | the nav and the Scan screen |
| `--color-selected` | `#403c3e` | the chosen part of a segmented control, tooltips |
| `--color-track` | `#383637` | the empty part of rings and meters |
| `--color-ink` | `#f6f4f5` | primary text |
| `--color-ink-2` | `#bdb8ba` | secondary text |
| `--color-muted` | `#979294` | meta, captions, nav labels |
| `--color-hairline` | `#2d2a2b` | dividers |
| `--color-dash` | `#4a4647` | dashed rows, chip edges, chart lines |
| `--color-field` | `#7b7678` | input borders (3:1 or more) |
| `--color-primary` / `--color-on-primary` | `#cefb0f` / `#161415` | the accent: primary buttons, today, chosen chips, bars, the current place |
| `--color-focus` | `#cefb0f` | focus ring |
| `--color-error` / `--color-error-bg` | `#ff9bb4` / `#3a2229` | form errors only. Never for over target |
| `--color-carbs` | `#23f266` | carbs; also a logged day |
| `--color-protein` | `#cefb0f` | protein |
| `--color-fat` | `#e67bff` | fat |

Carbs green and protein lime are close for some eyes, so a nutrient is never shown by colour alone: its name stands beside it, always in the order carbs, protein, fat. Text on lime is always `--color-on-primary`.

### Space (4px grid)

`--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Page edges 20, card padding 12 to 16, gaps between cards 8 on phones and 16 on wide screens.

### Type

One family: **Work Sans** (`@fontsource-variable/work-sans`, bundled, never loaded from Google). Anything that lines up in a column uses `tabular-nums`.

| Token | Size | Use |
|---|---|---|
| `--text-2xs` | 11 | chart scale |
| `--text-xs` | 12 | meta, weekdays, nav labels |
| `--text-sm` | 13 | a card's first line, field labels |
| `--text-control` | 14 | chips, dashed rows |
| `--text-md` | 15 | body, meal names |
| `--text-input` | 16 | inputs (16 stops phones zooming in) |
| `--text-lg` | 17 | section titles, tile figures |
| `--text-title` | 19 | a centred page title (Today, a past day, Scan) |
| `--text-xl` | 24 | the title of a nav place (History, Settings), login headline |
| `--text-hero` | 31 | the kcal figure in the ring and on Check meal |

Weights: 400 for text and the hero figure, 500 for titles, names and buttons, 600 only for page titles at 24 and today's number. Nothing heavier.

### Shape and size

| Token | Value | Use |
|---|---|---|
| `--radius-md` | 14 | inputs, meal photos |
| `--radius-tile` | 16 | stat and origin tiles |
| `--radius-lg` | 20 | cards, panels, day rows |
| `--radius-xl` | 28 | the Check meal sheet's top corners |
| `--radius-corner` / `--corner` | 44 / 76 | the viewfinder corners: their curve and the length of their arms |
| `--radius-round` | 999 | buttons, chips, dashed rows, round buttons |
| `--tap` / `--tap-primary` | 44 / 52 | smallest tappable thing / primary button |
| `--column` | 440 | the app column on phones |
| `--nav-height` / `--nav-scan` / `--nav-dip` | 76 / 64 / 132 | the phone nav: the bar, the round Scan button, the width of its dip |
| `--tap-scan` / `--shutter` | 56 / 80 | the round buttons and Analyze on Scan / the shutter |
| `--sheet-width` | 480 | the Check meal result on wide screens |
| `--ring` | 192 | the day's ring |
| `--day-circle` / `--day-arc` | 35 / 42 | a day's filled circle / the arc round it |
| `--card-height` / `--card-photo` | 118 / 102 | a meal card at least, and its photo; 172 / 156 on wide screens |
| `--chart-height` | 124 | the chart's plot; 220 on wide screens |
| `--rail` | 200 | the side bar |
| `--column-side` | 400 | the left column on wide screens |

### Motion

One curve, `--ease`. Things move when you touch them, or once when a screen opens.

- **Press** (`--dur-fast` 120ms): a small scale down, 0.94 to 0.98.
- **Sheet** (about 500ms): the Check meal result slides up after a scan.
- **Page** (`--dur-enter` 360ms): a short fade and rise, once per screen.
- **Scan line** (`--dur-scan` 2400ms one way): while the AI reads, a lime line moves over the photo with the part below it blurred. It is the only motion that repeats, because it shows real waiting.

Reduced motion turns all of it off and shows the final state.

## 3. Building blocks

- **Centred head:** a 44 round button, the title, and an optional second round button. A plain arrow means back; a chevron on Today means yesterday.
- **Place head:** the title at 24 on the left (History, Settings).
- **Primary button:** `className="button-primary"`, one per screen, full width on phones, lime pill, `--tap-primary` tall.
- **Quiet action:** `className="button-text"`, no underline.
- **Dashed row:** a pill with a dashed edge, name on the left, icon on the right: Log weight, an empty slot, Add workout, Estimate with AI.
- **Chip:** a pill with a `--color-dash` edge; chosen = lime.
- **Segmented control:** a `--color-surface` pill; the chosen part `--color-selected`. For History's period only.
- **Tile:** `--color-surface`, a figure over its label. Three in a row.
- **Day circle:** the date in a filled circle: green when something is logged, lime for today, no fill when empty. The arc round it is that day's kcal against the target.
- **Ring:** 192 wide, stroke 11, three equal thirds clockwise from the top (carbs, protein, fat), each filled by its own share of its target. In the middle: "555 left" or "445 over", the kcal, "of 1500 kcal". The same three nutrients stand beside it as meters with their names and grams.
- **Meal card:** at least 118 tall on phones and 172 on wide screens. "Lunch 12:40 • 640 kcal", the name (two lines at most), the three nutrients in their colours; the photo fills the right side. The card's background is a blurred copy of that photo. No photo: a plain card. Tapping the text edits; tapping the photo opens it large.
- **Weight chart:** under the kcal chart, one 2px lime line with an 8px dot per logged day, on a scale of whole kg around the weights; its head says the last one. With more than ten dots only the last is drawn and the others show on hover.
- **Chips of meals eaten before:** under the Meal field of a new meal, name and kcal; a long name is cut, the kcal never.
- **Chart:** one bar per day in lime, a dashed line at the target. A day over the target simply rises past the line. Hover shows the day and its kcal; the rows below hold the same numbers.
- **Form field:** `<label className="field">Label <input /></label>`. Short numbers side by side in `.field-row`. Decimal numbers are `type="text" inputMode="decimal"` and read with `parseAmount`.
- **Error:** `<p role="alert" className="alert">`.
- **App icon:** the ring of Today in the three nutrient colours round a plate, on `--color-bg` (`web/public/favicon.svg`; the PNGs are drawn from it).
- **Icons:** lucide only, line style, 1.5 to 1.75 stroke, `currentColor`. An icon-only button always has an `aria-label`.
- The maths and wording live in `src/nutrients.ts` and the user's local day in `src/day.ts`, each tested on its own.

## 4. Screens

- **Nav, phones:** a `--color-deep` bar on the bottom edge: Today, History, Scan, Manual, Settings. Scan is a 64 round button with a 12 lime ring, sitting in a dip in the bar. The current place is lime. Hidden on Scan, Check meal, Add meal and Edit.
- **Nav, 960px and up:** a `--rail` wide `--color-deep` side bar, and **Scan a meal** as a lime pill at the top right. Scan and Check meal have no side bar.
- **Today:** centred head (yesterday, title and date, all days), the week as day circles, the ring and meters, Log weight, Meals with "Add by hand", a card per meal in the order of the day, a dashed row per empty slot, Workouts. Wide: head to Log weight and Workouts in the left column, meals as a grid of cards beside it.
- **History:** place head with the segmented control (on its own line under 380px), under Month the month's name between two round arrows, three tiles (kcal a day, percent of target, days logged), the chart, the weight line when weights were logged, then a row per day: day circle, weekday, "N meals", kcal "of 1500". Wide: the rows sit beside the chart.
- **A past day:** centred head, ring and meters, a card per meal with where the food was from, "Add by hand" and a dashed row per empty slot, as on Today (not on a day to come). Back returns to where the day was opened from.
- **Add and edit:** the form has the page to itself on phones, under "Add meal" or "Edit meal". Opened from Today, Add meal has a Day field beside Slot; on a past day the page already says which day it is. Edit meal always has it: changing it moves the meal, and that day opens. Both start with "Describe it (optional)" and a dashed "Estimate with AI": it fills the fields below, lists what it counted, and every field stays open to change. Delete is in the edit form and asks first.
- **Scan:** `--color-deep`, centred head, the viewfinder: four thin lime corners round a dashed plate, or round the photos (one fills it, two or three share it). Before a photo: a round gallery button and the large lime shutter. After: "Where is it from?" as three tiles that toggle on their own, the note, then gallery, **Analyze** and camera in one row, and "Skip, just analyze". The webcam flow on computers and the three-photo limit work as before.
- **Check meal:** the photo on top with a round close button; the result as a sheet over its lower part: kcal, item count and origins, three nutrient tiles, Items with "Edit items", questions, thumbnail, meal slot, day, "Today after this" (today only), and "Add to Dinner · 450 kcal" fixed at the bottom. Rendered with `createPortal` on `document.body`; only the list scrolls. Wide: the photo keeps the left side and the sheet becomes a 480 column on the right.
- **Settings and Onboarding:** each form in its own card; two cards side by side on wide screens.
- **Login and sign up:** a real meal photo with the four corners, the mark, "Snap your plate, see the calories", the fields and the button. The photo is the maintainer's own, or a CC0 / public domain photo with its source recorded next to it, with no EXIF or GPS data.

## 5. Do and don't

Do:
- Say what is left or over in plain words.
- Use sentence case and plain words.
- Show numbers one way: kcal whole, no thousands separator (`1410`); grams whole on cards and the ring, one decimal at most elsewhere. Use `formatAmount`.
- Delete asks first.
- Give every tappable thing at least `--tap` height, a real `<button>` or `<label>`, and the visible focus ring.
- Check every screen at 360 and 390px (nothing cut off or scrolling sideways) and at 1512px.

Don't:
- No red, warning icons or "you failed" for over target.
- No gradients or glow other than a meal card's own photo and the day circles.
- No drawn food, stock avatars or emoji. A picture of food is a real photo.
- No second primary button on a screen.
- No uppercase tracked labels, italic for emphasis, or second font.
- No "!" anywhere, and no trailing period on titles, labels, buttons or one-line ledes.
- No new colour, size or radius without adding a token here and in `index.css` first.
- No bounce, `transition: all`, or hover that moves things.
