---
tags: [snapgizi, spec]
updated: 2026-12-19
status: approved by Tania 2026-12-19
---

# Snapgizi v1: Spec

> **Source of truth.** Copied from Tania's vault on 2026-12-19 (approved that day). From now on this file is the spec: change it here, in a PR.

## 1. Intent

**The problem.** Tania wants to lose fat and build muscle, but she keeps under- or over-estimating what she eats, so her days don't add up to progress. Typing food into an app is too slow for her to keep doing.

**The product.** A phone app (an installable PWA on Android) where she snaps a photo of a meal. The AI estimates calories and macros, asks at most 2 quick tap questions about things a photo hides (oil, santan, portion, number of pieces), and she saves it. The home screen shows today's calories and protein against her targets.

**Why it matters beyond the app.**
- It's the first real data source for a later "goals dashboard" (her 2027 goals), with this as the "fit and healthy" goal.
- It's built by a small **software factory** (Developer, QA and Reviewer agents on GitHub) that she directs and reviews: content for her brand, and a system she can explain in interviews.
- Invite-only real users (her first, then a few friends) give her real feedback and real problems to talk about.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**
- Logging a meal takes **under 30 seconds** from tap to saved.
- Estimates are **consistent** and honest about uncertainty (uncertain fields are flagged).
- Daily totals of calories and protein against targets she can edit.
- One-tap daily weight entry (the data is collected now, used in v2).
- Invite-only accounts; strangers can't sign up or spend her API credit.
- Runs on her VPS at `snapgizi.madebytl.com`.
- The factory builds the tickets; every merge is hers.

**Non-goals (v1)**: goals dashboard, Obsidian/vault sync, calibrating targets from the weight trend, charts, photo storage, streaks or social features, open sign-up, email sending, iOS-specific work (the PWA may work on iPhone, but nobody tests it), automatic deploys.

**Anti-goals: failure even if it technically works**
- Logging feels like a chore (more than 2 questions, or typing needed in the normal case).
- It shames her (red warnings, "you failed" wording). Over-target days are shown neutrally.
- Meal photos or health data leave her server, except the single AI call per photo.
- A surprise API bill.
- The factory merges or deploys without her.

## 3. Constraints

- **Hosting:** her existing shared VPS. The existing nginx is the only public entry; Cloudflare is proxied in front. The app container listens on loopback only. The other sites on the server (portfolio, Umami, Clarimond, Makassar Handicraft, n8n…) must not be disturbed: run the "baseline check" from the GiftClaw walkthrough before and after every nginx change. Follow the patterns in vault notes `Portfolio Self-Host/02 Arsitektur.md`, `Portfolio Self-Host/Build Log/09 - Deploy to VPS.md` and `GiftClaw/Logs/2026-12-13 - VPS Setup Walkthrough.md`.
- **Tania's account work is hers:** DNS, Cloudflare, VPS commands, secrets, Console API keys. Agents prepare runbooks and copy-paste steps; they never hold secrets or SSH access.
- **Secrets never in the repo or the vault.** The repo is public.
- **No code shared with Snapkas** (`~/projects/snapkas`, which Tania writes by hand). Snapgizi may copy Snapkas *decisions*, never code.
- **Lean:** v1 should be about 1–2 days of factory work, at most about 8 tickets.
- Timezone: days are counted in the user's timezone (default `Asia/Jakarta`).
- UI language: English. Food names can be Indonesian (nasi padang, tempe orek, etc.), and the AI must handle Indonesian dishes well.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Next.js app + Postgres, copying the portfolio's deploy setup | fastest; reuses TS auth/backup code | not picked: Tania wants Go |
| **B'** | **Go backend serving a built Vite React PWA from its own binary, + Postgres, portfolio deploy setup** | one container, Go backend signal; the auth/rate-limit code is rewritten in Go (small with the stdlib) | **picked** |
| B | React PWA + NestJS API + Postgres | familiar work stack, but 3 containers, slower | dropped |
| C | App on the VPS + hosted Supabase | less code, but data off her server; she already moved the portfolio off Supabase | dropped |

## 5. App design (decided)

### Stack
- **Backend:** Go (standard-library HTTP, `pgx` for Postgres, numbered SQL migrations). Layers: handler → service → repository.
- **Frontend:** Vite + React + TypeScript, built to static files and **embedded in the Go binary** (`embed`); Go serves `/` (the app) and `/api/*`. PWA manifest + service worker so it installs on Android. The camera opens through `<input type="file" accept="image/*" capture="environment">`.
- **Database:** Postgres 17 in Docker, in its own compose stack with no public port.
- **Container:** one image for the app, published to GHCR by CI.

