#!/usr/bin/env bash
# Posts the QA agent's report on the PR. Screenshots are pushed to the
# qa-screenshots branch (never merged, never built) so they show inline.
# Needs: OUT, PR, GH_REPO, RUN_URL, MODEL, GH_TOKEN (contents + PR write).
set -euo pipefail

body=$(mktemp)
verdict=$(printf '%s' "${OUT:-}" | jq -r '.verdict // "error"' 2>/dev/null || echo error)

if [[ "$verdict" != pass && "$verdict" != fail ]]; then
  printf '### QA: no result\n\nThe QA agent did not return a verdict. See the [run](%s).\n' "$RUN_URL" > "$body"
  gh pr comment "$PR" --body-file "$body"
  exit 1
fi

ensure_branch() {
  if gh api "repos/$GH_REPO/branches/qa-screenshots" > /dev/null 2>&1; then
    return
  fi
  local tree commit
  tree=$(jq -n '{tree: [{path: "README.md", mode: "100644", type: "blob",
           content: "Screenshots posted by the QA agent on pull requests.\nNot code: never merge this branch.\n"}]}' |
    gh api -X POST "repos/$GH_REPO/git/trees" --input - --jq .sha)
  commit=$(jq -n --arg t "$tree" '{message: "chore(qa): start the qa-screenshots branch", tree: $t, parents: []}' |
    gh api -X POST "repos/$GH_REPO/git/commits" --input - --jq .sha)
  gh api -X POST "repos/$GH_REPO/git/refs" -f ref=refs/heads/qa-screenshots -f sha="$commit" > /dev/null
}

{
  if [[ "$verdict" == pass ]]; then echo "### QA: pass"; else echo "### QA: fail"; fi
  echo
  jq -r '.report_markdown' <<<"$OUT"
  echo
} > "$body"

shots=$(jq -r '.screenshots[]? | [.file, (.caption | gsub("[\r\n]+"; " "))] | @tsv' <<<"$OUT")
if [[ -n "$shots" ]]; then
  ensure_branch
  echo "#### Screenshots" >> "$body"
  echo >> "$body"
  while IFS=$'\t' read -r file caption; do
    name=$(basename "$file")
    src="qa-artifacts/$name"
    if ! [[ "$name" =~ ^[A-Za-z0-9._-]+\.(png|jpe?g)$ ]] || [[ ! -f "$src" ]]; then
      echo "::warning::skipping screenshot $file"
      continue
    fi
    dest="pr-$PR/run-$GITHUB_RUN_ID/$name"
    req=$(mktemp)
    jq -n --rawfile c <(base64 -w0 "$src") --arg m "chore(qa): screenshot for #$PR" \
      '{message: $m, branch: "qa-screenshots", content: $c}' > "$req"
    gh api -X PUT "repos/$GH_REPO/contents/$dest" --input "$req" > /dev/null
    printf '**%s**\n\n![%s](https://raw.githubusercontent.com/%s/qa-screenshots/%s)\n\n' \
      "$caption" "$caption" "$GH_REPO" "$dest" >> "$body"
  done <<<"$shots"
fi

printf -- '---\n_QA agent · %s · recorded AI fixtures, no API calls · [run](%s)_\n' "$MODEL" "$RUN_URL" >> "$body"
gh pr comment "$PR" --body-file "$body"
