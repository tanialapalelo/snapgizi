#!/usr/bin/env bash
# Nightly backup: pg_dump the database and upload it to Cloudflare R2.
# Run by cron on the VPS as the maintainer. Settings come from the file named
# by BACKUP_CONF (default /etc/snapgizi/backup.conf, chmod 600, never in git):
#   R2_BUCKET=...  R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com
#   AWS_ACCESS_KEY_ID=...  AWS_SECRET_ACCESS_KEY=...   (an R2 token)
#   KEEP_DAYS=14   (optional)
set -euo pipefail

conf="${BACKUP_CONF:-/etc/snapgizi/backup.conf}"
set -a
# shellcheck source=/dev/null
. "$conf"
set +a
: "${R2_BUCKET:?}" "${R2_ENDPOINT:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"

compose_dir="${COMPOSE_DIR:-/srv/snapgizi}"
keep_days="${KEEP_DAYS:-14}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$(mktemp -d)/snapgizi-${stamp}.dump"
trap 'rm -rf "$(dirname "$file")"' EXIT

# custom format: compressed, and pg_restore can restore it into any database
docker compose -f "$compose_dir/docker-compose.prod.yml" --env-file "$compose_dir/stack.env" \
  exec -T db pg_dump -U snapgizi -d snapgizi --format=custom > "$file"
[ -s "$file" ] || { echo "backup is empty" >&2; exit 1; }

aws s3 cp "$file" "s3://${R2_BUCKET}/snapgizi/$(basename "$file")" --endpoint-url "$R2_ENDPOINT" --only-show-errors

# drop dumps older than KEEP_DAYS (names sort by date)
cutoff="$(date -u -d "-${keep_days} days" +%Y%m%dT%H%M%SZ)"
aws s3 ls "s3://${R2_BUCKET}/snapgizi/" --endpoint-url "$R2_ENDPOINT" | awk '{print $4}' | while read -r name; do
  case "$name" in
    snapgizi-*.dump) [ "${name#snapgizi-}" \< "${cutoff}.dump" ] &&
      aws s3 rm "s3://${R2_BUCKET}/snapgizi/${name}" --endpoint-url "$R2_ENDPOINT" --only-show-errors ;;
  esac
done
echo "backup ok: $(basename "$file")"