### Accounts
- Email + password. Sign-up only works for emails listed in the env var `ALLOWED_EMAILS` (inviting a friend = adding their email and restarting).
- Passwords are hashed (argon2id or scrypt). Sessions are random tokens stored hashed in Postgres, in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie that lasts 30 days.
- Login is rate-limited per IP and per email.

### Onboarding → targets
User enters sex, age, height, weight, activity level and goal (lose fat / maintain). The app suggests:
- **Calories:** maintenance estimated with Mifflin-St Jeor × activity factor, then a modest deficit for "lose fat" (default about 20% below, never below a sane floor). The builder picks the exact constants and documents them.
- **Protein:** a high default per kg of body weight (about 1.8 g/kg).
- Both are shown with a one-line "why" and **can be edited**. A small note says this is a guide, not medical advice.

### Meal logging (the core loop)
```
Today ─► [Snap] ─► camera/file ─► resize in browser (~1600 px long side, JPEG)
      ─► POST /api/scan (photo in memory only)
      ─► Claude vision: one call, structured output
      ─► Check meal screen: items + totals + ≤2 tap questions
      ─► tap answers (totals update instantly, no 2nd AI call)
      ─► [Save] ─► POST /api/meals (client UUID = id, idempotent) ─► Today
```
- **One AI call per photo**, returning structured JSON (shape is the builder's, but it must contain):
  - `items[]`: name, portion description, kcal, protein_g, carbs_g, fat_g, `uncertain: bool`
  - `questions[]`: **at most 2**, each with 2–4 tap options; **every option carries its own adjustments** (to items or totals), so answering updates the numbers on the client with no second call. Questions only ask about things that change the total a lot (cooking oil, santan, portion size, number of pieces, sauce or sambal).
  - a short `note` if the photo isn't food or is unreadable.
- The photo is **never stored** (memory only, discarded after the call). Only the resulting numbers and item names are saved.
- **Failure path:** if the AI call fails or the photo isn't food, show a manual entry card (name + kcal + protein, carbs/fat optional). It never blocks the user.
- **Daily scan cap:** 15 AI scans per user per local day; the 16th returns a friendly "limit reached, add it manually".
- The Claude API key lives only in the server's environment.
- **Model:** chosen by ticket 1 (see section 7). Configurable by env var.

### Data (minimum)
- `users` (email, password hash, timezone, sex, birth year or age, height_cm, activity, goal, target_kcal, target_protein_g)
- `sessions`
- `meals` (id = client UUID, user, eaten_at, slot: breakfast/lunch/dinner/snack, source: scan/manual)
- `meal_items` (meal, name, portion, kcal, protein_g, carbs_g, fat_g, uncertain)
- `weights` (user, date, kg; one per day, re-entry overwrites)
- `scan_usage` (user, local date, count), or the count can be derived; builder's call
- Numbers: kcal as integers, grams with one decimal place. Never floats for stored totals (use integers of tenths, or `numeric`).

### Screens
1. **Sign up / Log in**
2. **Onboarding** (stats → suggested targets → edit → done)
3. **Today:** calories and protein against target (bars), meals grouped by slot, big "Snap meal" button, small "+ manual", weight chip ("Log weight").
4. **Check meal:** items with numbers, ≤2 question chips, slot picker (defaults by time of day), Save / Edit.
5. **History:** list of past days with totals; tap a day to see its meals; edit or delete a meal or item.
6. **Settings:** targets (edit, or re-run the suggestion), timezone, log out.
No charts. Visual style: clean, calm, mobile-first. Over-target is shown neutrally, never in red.

### Testing (seams)
- **Backend:** tests through the HTTP API (handler level) against **real Postgres** in Docker. Only the Claude client is faked, using **recorded real responses** as fixtures. Table-driven tests for the target calculation and the adjustment math.
- **Frontend:** Vitest + Testing Library for the Check meal logic (applying option adjustments) and the Today totals.
- **End to end:** QA agent (section 6) on every PR; plus one scripted Playwright test of the core loop that runs in CI.

### Deploy
- CI builds and pushes the image to GHCR on merge to `main`.
- Tania deploys by hand following a runbook (pull image, `docker compose up -d`, health check, baseline check). The nginx server block for `snapgizi.madebytl.com` → loopback port, and the Cloudflare DNS record, are set up by Tania from the runbook.
- Nightly `pg_dump` → R2, reusing the portfolio's backup pattern. A restore drill is part of the deploy ticket.
- `/api/health` endpoint.

## 6. Factory design (decided)

**Services**

| Slot | Product |
|---|---|
| Ticket tracker | GitHub Issues on public repo `tanialapalelo/snapgizi` |
| Git host | GitHub |
| Orchestrator | GitHub Actions workflows |
| Runner | GitHub-hosted Actions runners |
| Agent | `anthropics/claude-code-action`, signed in with Tania's `claude setup-token` OAuth token (her **own, personally paid** Team seat, confirmed 2026-12-19) stored as repo secret `CLAUDE_CODE_OAUTH_TOKEN`. Terms checked 2026-12-19: unclear but leaning allowed (see the decisions log in Tania's vault). **Rule:** the token is used only for runs Tania starts (label or `/develop` comment); no scheduled runs on it. **Fallback:** a Console API key with a monthly spend cap. |
| Observability | Actions run pages + PR comments; nothing extra |

