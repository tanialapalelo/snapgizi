#!/usr/bin/env bash
# Restore drill: load a dump into a SCRATCH database, check it, drop it.
# It never touches the live "snapgizi" database.
#
#   ./restore-drill.sh path/to/snapgizi-<stamp>.dump
#
# By default psql/pg_restore run inside the production db container
# (docker compose ... exec -T db). Set DB_EXEC to "" to use psql/pg_restore on
# this machine instead (standard PG* variables apply), or to any other prefix.
set -euo pipefail

dump="${1:?usage: restore-drill.sh <dump-file>}"
[ -s "$dump" ] || { echo "no such dump: $dump" >&2; exit 1; }

compose_dir="${COMPOSE_DIR:-/srv/snapgizi}"
exec_prefix="${DB_EXEC-docker compose -f $compose_dir/docker-compose.prod.yml --env-file $compose_dir/stack.env exec -T db}"
user="${PGUSER:-snapgizi}"
scratch="snapgizi_restore_drill_$$"

# shellcheck disable=SC2086 # the prefix is meant to split into words
run() { $exec_prefix "$@"; }
sql() { run psql -U "$user" -d "$1" -qAt -v ON_ERROR_STOP=1 -c "$2"; }

cleanup() { sql postgres "DROP DATABASE IF EXISTS \"$scratch\"" >/dev/null 2>&1 || true; }
trap cleanup EXIT

sql postgres "CREATE DATABASE \"$scratch\""
run pg_restore -U "$user" -d "$scratch" --no-owner --exit-on-error < "$dump"

tables="$(sql "$scratch" "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
migrations="$(sql "$scratch" "SELECT count(*) FROM schema_migrations")"
[ "$tables" -gt 0 ] || { echo "restore drill FAILED: no tables restored" >&2; exit 1; }
echo "restore drill ok: $tables tables, $migrations migrations; scratch database dropped"
