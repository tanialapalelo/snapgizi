#!/usr/bin/env bash
# Posts the Reviewer agent's two-axis review on the PR.
# Needs: OUT, PR, ISSUE, GH_REPO, RUN_URL, MODEL, GH_TOKEN (PR write).
set -euo pipefail

body=$(mktemp)
verdict=$(printf '%s' "${OUT:-}" | jq -r '.verdict // "error"' 2>/dev/null || echo error)

if [[ "$verdict" != pass && "$verdict" != fail ]]; then
  printf '### Review: no result\n\nThe Reviewer agent did not return a verdict. See the [run](%s).\n' "$RUN_URL" > "$body"
  gh pr comment "$PR" --body-file "$body"
  exit 1
fi

{
  if [[ "$verdict" == pass ]]; then echo "### Review: pass"; else echo "### Review: changes needed"; fi
  echo
  jq -r '.summary' <<<"$OUT"
  echo
  echo "#### Standards"
  echo
  jq -r '.standards_markdown' <<<"$OUT"
  echo
  echo "#### Spec (ticket #$ISSUE)"
  echo
  jq -r '.spec_markdown' <<<"$OUT"
  echo
  printf -- '---\n_Reviewer agent · %s · two-axis code-review · [run](%s)_\n' "$MODEL" "$RUN_URL"
} > "$body"

gh pr comment "$PR" --body-file "$body"
