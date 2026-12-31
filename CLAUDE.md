# Snapgizi

A photo-first calorie and protein tracker: an installable PWA where you snap a meal, an AI estimates it, you answer at most 2 tap questions and save. Invite-only, self-hosted at `snapgizi.madebytl.com`.

Code here is written by a small agent factory (Developer, QA, Reviewer on GitHub Actions). **A human maintainer starts every ticket, merges every PR and does every deploy.** Agents never merge, deploy, touch secrets or reach the VPS.

## Read before you change anything
- `docs/spec-v1.md`: the spec. It decides what to build; tickets (GitHub Issues) decide what to build *now*.
- `docs/standards.md`: how code must look. The Reviewer checks every PR against it.
- `docs/design.md`: how screens look: the direction, the design tokens in `web/src/index.css`, and the do/don't rules. Every UI change follows it.
- `docs/agents/`: how the factory works (`factory.md`) and where the planning skills point (issue tracker, labels).

## Stack
- **Go** (stdlib `net/http`, `pgx`, numbered SQL migrations), layers handler → service → repository. Entry point `cmd/server`.
- **Web**: Vite + React + TypeScript in `web/`, built to `web/dist/` and **embedded in the Go binary** (`web/embed.go`). Go serves `/api/*` and the app.
- **Postgres 17** in Docker (`docker-compose.yml`).
- One container image (`Dockerfile`), distroless, non-root.

## Commands
```bash
make db          # start Postgres (docker compose, 127.0.0.1:5432)
make check       # everything CI runs: golangci-lint, go test -race, go vet, web typecheck + lint + vitest
make run         # build the web app, run the server on :8080
make up          # whole stack in Docker on http://127.0.0.1:8080
make qa-up       # same, with recorded AI fixtures instead of the Claude API
cd web && pnpm dev   # Vite on :5173, proxies /api to :8080
```
Go tests need Postgres: `make db` first, or set `TEST_DATABASE_URL` to an admin connection string.

## Layout
```
cmd/server/            main: config, DB, migrations, HTTP server, -healthcheck
internal/config/       settings from the environment
internal/database/     pgx pool, migration runner, migrations/NNNN_name.sql
internal/httpapi/      handlers (HTTP in, JSON out), router in server.go
internal/testdb/       a fresh migrated database per test
web/                   the React app (src/), embed.go, dist/ (build output)
testdata/ai-fixtures/  recorded, approved Claude responses (numbers and names only, no photos)
.github/workflows/     ci.yml (checks), factory-*.yml (agents)
.github/factory/       the agents' role instructions
```
New feature code goes in its own package under `internal/` (e.g. `internal/meals/` with service + repository), wired into `httpapi`.

## Rules that are never broken
- **Tests first** at the agreed seams: handler-level tests through HTTP against **real Postgres** (`testdb.New(t)`); only the Claude client and the YouTube title lookup are faked, with recorded fixtures. Frontend logic with Vitest + Testing Library.
- **No secrets anywhere in git.** The repo is public. Config comes from environment variables only. Never print env vars in logs or CI output.
- **Full meal photos are never stored**: not on disk, not in the database, not in logs. Memory only, discarded after the AI call. The one exception is the meal's small thumbnail (at most 480 px, JPEG, re-encoded so no EXIF or GPS survives; spec section 5).
- **No floats for stored nutrition numbers.** kcal are integers; grams are integer tenths (or `numeric`).
- **Migrations are append-only.** Never edit a merged migration; add the next number.
- **Days are the user's local days** (their timezone, default `Asia/Jakarta`), never UTC days.
- **The UI never shames.** Over target is shown neutrally: no red, no "you failed".
- **Commits:** Conventional Commits (`type(scope): subject`, lowercase, imperative, ≤72 chars). **No `Co-Authored-By` lines.** The hook in `.githooks/commit-msg` enforces both: `git config core.hooksPath .githooks`.
- **Scope:** do what the ticket asks and nothing more. Out-of-scope ideas go in the PR description under "Follow-ups".

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `tanialapalelo/snapgizi`, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`); `ready-for-agent` starts the Developer agent and only the maintainer adds it. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.

## Pull requests
- Title: a Conventional Commit subject. Body: what changed, how it was tested, and `Closes #N`.
- `make check` passes before the PR is opened.
