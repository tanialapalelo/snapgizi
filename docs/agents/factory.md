# The software factory

Three agents build Snapgizi on GitHub Actions. Tania starts every run, reviews every PR, merges, and deploys. Agents never merge, deploy, hold secrets or reach the VPS.

```
Tania adds `ready-for-agent` to an issue   (or comments `/develop`)
        │
        ▼
factory-develop.yml ── Developer agent: tests first, commits on agent/issue-N-rRUN
        │               workflow checks commits, pushes + opens PR with the GitHub App token
        ▼
ci.yml ── go vet · golangci-lint · go test (real Postgres) · web typecheck/lint/Vitest/build
        │  · docker build + smoke · gitleaks
        ▼  (agent PRs only) factory-pr.yml
   checks green ──► QA agent (compose + recorded AI fixtures + headless Chrome) ─► PR comment + screenshots
                └─► Reviewer agent (two-axis code-review: standards + ticket)     ─► PR comment
   anything red ──► fix round 1 → CI again → … → fix round 2 → CI again
                    still red after round 2 ──► label `needs-tania`, factory stops on this PR
        ▼
Tania reads the comments, merges (or not)
```

## Workflows
| File | Trigger | What it does |
|---|---|---|
| `.github/workflows/ci.yml` | every PR and push to `main` | all automated checks; on an agent PR, calls `factory-pr.yml` at the end |
| `.github/workflows/factory-develop.yml` | label `ready-for-agent` on an issue; or a `/develop` comment from someone with write access | Developer agent → PR |
| `.github/workflows/factory-pr.yml` | called by `ci.yml` | gate → QA + Reviewer → fix round or stop |
| `.github/factory/*.md` | | the agents' role instructions |
| `.github/factory/scripts/*.sh` | | the deterministic parts: reading verdicts, posting comments, checking commits |

## Brakes
- **Tania starts every run.** Only the label or a `/develop` comment from a user with write access starts the Developer. No scheduled runs (the Claude token is Tania's own seat; see Status in the vault).
- **One ticket at a time.** The Developer refuses to start while any `agent/*` PR is open, and runs are serialized (`concurrency: factory-developer`).
- **At most 2 automatic fix rounds per PR** (labels `fix-round-1`, `fix-round-2`). Then `needs-tania` and the factory ignores the PR. To restart: remove `needs-tania` and the `fix-round-*` labels, then push.
- **Agents can't write code to GitHub themselves.** Claude always runs with a *read-only* App token. Only workflow steps push, after `scripts/check-commits.sh` passes (Conventional Commits, no Co-Authored-By, nothing under `.github/`).
- **Agents can't change the factory.** Changes under `.github/` are refused, and the App has no `workflows` permission. If a ticket needs a workflow change, the Developer writes it in the PR body for Tania.
- **Model:** Sonnet. Opus when the ticket has the label `hard`.
- Timeouts: Developer 60 min, QA 30, Reviewer 30, fix round 60.

## Labels
| Label | Who adds it | Meaning |
|---|---|---|
| `ready-for-agent` | Tania only | start the Developer on this issue |
| `hard` | Tania only | use Opus for this ticket |
| `agent-pr` | Developer workflow | PR opened by the factory |
| `fix-round-1`, `fix-round-2` | fix loop | automatic fix rounds used on this PR |
| `needs-tania` | fix loop | factory stopped; over to Tania |

## Settings the workflows need (Tania sets these; agents never see the values)
| Name | Kind | What |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Actions secret | from `claude setup-token` on Tania's own Team seat |
| `FACTORY_APP_PRIVATE_KEY` | Actions secret | private key (`.pem` contents) of the factory GitHub App |
| `FACTORY_APP_CLIENT_ID` | Actions **variable** | the App's Client ID (not secret) |

The GitHub App (e.g. `snapgizi-factory`), installed on this repo only, with repository permissions: **Contents: read & write**, **Pull requests: read & write**, **Issues: read & write**, Metadata: read. No `Workflows` permission, no webhook, no other events. PRs and pushes made with its token start other workflows; ones made with `GITHUB_TOKEN` do not, which is why it exists.

## QA screenshots
QA pushes its screenshots to the `qa-screenshots` branch (`pr-N/run-ID/*.png`) so they render inline in the PR comment. That branch is never merged or built; delete it whenever it gets big. The same files are kept as a run artifact for 30 days.

## When something goes wrong
- The Developer posts on the issue whether it opened a PR, stopped, or was blocked (`BLOCKED:`), with a link to the run.
- Every agent comment links its run. The Actions tab shows each step; Claude's full transcript is not printed (it could contain secrets).
