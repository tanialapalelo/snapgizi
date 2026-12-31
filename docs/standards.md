# Snapgizi code standards

The Reviewer agent checks every PR against this file (axis 1: "does it follow the standards?") and against the ticket (axis 2: "does it do what was asked?"). If a rule here is wrong, change it in its own PR.

## 1. General
- Small, boring code. The simplest thing that meets the ticket's acceptance criteria. No speculative abstractions, no config for things that never change.
- Names say what things are in the domain: `meal`, `item`, `target`, `scan`, `weight`, `localDay`.
- Comments explain *why*, not *what*. Every package has a doc comment.
- No dead code, no commented-out code, no TODO without an issue number.
- Dependencies: prefer the standard library. A new dependency needs one sentence in the PR on why the stdlib is not enough.

## 2. Go
- **Layers:** handler (parse, validate, call service, write JSON) → service (rules, no HTTP, no SQL) → repository (SQL only, no rules). A handler never runs SQL; a repository never decides anything.
- **Packages** by feature under `internal/` (`internal/auth`, `internal/meals`), not by layer.
- **Errors:** wrap with context (`fmt.Errorf("save meal: %w", err)`), compare with `errors.Is/As`. Domain errors are sentinel values or types in the service package; handlers map them to status codes. Never return a raw database error message to the client.
- **API errors** use one shape: `{"error": "snake_code", "message": "human sentence"}` (see `httpapi.writeError`).
- **Context:** every request-scoped call takes `ctx context.Context` first; no `context.Background()` inside a request path.
- **SQL:** parameterised queries only (`$1`), never string-built SQL with user input. Use `pgx.CollectRows` and friends; close rows. Multi-statement writes run in one transaction.
- **Time:** store `timestamptz`; compute "today" in the user's timezone with `time.LoadLocation`. Tests pin the clock through an injected `now func() time.Time`, never `time.Sleep`.
- **Numbers:** kcal are `int`; grams are integer tenths (`ProteinDg int // 12.5 g = 125`) or `numeric` in SQL. No `float64` for stored totals.
- **Config:** read once in `internal/config` from env vars; pass values down. No `os.Getenv` elsewhere.
- **Logging:** `log/slog`, structured. Never log passwords, tokens, cookies, emails in full, photos or AI request bodies.
- `golangci-lint` must pass. A `//nolint` needs the linter name and a reason.

## 3. Database
- Migrations: `internal/database/migrations/NNNN_description.sql`, next free number, applied in order at startup. **Never edit a merged migration.**
- Every table has a primary key; foreign keys are declared, with `ON DELETE` chosen on purpose. Add indexes for the queries you write.
- IDs: client-generated UUIDs where the spec says so (meals), otherwise `bigint generated always as identity` or UUIDs; be consistent within a feature.
- Secrets at rest: passwords hashed with argon2id or scrypt; session tokens stored hashed.

## 4. Web (React + TypeScript)
- TypeScript `strict`; no `any`, no `@ts-ignore` without a reason.
- Function components and hooks. State stays local until two screens need it.
- All API calls go through `src/api.ts` (or `src/api/*.ts`), relative `/api/...` paths, typed responses.
- Pure logic (totals, applying question adjustments, slot by time of day) lives in plain `.ts` modules with Vitest tests, not inside components.
- Mobile-first, calm and clean. Tap targets ≥ 44 px. Desktop widths must still work (a centred column is fine): nothing overflows or stretches at 1280 px. Over-target values are shown **neutrally**: never red, never "you failed".
- Visual design follows `docs/design.md`: use its tokens (CSS custom properties in `src/index.css`) and building blocks, never raw colours, sizes or radii.
- Accessibility: real `<button>`s and `<label>`s, visible focus, text alternatives for icons.
- UI copy is English; food names may be Indonesian and must display as returned.
- `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass.

## 5. Testing
- **Tests first**, at these seams:
  - Backend: through HTTP (`httptest.NewServer(httpapi.New(...))`) against **real Postgres** via `testdb.New(t)`. Do not mock the database or repositories.
  - The only fakes are the Claude client and the YouTube title lookup, and they replay **recorded real responses** (Claude's from `testdata/ai-fixtures/`).
  - Table-driven tests for calculations (targets, adjustments), with worked examples written as literal numbers, not the formula recomputed in the test.
  - Frontend: Vitest + Testing Library for logic and key screens.
- A bug fix starts with a failing test that shows the bug.
- No real network calls in tests, no `time.Sleep`, no test order dependence.

## 6. Security and privacy
- The repo is public. **No secrets, keys, tokens, real emails or meal photos** in code, tests, fixtures, logs or PR text.
- Photos live in memory only and are discarded after the single AI call. Only the meal's thumbnail is kept: at most 480 px, JPEG, re-encoded from the pixels so no EXIF or GPS metadata survives, served only to its owner (spec section 5). Never log it.
- All `/api/*` routes except auth and health require a session.
- Cookies: `HttpOnly`, `Secure`, `SameSite=Lax`.
- Validate every input at the handler (sizes, ranges, enums). Cap request body sizes (photos included).

## 7. Commits and PRs
- Conventional Commits, enforced by `.githooks/commit-msg`. **No `Co-Authored-By` lines.**
- One ticket per PR. PR body: summary, how it was tested, `Closes #N`, Follow-ups (if any).
- `make check` passes locally before the PR is opened.
