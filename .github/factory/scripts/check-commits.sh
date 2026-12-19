#!/usr/bin/env bash
# Checks the commits an agent made on top of BASE before they are pushed:
# there is at least one, every message passes the commit-msg hook (Conventional
# Commits, no Co-Authored-By), and nothing under .github/ changed.
set -euo pipefail
base="$1"

count=$(git rev-list --count "$base..HEAD")
if (( count == 0 )); then
  echo "::error::The agent made no commits."
  exit 1
fi

if changed=$(git diff --name-only "$base..HEAD" | grep -E '^\.github/'); then
  echo "::error::Agents may not change .github/ (workflows, factory prompts). Files: $changed"
  exit 1
fi

msg=$(mktemp)
for sha in $(git rev-list "$base..HEAD"); do
  git log -1 --format=%B "$sha" > "$msg"
  if ! .githooks/commit-msg "$msg"; then
    echo "::error::Commit $sha has a message the commit-msg hook rejects."
    exit 1
  fi
done

if [[ -n "$(git status --porcelain)" ]]; then
  echo "::warning::The agent left uncommitted changes; they are not pushed:"
  git status --short
fi

echo "$count commit(s) OK:"
git log --oneline "$base..HEAD"
