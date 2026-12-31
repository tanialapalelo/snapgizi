#!/usr/bin/env bash
# Checks the commits HEAD_REF has on top of BASE before they are pushed: there
# is at least one, every message passes the commit-msg hook (Conventional
# Commits, no Co-Authored-By), and no file changed that configures the factory,
# git hooks or Claude Code. CLAUDE.md may change (tickets keep it up to date);
# the maintainer reads it in the PR. Run it from a checkout of main, so the
# agent cannot have edited this script or the hook.
set -euo pipefail
base="$1"
head="$2"

count=$(git rev-list --count "$base..$head")
if (( count == 0 )); then
  echo "::error::The agent made no commits."
  exit 1
fi

# Three dots: only what the agent changed, also when main moved on meanwhile.
changed=$(git diff --name-only --no-renames "$base...$head" -- .github .githooks .mcp.json ':(glob)**/.claude/**' ':(glob)**/.mcp.json')
if [[ -n "$changed" ]]; then
  echo "::error::Agents may not change .github/, .githooks/, .claude/ or .mcp.json. Files: ${changed//$'\n'/, }"
  exit 1
fi

msg=$(mktemp)
for sha in $(git rev-list "$base..$head"); do
  git log -1 --format=%B "$sha" > "$msg"
  if ! .githooks/commit-msg "$msg"; then
    echo "::error::Commit $sha has a message the commit-msg hook rejects."
    exit 1
  fi
done

echo "$count commit(s) OK:"
git log --oneline "$base..$head"
