#!/usr/bin/env bash
# Reads an agent's structured output ($OUT) and sets two step outputs:
#   verdict  pass | fail | error (error = no usable output)
#   report   the output as compact JSON (for the fix round)
set -euo pipefail
kind="$1"

verdict=error
report='{}'
if [[ -n "${OUT:-}" ]] && jq -e . >/dev/null 2>&1 <<<"$OUT"; then
  v=$(jq -r '.verdict // empty' <<<"$OUT")
  if [[ "$v" == pass || "$v" == fail ]]; then
    verdict="$v"
    report=$(jq -c . <<<"$OUT")
  fi
fi

delim="EOF_$(openssl rand -hex 8)"
{
  echo "verdict=$verdict"
  echo "report<<$delim"
  echo "$report"
  echo "$delim"
} >> "$GITHUB_OUTPUT"
echo "$kind verdict: $verdict"
