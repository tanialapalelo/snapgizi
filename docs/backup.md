# Backup and restore

`scripts/backup.sh` writes one compressed dump of the whole database, checks that it can be read back, and then removes dumps older than `KEEP_DAYS`. If anything fails it exits with an error and removes nothing.

A dump holds everything: emails, password hashes, meals, photos and weights. Keep it as private as the server, and never in git.

## Every night

Try it once by hand on the server (`docker ps` shows the name of the Postgres container):

```sh
BACKUP_DIR=$HOME/backups DB_CONTAINER=snapgizi-db-1 ./scripts/backup.sh
```

Then add it to `crontab -e`, here at 02:30 server time:

```cron
30 2 * * * BACKUP_DIR=$HOME/backups DB_CONTAINER=snapgizi-db-1 $HOME/snapgizi/scripts/backup.sh >>$HOME/backup.log 2>&1
```

## A second place

A dump on the same server is lost with the server. Set up [rclone](https://rclone.org) with a private bucket, and add `RCLONE_REMOTE=r2:my-bucket/snapgizi` to the line above. Old copies there are not removed by the script: set an expiry of 30 days on the bucket.

## Restore

Practise this once. It restores into a new database, next to the one in use, so nothing is overwritten:

```sh
docker exec snapgizi-db-1 createdb -U snapgizi snapgizi_restore
docker exec -i snapgizi-db-1 pg_restore -U snapgizi -d snapgizi_restore --no-owner --exit-on-error < backups/snapgizi-20270102T023000Z.dump
docker exec snapgizi-db-1 psql -U snapgizi -d snapgizi_restore -c 'SELECT count(*), max(eaten_at) FROM meals'
```

When the numbers look right, point the app's `DATABASE_URL` at `snapgizi_restore` and restart it. Keep the old database until the app has run well for some days. After a practice, remove the copy with `docker exec snapgizi-db-1 dropdb -U snapgizi snapgizi_restore`.

# What the AI costs

Each AI call writes one line to the app's log: the feature (`scan`, `describe` or `workout`), the model and the tokens, never what was asked or answered.

```sh
docker logs snapgizi-app-1 2>&1 | grep '"ai call"'
```
