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

# Module imports leave out the .ts/.tsx extension, so Workouts.tsx next to
# workouts.ts clashes too: compare the paths with the extension removed.
stems=$(git ls-files | grep -E '\.tsx?$' | sed -E 's/\.tsx?$//' | sort -u)
stem_clashes=$(printf '%s\n' "$stems" | sort -f | uniq -di)
if [ -n "$stem_clashes" ]; then
  echo "TypeScript files that differ only in case, ignoring the extension (rename one of each pair):" >&2
  git ls-files | grep -E '\.tsx?$' | grep -iE "^($(printf '%s' "$stem_clashes" | sed 's/[][\.*^$+?(){}|]/\\&/g' | paste -sd'|'))\.tsx?$" >&2
  exit 1
fi
