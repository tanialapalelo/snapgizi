#!/usr/bin/env bash
# Saves one compressed dump of the database and removes old ones.
# How to schedule, copy and restore it: docs/backup.md
#
#   BACKUP_DIR     where the dumps go (required)
#   DB_CONTAINER   the Postgres container; without it pg_dump runs here and
#                  reads the usual PGHOST, PGPORT and PGPASSWORD
#   DB_USER, DB_NAME   default: snapgizi
#   KEEP_DAYS      dumps older than this are removed (default 14)
#   RCLONE_REMOTE  optional second place, e.g. r2:my-bucket/snapgizi
set -euo pipefail
umask 077 # the dumps hold personal data: only this user may read them

: "${BACKUP_DIR:?set BACKUP_DIR to the folder for the dumps}"
DB_USER=${DB_USER:-snapgizi}
DB_NAME=${DB_NAME:-snapgizi}
KEEP_DAYS=${KEEP_DAYS:-14}
if ! [[ $KEEP_DAYS =~ ^[1-9][0-9]*$ ]]; then
  echo "KEEP_DAYS must be a whole number of days, 1 or more" >&2
  exit 1
fi

in_db() {
  if [ -n "${DB_CONTAINER:-}" ]; then
    docker exec -i "$DB_CONTAINER" "$@"
  else
    "$@"
  fi
}

mkdir -p "$BACKUP_DIR"
name="snapgizi-$(date -u +%Y%m%dT%H%M%SZ).dump"
part="$BACKUP_DIR/.$name.part"
trap 'rm -f "$part"' EXIT

in_db pg_dump -U "$DB_USER" -d "$DB_NAME" --format=custom --no-owner >"$part"
# Read all of it back: one that was cut off or has no meals is not a backup.
# (no grep -q: leaving the pipe early would fail pg_restore)
in_db pg_restore --file=- <"$part" | grep '^COPY public\.meals ' >/dev/null || {
  echo "the dump cannot be read back; nothing was replaced" >&2
  exit 1
}
mv "$part" "$BACKUP_DIR/$name"

if [ -n "${RCLONE_REMOTE:-}" ]; then
  rclone copyto "$BACKUP_DIR/$name" "$RCLONE_REMOTE/$name"
fi

# Only after a good dump, and only files this script made.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'snapgizi-*.dump' -mtime "+$((KEEP_DAYS - 1))" -delete
echo "saved $BACKUP_DIR/$name ($(du -h "$BACKUP_DIR/$name" | cut -f1))"
