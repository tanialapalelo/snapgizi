#!/usr/bin/env bash
# Packs the commits an agent made on top of BASE into agent-out/commits.bundle,
# for the job that checks and pushes them. This runs on the agent's machine, so
# nothing here is trusted: the checks are in check-commits.sh, in that next job.
set -euo pipefail
base="$1"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "::warning::The agent left uncommitted changes; they are not pushed:"
  git status --short
fi
if [[ "$(git rev-list --count "$base..HEAD")" == 0 ]]; then
  echo "::error::The agent made no commits."
  exit 1
fi
mkdir -p "$RUNNER_TEMP/agent-out"
git bundle create "$RUNNER_TEMP/agent-out/commits.bundle" "$base..HEAD"