**Tasks (roles)**

| Task | Trigger | Does | Never |
|---|---|---|---|
| **Developer** | Tania adds label `ready-for-agent` to an issue; also a fix request (below) | Reads the ticket, this spec, `CLAUDE.md`; tests first at the agreed seams; opens a PR linked to the ticket; fills the ticket's "Content capture" line in the PR description | merge, deploy, touch secrets or the VPS |
| **Automated checks** | every PR push | `go vet`, `go test` (real Postgres service container), `golangci-lint`, frontend typecheck + lint + Vitest, `docker build` | |
| **QA** | checks pass on a PR | Starts the app in Actions with `docker compose` and a **recorded** Claude response (no API cost); drives it in a headless browser through the ticket's acceptance criteria; comments pass/fail with screenshots | edit code |
| **Reviewer** | checks pass on a PR | Two-axis review (Matt Pocock's `code-review`): does it follow the repo's standards, and does it do what the ticket asked? Comments findings | edit code |
| **Fix loop** | QA or Reviewer reports a failure | Developer gets **at most 2 automatic fix rounds** per PR, then stops and comments "needs Tania" | loop forever |
| **Human** | | Tania reads the PR, merges, deploys | |

**Brakes and limits**
- Only **one** ticket in progress at a time (the Developer workflow refuses to start if another agent PR is open).
- Model: Sonnet for all roles; Opus only when the ticket also has label `hard`.
- Runs draw on Tania's Team seat usage limits, so keep the concurrency at 1.

**Known gotcha for the builder:** a PR or label created with the default `GITHUB_TOKEN` does **not** trigger other workflows. The Developer's PR must be opened with a GitHub App token or a fine-grained PAT, or QA and Reviewer won't start. Issue-label triggers (`issues: [labeled]`) are standard GitHub Actions but are untested with `claude-code-action` automation mode (`prompt` input); the factory ticket must prove it end to end.

**Planning skills:** Matt Pocock's skills installed **at project scope** in the Snapgizi repo only (not user-wide, so they don't leak into Snapkas). Tickets use `to-tickets` format plus a "Content capture" line.

## 7. Build order (rough; the tickets come from the next step)

0. **Repo + factory bootstrap** (done in a normal Claude Code session with Tania, not by the factory): repo, `CLAUDE.md`, standards, Matt's skills, workflows, secrets checklist. It's proven when one trivial ticket goes label → PR → checks → QA → Reviewer → Tania merges.
1. **Model test:** about 15 of Tania's real meal photos through Haiku and Sonnet with the draft prompt; compare against her own careful estimates (kitchen scale or packaging where possible) and the cost per scan; pick the model; save the recorded responses as test fixtures. (HITL: Tania supplies photos and reference numbers.)
2. onward: vertical slices (accounts + onboarding → scan + check + save → Today → History/edit → weight → deploy + backup).

## 7b. Calls made after the builder check (Claude's calls, Tania to confirm)
- **Ticket 1 is a local script Tania runs, not a factory ticket.** Photos sit in a git-ignored folder on her laptop and never get committed. She runs it with her own Console API key, reads the results, and picks the model.
- **Picking rule:** use Haiku unless Sonnet's average calorie error (compared with her reference numbers) is at least 10 percentage points lower. Cost per scan is reported, but at 15 scans/day it is small for either model.
- **Fixtures:** only 3–5 recorded responses she has looked at and approved get committed, as the QA/test fixtures. They hold meal names and numbers only, no photos.
- **Offline:** v1 is online-only. If a save fails, the entry stays on the Check meal screen with a "Retry" button; the client UUID makes retrying safe. A queued "save later" is v2.
- **Ticket budget:** ticket 0 (bootstrap) and ticket 1 (model test) are outside the ~8 factory tickets. If the label trigger doesn't work with `claude-code-action`, the fallback is a `/develop` comment trigger, which only Tania can post (write access). That is part of ticket 0.

## 8. Left to the builder
Exact AI JSON schema and prompt wording (within section 5's rules), target constants, Go package layout, migration tool, CSS approach, loopback port number (must not clash: check the VPS audit note), workflow file structure, how the fix-round count is tracked, the PWA icon.
