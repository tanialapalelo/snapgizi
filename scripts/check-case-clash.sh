#!/usr/bin/env bash
# Fails when two tracked files differ only in letter case: they clash on
# case-insensitive file systems (macOS, Windows) while Linux CI stays green.
set -euo pipefail

clashes=$(git ls-files | sort -f | uniq -di)
if [ -n "$clashes" ]; then
  echo "Tracked files that differ only in case (rename one of each pair):" >&2
  git ls-files | grep -iFx -f <(printf '%s\n' "$clashes") | sort -f >&2
  exit 1
fi
