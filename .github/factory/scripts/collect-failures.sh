#!/usr/bin/env bash
# Writes .factory/failures.md (everything that failed on this run) and
# .factory/issue.json (the ticket) for a fix round.
# Needs: PR, ISSUE, GH_REPO, GITHUB_RUN_ID, CHECKS_PASSED, QA_VERDICT,
# QA_REPORT, REVIEW_VERDICT, REVIEW_REPORT, GH_TOKEN (actions + issues read).
set -euo pipefail
mkdir -p .factory

gh issue view "$ISSUE" --json number,title,body,labels,comments > .factory/issue.json

{
  echo "# What failed on PR #$PR"
  echo

  if [[ "$CHECKS_PASSED" != "true" ]]; then
    echo "## Automated checks failed"
    echo
    echo "Reproduce locally with \`make check\` (and \`docker build .\` for the image)."
    echo
    gh api --paginate "repos/$GH_REPO/actions/runs/$GITHUB_RUN_ID/jobs" \
      --jq '.jobs[] | select(.conclusion == "failure") | "\(.id)\t\(.name)"' |
      while IFS=$'\t' read -r id name; do
        echo "### $name (last 150 log lines)"
        echo
        echo '```'
        gh api "repos/$GH_REPO/actions/jobs/$id/logs" 2>/dev/null | tail -n 150 | sed -E 's/^[0-9T:.-]+Z //' || echo "(log not available)"
        echo '```'
        echo
      done
  fi

  if [[ "${QA_VERDICT:-}" == "fail" ]]; then
    echo "## QA failed"
    echo
    jq -r '.report_markdown' <<<"$QA_REPORT"
    echo
  fi

  if [[ "${REVIEW_VERDICT:-}" == "fail" ]]; then
    echo "## The Reviewer asked for changes"
    echo
    jq -r '.summary, "", "### Standards", "", .standards_markdown, "", "### Spec", "", .spec_markdown' <<<"$REVIEW_REPORT"
    echo
  fi
} > .factory/failures.md

wc -l .factory/failures.md
