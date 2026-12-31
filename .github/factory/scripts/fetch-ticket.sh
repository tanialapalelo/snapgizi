#!/usr/bin/env bash
# Writes .factory/issue.json: the ticket an agent works from. The repo is
# public, so anyone can write on an issue; only the maintainer and
# collaborators may instruct an agent. A ticket somebody else wrote stops the
# run, and comments by anybody else are left out.
# Needs: ISSUE, GH_REPO, GH_TOKEN (issues read).
set -euo pipefail

trusted='["OWNER","MEMBER","COLLABORATOR"]'
issue=$(gh api "repos/$GH_REPO/issues/$ISSUE")
if ! jq -e --argjson ok "$trusted" '.author_association | IN($ok[])' <<<"$issue" >/dev/null; then
  echo "::error::Issue #$ISSUE was written by someone without write access. Copy what is needed into a ticket of your own and start that one."
  exit 1
fi

mkdir -p .factory
gh api --paginate --slurp "repos/$GH_REPO/issues/$ISSUE/comments?per_page=100" |
  jq --argjson ok "$trusted" --argjson issue "$issue" '
    [add // [] | .[]] as $all
    | [$all[] | select(.author_association | IN($ok[]))] as $kept
    | ($issue | {number, title, body, labels: [.labels[].name]})
      + {comments: [$kept[] | {author: .user.login, created_at, body}],
         comments_left_out: (($all | length) - ($kept | length))}' > .factory/issue.json
jq -r '"ticket #\(.number): \(.comments | length) comment(s), \(.comments_left_out) left out"' .factory/issue.json
