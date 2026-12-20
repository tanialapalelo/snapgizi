#!/usr/bin/env bash
# Baseline check: record how the OTHER sites on this server answer, so you can
# prove a deploy or nginx change did not disturb them. Run it before and after;
# the two outputs must be identical.
#
#   ./baseline-check.sh sites.txt > before.txt   # one URL per line (your other sites)
#   ...deploy...
#   ./baseline-check.sh sites.txt > after.txt
#   diff before.txt after.txt && echo "baseline identical"
#
# Each line is "<url> <http status> <final url>"; it also records nginx's
# config test result. Volatile things (timings, dates) are left out.
set -uo pipefail

list="${1:?usage: baseline-check.sh <file with one URL per line>}"
while read -r url; do
  [ -z "$url" ] && continue
  case "$url" in \#*) continue ;; esac
  out="$(curl -sS -o /dev/null -L --max-time 15 -w '%{http_code} %{url_effective}' "$url" 2>&1)" || out="error"
  echo "$url $out"
done < "$list"
if sudo nginx -t >/dev/null 2>&1; then echo "nginx -t ok"; else echo "nginx -t FAILED"; fi
