# Snapgizi v1: Spec

> Approved 2026-12-19. This file is the spec: change it here, in a pull request.

## 1. Intent

**The problem.** People trying to lose fat and build muscle often misjudge what they eat, so their days don't add up to progress. Typing every food into an app is too slow to keep doing.

**The product.** A phone app (an installable PWA on Android): snap a meal (1–3 photos, for example a packaged food's front and its nutrition label), the AI estimates calories and macros, asks at most 2 quick tap questions about things a photo hides (oil, santan, portion, number of pieces), and you save it. You can also record workouts and see a rough estimate of the energy burned (section 5, Workouts). Before the AI looks, you can optionally say what the meal is (home-cooked, restaurant, packaged) and add one line about what the photo cannot show ("only half the rice"); skipping it is one tap. The home screen shows today's calories and protein against your targets.

**How it's built.** By a small **software factory**: Developer, QA and Reviewer agents on GitHub Actions write, test and review the code; a human maintainer starts every ticket and makes every merge and deploy.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**
- Logging a meal takes **under 30 seconds** from tap to saved.
- Estimates are **consistent** and honest about uncertainty (uncertain fields are flagged).
- Daily totals of calories and protein against targets the user can edit.
- One-tap daily weight entry (used for workout estimates; used further in v2).
- A record of workouts with a rough estimate of kcal burned.
- Invite-only accounts; strangers can't sign up or spend the API budget.
- Self-hosted at `snapgizi.madebytl.com`.
- The factory builds the tickets; every merge is a human's.

**Non-goals (v1)**: dashboards and charts (except the day's ring on Today and a bar chart of kcal a day and a line of logged weights on History, see 7g), calibrating targets from the weight trend, data export, storing full meal photos (only a small thumbnail is kept, see section 5), streaks or social features, open sign-up, email sending, iOS-specific work (the PWA may work on iPhone, but nobody tests it), automatic deploys.

**Anti-goals: failure even if it technically works**
- Logging feels like a chore (more than 2 questions, or typing needed in the normal case). The optional context step must never be required: Analyze works with it empty, and "Skip" is always one tap.
- It shames the user (red warnings, "you failed" wording). Over-target days are shown neutrally.
- Meal photos or health data leave the server, except the single AI call per meal, one AI call per new workout and one YouTube title lookup per link. (The kept thumbnail is served only to its owner.)
- A surprise API bill.
- The factory merges or deploys without a human.

## 3. Constraints

- **Hosting:** a shared VPS behind an existing nginx (the only public entry) with Cloudflare in front. The app container listens on loopback only. Other sites on the server must not be disturbed: compare a baseline check before and after every nginx change.
- **Account work is the maintainer's:** DNS, Cloudflare, server commands, secrets, API keys. Agents prepare runbooks and copy-paste steps; they never hold secrets or server access.
- **Secrets never in the repo.** The repo is public.
- **Lean:** v1 should be about 1–2 days of factory work, at most about 8 tickets.
- Timezone: days are counted in the user's timezone (default `Asia/Jakarta`).
- UI language: English. Food names can be Indonesian (nasi padang, tempe orek, etc.), and the AI must handle Indonesian dishes well.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Next.js app + Postgres | fastest to start | not picked: a Go backend was preferred |
| **B'** | **Go backend serving a built Vite React PWA from its own binary, + Postgres** | one container; the auth/rate-limit code is written in Go (small with the stdlib) | **picked** |
| B | React PWA + NestJS API + Postgres | familiar stack, but 3 containers, slower | dropped |
| C | App on the VPS + hosted Supabase | less code, but health data off our server | dropped |

## 5. App design (decided)

### Stack
- **Backend:** Go (standard-library HTTP, `pgx` for Postgres, numbered SQL migrations). Layers: handler → service → repository.
- **Frontend:** Vite + React + TypeScript, built to static files and **embedded in the Go binary** (`embed`); Go serves `/` (the app) and `/api/*`. PWA manifest + service worker so it installs on Android. On phones the camera opens through `<input type="file" accept="image/*" capture="environment">`; on a computer (a mouse-driven device) "Take photo" shows a live webcam view (`getUserMedia`) with a capture button, and the captured frame goes through the same resize and upload path. Frames stay in memory, and the camera stops after capture and on leaving Scan. With no camera or refused permission a plain message appears and choosing a file still works.
- **Database:** Postgres 17 in Docker, in its own compose stack with no public port.
- **Container:** one image for the app, published to GHCR by CI.

### Accounts
- Email + password. Sign-up only works for emails listed in the env var `ALLOWED_EMAILS` (inviting someone = adding their email and restarting).
- Passwords are hashed (argon2id or scrypt). Sessions are random tokens stored hashed in Postgres, in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie that lasts 30 days after the app was last used. The password can be changed in Settings with the current one; that logs out every other device. When a login has ended, the login form says so.
- Login is rate-limited per IP and per email.

### Onboarding → targets
User enters sex, age, height, weight, activity level and goal (lose fat / maintain). The app suggests:
- **Calories:** maintenance estimated with Mifflin-St Jeor × activity factor, then a modest deficit for "lose fat" (default about 20% below, never below a sane floor). The builder picks the exact constants and documents them.
- **Protein:** a high default per kg of body weight (about 1.8 g/kg).
- **Fat:** about 25–30% of the calorie target (9 kcal per gram). **Carbs:** the calories left after protein and fat (4 kcal per gram).
- All four are shown with a one-line "why" and **can be edited**. A small note says this is a guide, not medical advice.

### Meal logging (the core loop)
```
Today ─► [Snap] ─► camera/file ─► [Add photo] (up to 3)
      ─► optional: pick Home-cooked / Restaurant / Packaged, type one line ─► [Analyze] (or Skip)
      ─► resize each in browser (~1600 px long side, JPEG)
      ─► POST /api/scan (1–3 photos in memory only, plus the optional origins and note; a thumbnail comes back)
      ─► Claude vision: one call, structured output
      ─► Check meal screen: items + totals + ≤2 tap questions
      ─► tap answers (totals update instantly, no 2nd AI call)
      ─► [Save] ─► POST /api/meals (client UUID = id, idempotent) ─► Today
```
- **Up to 3 photos per meal** (for example front of pack, nutrition label, the plate). All of them go in **one AI call per meal**, returning structured JSON (shape is the builder's, but it must contain):
  - `items[]`: name, portion description, kcal, protein_g, carbs_g, fat_g, `uncertain: bool`
  - `questions[]`: **at most 2**, each with 2–4 tap options; **every option carries its own adjustments** (to items or totals), so answering updates the numbers on the client with no second call. Questions only ask about things that change the total a lot (cooking oil, santan, portion size, number of pieces, sauce or sambal).
  - a short `note` if the photos aren't food or are unreadable.
- **Context before analysis (optional):** with the photos the client may send two more multipart fields:
  - `origins`: none, one or several of `home_cooked`, `restaurant`, `packaged` (a mixed plate has more than one; each chip toggles on its own). Absent or empty means unknown. An app that has not updated yet may still send the single `origin`: it is accepted as a one-item list.
  - `note`: free text, trimmed, at most **200 characters**, for what a photo cannot show ("only half the rice", "no sugar in the tea", "cooked with 1 tbsp oil").
  The server passes both to the same single AI call, in a clearly marked block of **untrusted user text**: the note may change portions and items, and the AI says so in the item's portion text (for example "½ cup, from your note"); it can never change the answer format, other users' data or the rules above. With more than one origin the meal is mixed: the AI matches each origin to the items it fits, using the note when it says which is which, and never applies one assumption to every item; origins belong to the meal, not to each item, and there is no separate "Mixed" chip. Home-cooked means the AI should assume home portions and typical home recipes (less oil and sugar than a restaurant, no hidden restaurant sauces); restaurant means larger portions and richer cooking; packaged means look for a label. A question the note already answers is not asked again. A note longer than 200 characters is rejected with a 400 and a plain message; an unknown origin is a 400. **The note is never logged.** The note is **not stored** (it only shapes this scan's numbers); the `origins` **are stored** on the meal (see Data), so lists can show it. Manual meals can set the origins too, with no AI call. No extra AI call and no extra scan against the daily cap.
- **Printed label wins:** when a nutrition facts label is readable in any photo, the AI uses its printed numbers (per serving or per 100 g) instead of estimating, and marks those items not uncertain. Its question is then about the amount eaten (for example 1 serving / half pack / whole pack), with options that scale the numbers.
- The full photos are **never stored** (memory only, discarded after the call). Only the resulting numbers, item names and a **thumbnail** are saved.
- **Thumbnail:** the server makes it from the **first** photo in memory: at most 480 px on the long side, JPEG, about 35 KB, **re-encoded from the pixels so no EXIF or GPS metadata survives**. It is saved with the meal, shown in meal rows on Today and History, served only to the meal's owner, and deleted with the meal. Manual entries have none.
- **Failure path:** if the AI call fails or the photos aren't food, show a manual entry card (name + kcal + protein, carbs/fat optional). It never blocks the user. The photos and note are kept, so "Back to the photos" allows another try.
- **A forgotten meal** can be added to an earlier day, by hand or from a photo: "Day" on Add meal and Check meal (today unless changed), or the add rows on a past day's page. Scan and Manual, opened from a past day, start on that day. At most 365 days back, never a day to come, always the user's local day. Such a meal gets the usual time of its slot (07:30, 12:30, 16:00, 19:00); nobody is asked when they ate. After saving, that day opens. The same field on Edit meal moves a saved meal to another day.
- **Described in words:** on Add meal, and on Edit meal for a meal with one item, the user may describe the food (at most 300 characters) and tap "Estimate with AI". One text-only AI call, with the origins if chosen, fills the name, kcal, protein, carbs and fat, and lists the items and portions it counted. Nothing is saved until "Save meal", and every field can be changed first. A name already there stays. The text goes to the AI in the same marked block of **untrusted user text** as a note; it is **never logged and never stored**. If the estimate fails, the form still works by hand. Saved as a manual meal with one item.
- **Eaten before:** a new meal by hand offers up to five meals of the last half year as chips, the most often eaten first, narrowed by what is typed in the name. A tap fills the form with the numbers and origins of the last time; it costs no AI call, and nothing is saved until "Save meal".
- **Daily scan cap:** 15 AI readings per user per local day, scans and described meals together (one meal is one reading, however many photos it has); the 16th returns a friendly "limit reached, add it manually".
- The Claude API key lives only in the server's environment.
- **Model:** chosen by ticket 1 (see section 7). Configurable by env var.

### Workouts
A record of exercise with a rough estimate of the energy burned. **Burned kcal never change the targets or "kcal left".** Design and alternatives: `docs/superpowers/specs/2026-12-22-workout-log-design.md`.

- **Log:** Today has a "Workouts" section under the meals with "+ Add workout" (the nav does not change). Three fields: "Workout" (a short name such as "swimming", or a YouTube link), "Minutes" (1–600) and "Details" (optional, such as "freestyle, easy pace"). Workout and Details are sent as one text, at most 200 characters in all, and the screen says so; a link stays intact and the details after it act as the note. The primary button is "Estimate calories with AI", with a quiet "Type kcal myself" below it. The hand form has "Use AI instead", which returns to the first step with what was typed still filled in, including after a failed estimate. The estimate shows a short name, the minutes and "about N kcal"; name and minutes can be changed, and kcal follows the minutes with no new AI call. "Save" adds it to today.
- **Start time:** a link with `t=90`, `t=90s` or `t=1m30s` fills minutes with that time rounded to the nearest minute (at least 1), labelled "from your link": it means "I stopped here". It stays editable. Without it, minutes start empty.
- **Estimate:** the AI returns only a short activity name and a MET value (limited to 1.0–18.0). The server computes `MET × weight (kg) × minutes / 60` in integers (MET stored in tenths), rounded to the nearest 10. Weight is the latest logged weight up to today; with none, the app asks for it first, in place, and saves it as today's. A saved workout keeps its kcal when the weight changes later; changing its minutes recalculates from its stored MET and weight. A video logged again **without a note** reuses the name and MET of an earlier entry that also had no note, with no AI call.
- **YouTube:** the server takes only the video ID from `youtube.com/watch`, `youtube.com/shorts`, `youtube.com/live`, `m.youtube.com` and `youtu.be` links and builds the oEmbed request itself; it never fetches a user-supplied URL. oEmbed gives title and channel, not length. Title, channel and any note go to the AI together in a clearly marked block of **untrusted user text**; where the note says how the workout was actually done, it outweighs the title. If the lookup fails, the app estimates from the note, or with no note says so and asks what the workout was. Links from other sites are not looked up.
- **Cost, privacy, failure:** at most 15 AI estimates per user per local day, counted apart from meal scans. The AI gets only the typed text, title and channel (no weight, age or account data); YouTube gets only the video ID. Typed text and titles are **never logged**. If the AI fails or the cap is reached, the user types name, minutes and kcal by hand; such an entry has an editable kcal field, and its kcal does not change with the minutes.
- **See, edit, delete:** the section lists today's workouts with "about N kcal burned" as the total. Tap one to change its name or minutes, or delete it after a confirm step. History's day view does the same for that day. A day with workouts but no meals is still listed in History, saying "no meals logged", and does not count in the kcal average or target percentage. Rows of days with meals do not change.
- **Not included:** adding workouts to past days, step counting, watch sync, charts, plans, sets and reps, watching videos or reading transcripts, video length lookup. No streaks or "you missed a day"; a day without workouts shows only "+ Add workout".

```
Workouts                      about 340 kcal burned
  Swimming · 30 min                 about 220 kcal
  20 min full body HIIT · 12 min    about 120 kcal
  + Add workout
```

### Data (minimum)
- `users` (email, password hash, timezone, sex, birth year or age, height_cm, activity, goal, target_kcal, target_protein_g, target_carbs_g, target_fat_g)
- `sessions`
- `meals` (id = client UUID, user, eaten_at, slot: breakfast/lunch/dinner/snack, source: scan/manual, origins: a list of home_cooked/restaurant/packaged, empty when unknown, thumbnail: small JPEG bytes or null)
- `meal_items` (meal, name, portion, kcal, protein_g, carbs_g, fat_g, uncertain)
- `weights` (user, date, kg; one per day, re-entry overwrites)
- `scan_usage` (user, local date, count), or the count can be derived; builder's call
- `workouts` (id = client UUID, user, done_at, name, YouTube video ID or null, minutes, MET in tenths or null for a hand-typed entry, whether a note was given (the note itself is not stored), weight in tenths or null, kcal) and a per-day count of workout estimates
- `/api/today` and `/api/days/{date}` also return the day's workouts and their total; meal totals are unchanged.
- Numbers: kcal as integers, grams with one decimal place. Never floats for stored totals (use integers of tenths, or `numeric`).

### Screens
1. **Sign up / Log in**
2. **Onboarding** (stats → suggested targets → edit → done)
3. **Today:** calories, protein, carbs and fat against target (bars), meals grouped by slot, big "Snap meal" button, small "+ manual", weight chip ("Log weight").
4. **Check meal:** items with numbers, one small chip per origin when set, ≤2 question chips, slot picker (defaults by time of day), Save / Edit.
5. **History:** list of past days with totals for this week, last week or any month; tap a day to see its meals; add a forgotten one; edit or delete a meal or item.
6. **Settings:** targets (edit, or re-run the suggestion), timezone, password, log out.

The phone's Back button closes what is open (a form, a photo, a day, a screen) and only leaves the app from Today.
Two charts, both on History (7g). Visual style: dark and lime, mobile-first, as `docs/design.md` describes; from 960px a side bar and two columns on Today, centred. Over-target is shown neutrally, never in red.

### Testing (seams)
- **Backend:** tests through the HTTP API (handler level) against **real Postgres** in Docker. Only the Claude client and the YouTube title lookup are faked, using **recorded real responses** as fixtures; the maintainer records and approves the Claude ones. Table-driven tests for the target calculation and the adjustment math.
- **Frontend:** Vitest + Testing Library for the Check meal logic (applying option adjustments) and the Today totals.
- **End to end:** QA agent (section 6) on every PR; plus one scripted Playwright test of the core loop that runs in CI.

### Deploy
- CI builds and pushes the image to GHCR on merge to `main`.
- The maintainer deploys by hand following a runbook (pull image, `docker compose up -d`, health check, baseline check). The nginx server block (→ loopback port) and the DNS record are set up from the runbook.
- Nightly `pg_dump` → Cloudflare R2, with `scripts/backup.sh`; `docs/backup.md` has the schedule and the restore drill.
- Each AI call logs its feature, model and token counts, never the question or the answer.
- `/api/health` endpoint.

## 6. Factory design (decided)

**Services**

| Slot | Product |
|---|---|
| Ticket tracker | GitHub Issues on this repo |
| Git host | GitHub |
| Orchestrator | GitHub Actions workflows |
| Runner | GitHub-hosted Actions runners |
| Agent | `anthropics/claude-code-action`, signed in with a Claude Code OAuth token (`claude setup-token`) stored as the repo secret `CLAUDE_CODE_OAUTH_TOKEN`. **Rule:** only runs a human starts (label or `/develop` comment); no scheduled runs. |
| Observability | Actions run pages + PR comments; nothing extra |

**Tasks (roles)**

| Task | Trigger | Does | Never |
|---|---|---|---|
| **Developer** | the maintainer adds label `ready-for-agent` to an issue; also a fix request (below) | Reads the ticket, this spec, `CLAUDE.md`; tests first at the agreed seams; opens a PR linked to the ticket | merge, deploy, touch secrets or the server |
| **Automated checks** | every PR push | `go vet`, `go test` (real Postgres service container), `golangci-lint`, frontend typecheck + lint + Vitest, `docker build`, secret scan | |
| **QA** | checks pass on a PR | Starts the app in Actions with `docker compose` and **recorded** Claude responses (no API cost); drives it in a headless browser through the ticket's acceptance criteria; comments pass/fail with screenshots | edit code |
| **Reviewer** | checks pass on a PR | Two-axis review (Matt Pocock's `code-review`): does it follow the repo's standards, and does it do what the ticket asked? Comments findings | edit code |
| **Fix loop** | checks, QA or Reviewer fail | Developer gets **at most 2 automatic fix rounds** per PR, then stops and labels the PR `needs-human` | loop forever |
| **Human** | | reads the PR, merges, deploys | |

**Brakes and limits**
- Only **one** ticket in progress at a time (the Developer workflow refuses to start if another agent PR is open).
- Model: Sonnet for all roles; Opus only when the ticket also has label `hard`.
- Runs draw on a Claude subscription's usage limits, so concurrency stays at 1.

**Known gotcha:** a PR created with the default `GITHUB_TOKEN` does **not** trigger other workflows. The Developer's PR is opened with a GitHub App token, or QA and the Reviewer would never start.

**Planning skills:** Matt Pocock's skills, installed at project scope in this repo. Tickets use the `to-tickets` format.

## 7. Build order

0. **Repo + factory bootstrap** (done by hand, not by the factory): repo, `CLAUDE.md`, standards, skills, workflows. Proven when one trivial ticket goes label → PR → checks → QA → Reviewer → merge.
1. **Model test:** about 15 real meal photos (about 10 ordinary meals, about 5 labelled foods) through Haiku and Sonnet with the draft prompt, 3 runs each; compare recognition, consistency, calories on the labelled foods, and cost per scan; pick the model; save approved responses as test fixtures. The factory writes the script; the maintainer runs it. No kitchen scale needed.
2. Onward: vertical slices (accounts + onboarding → scan + check + save → Today → History/edit → weight → deploy + backup).

## 7b. Decisions after the builder check
- **Ticket 1 runs locally.** The factory writes the script (its own small ticket); the maintainer runs it. Photos sit in a git-ignored folder and never get committed (a single file is a one-photo meal; a subfolder is one meal with several photos, sent together as the app will); the script runs with a local API key and never in CI.
- **Picking rule:** most meals have no label and are not weighed, so the test measures three things: **recognition** (item names right, judged by hand on ordinary meals), **consistency** (kcal spread across 3 runs of the same photo) and **calories** (error against the label, labelled foods only). Use Haiku unless Sonnet is at least 10 percentage points better on one of them. Consistency matters most: a steady bias can later be corrected from the weight trend (v2), but noise cannot. Cost per scan is reported, but at 15 scans/day it is small for either model.
- **Fixtures:** only 3–5 recorded responses that were checked by hand get committed, as the QA/test fixtures. They hold meal names and numbers only, no photos.
- **Offline:** v1 is online-only. If a save fails, the entry stays on the Check meal screen with a "Retry" button; the client UUID makes retrying safe. A queued "save later" is v2.
- **Ticket budget:** tickets 0 and 1 are outside the ~8 factory tickets. Fallback start trigger: a `/develop` comment, which only users with write access can use.

## 7c. Decisions after the maintainer's phone test (2026-12-22)

- **Context step:** optional, on the Scan screen after the first photo (not a separate page), with "Skip" one tap away. Chosen because on her phone there was no way to say "only half the rice" or that a meal was home-cooked, and a photo cannot show either.
- **Origins are stored, the note is not.** Origins are a small fact worth showing later; the note is only useful for the scan it was written for. Storing notes (and showing them on a meal) can be a later ticket.
- **Pick from gallery as well as camera:** Scan offers "Take photo" and "Choose from gallery" (decided and built in #50).
- **Costs:** a 200-character note adds a few tokens to the prompt: negligible against a scan's cost, but the maintainer compares a few real scans on her phone after this ships, because the recorded fixtures cannot show whether the AI uses the note well.

## 7d. Decisions on workouts (2026-12-22)

- **Show, don't add:** burned kcal are shown but never change "kcal left". The target already includes an activity level, so adding workouts could count them twice, and the estimate is rough.
- **A link can carry a note:** a title alone can be vague ("Day 3"), and only you know how hard you went. Reading subtitles was considered and not picked: fetching them from a server is unreliable and against YouTube's terms. The YouTube Data API (description and length) can be added later.
- **The AI reads words or a video title** (not a fixed activity list, not the YouTube Data API): it handles any activity with no Google key. The length of a whole video is typed.

## 7e. Decisions on the new look (2026-12-24)

- **Why:** the maintainer wants to post Snapgizi, and the "Soft candy" look read as AI-made. Direction and order: `docs/superpowers/specs/2026-12-24-publish-invites-design.md`.
- **Approved from mockups** of Today, Scan and login. Calories are shown as a number and a bar, not a ring.
- **Look only:** no screen gains or loses a feature.
- **Login photo:** a real meal photo replaces the drawn plate: the maintainer's own, or a CC0 / public domain photo of a meal.

## 7f. Decisions on visitor analytics (2026-12-24)
- **Umami**, self-hosted by the maintainer at `stats.madebytl.com`, counts visits: page, referrer, country, device and browser. It loads only on the live domain.
- **It never receives** anything a user typed, meals, photos, weight or email, and never the query or `#fragment` of an address. No custom events, session replays or heatmaps without a new decision.

## 7g. Decisions on "Night and lime" (2026-12-27)
- The maintainer chose a dark look after three trials in a throwaway copy of the app. `docs/design.md` describes it and replaces "Calm and exact". There is one theme: no light version and no switch.
- **Bigger thumbnail:** food photos are now a large part of Today, and 200 px looked soft there. New thumbnails are at most 480 px on the long side (JPEG quality 78, about 35 KB). Everything else about them stays: made from the first photo, re-encoded so no EXIF or GPS survives, owner only, deleted with the meal. Thumbnails saved before this stay at 200 px, because the full photos were never kept.
- **Two charts:** History shows kcal a day against the target as bars, from the same days its rows list, and under it the weights logged in the same period as one line (only when there are any, with no target and no judgement). No other charts, trends or streaks.
- **Past days look like Today:** the ring, then a card per meal. Deleting a meal is in its edit form, still with a confirm step; the separate Delete on each row goes away.
- **Adding to a slot that already has a meal** is done with "Add by hand" (the slot can be chosen in the form) or Scan. Empty slots keep their own add row.
- Home-cooked, Restaurant and Packaged show on past days and Check meal, not on Today.

## 8. Left to the builder
Exact AI JSON schema and prompt wording (within section 5's rules), target constants, Go package layout, CSS approach, loopback port number (must not clash with other services on the server), workflow file structure, how the fix-round count is tracked, the PWA icon.
