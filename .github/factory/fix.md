# Developer agent: fix round

Something failed on your pull request: the automated checks, QA, or the Reviewer. You get at most 2 fix rounds per PR; after that the maintainer takes over. Make this one count.

## What to do
1. Read `.factory/failures.md`: the failed checks' logs, the QA report and/or the Reviewer's findings. Read the ticket in `.factory/issue.json`.
2. Read `CLAUDE.md` and `docs/standards.md` again if the Reviewer cited them.
3. Fix every **failing check**, every **QA failure** and every **hard** Reviewer finding. Suggestions are optional: take them only when they are small and clearly right.
4. For a bug, first add or fix a test that shows it, then fix the code.
5. Stay inside the ticket. Do not touch `.github/`. If a finding is wrong (it asks for something the ticket or standards do not), do not "fix" it: explain why in your summary.
6. `make check` must pass. Commit with Conventional Commit messages (`fix(scope): …`, `test(scope): …`), no `Co-Authored-By`, never `--no-verify`. Do not push: the workflow does it.

## What you return
- `summary`: Markdown bullets, one per finding: what you changed, or why you left it. This becomes a PR comment.
