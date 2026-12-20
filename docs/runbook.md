# Deploy runbook

Every command below is run **by the maintainer**, on the VPS (or their own machine where noted). Agents never touch the server, DNS or secrets. No secret appears in this file: real values go in `stack.env` and `backup.conf` on the server, which are never committed. Replace anything in `<angle brackets>`.

Files used (all in the repo): `deploy/docker-compose.prod.yml`, `deploy/stack.env.example`, `deploy/nginx.conf`, `deploy/baseline-check.sh`, `deploy/backup.sh`, `deploy/restore-drill.sh`.

## 0. One-time: image publishing
The GHCR publish workflow is added by the maintainer (it lives in `.github/`, which agents cannot edit). It pushes `ghcr.io/tanialapalelo/snapgizi:latest` and `:<git sha>` on every merge to `main`. In GitHub, make the package public, or `docker login ghcr.io` on the VPS with a read-only token.

## 1. Prepare the server folder
```bash
sudo mkdir -p /srv/snapgizi /etc/snapgizi
sudo chown "$USER" /srv/snapgizi
cd /srv/snapgizi
# copy deploy/docker-compose.prod.yml and deploy/stack.env.example here, then:
cp stack.env.example stack.env
chmod 600 stack.env
$EDITOR stack.env     # set POSTGRES_PASSWORD (long, random) and ALLOWED_EMAILS
```

## 2. Baseline check (before)
List the *other* sites on this server in `sites.txt` (one URL per line), then:
```bash
./baseline-check.sh sites.txt > before.txt
```

## 3. DNS
In Cloudflare, add an `A` (or `AAAA`) record for `snapgizi` → the VPS address, proxied (orange cloud). SSL/TLS mode: Full (or stricter, matching your other sites).

## 4. nginx block
```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/snapgizi
sudo ln -s /etc/nginx/sites-available/snapgizi /etc/nginx/sites-enabled/snapgizi
sudo nginx -t && sudo systemctl reload nginx
```
The block proxies to `127.0.0.1:18090`, the loopback port in `docker-compose.prod.yml`. If that port is taken on your server, change it in both files.

## 5. First deploy
```bash
cd /srv/snapgizi
docker compose -f docker-compose.prod.yml --env-file stack.env pull
docker compose -f docker-compose.prod.yml --env-file stack.env up -d --wait
```
To deploy a specific build instead of `latest`: `SNAPGIZI_TAG=<git sha> docker compose ... up -d --wait`. Later deploys are the same two commands. To roll back, deploy the previous tag.

## 6. Health check
```bash
curl -fsS http://127.0.0.1:18090/api/health
curl -fsS https://snapgizi.madebytl.com/api/health
```
Both must return `{"status":"ok",...}` with the database reachable.

## 7. Baseline check (after)
```bash
./baseline-check.sh sites.txt > after.txt
diff before.txt after.txt && echo "baseline identical"
```
It must print `baseline identical`. Any difference means stop and undo the nginx change (`sudo rm /etc/nginx/sites-enabled/snapgizi && sudo nginx -t && sudo systemctl reload nginx`).

## 8. Install on Android
On the phone, open `https://snapgizi.madebytl.com` in Chrome → menu → **Add to Home screen** (or **Install app**). It opens full-screen with the Snapgizi icon.

## 9. Nightly backup to R2
One-time, on the VPS: install the AWS CLI (R2 speaks S3), create an R2 bucket and an R2 API token in Cloudflare, then write the settings file (values are yours, never committed):
```bash
sudo install -m 600 -o "$USER" /dev/null /etc/snapgizi/backup.conf
$EDITOR /etc/snapgizi/backup.conf
```
```
R2_BUCKET=<bucket>
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
AWS_ACCESS_KEY_ID=<r2 token key id>
AWS_SECRET_ACCESS_KEY=<r2 token secret>
KEEP_DAYS=14
```
Try it once by hand, then schedule it:
```bash
/srv/snapgizi/backup.sh
( crontab -l 2>/dev/null; echo '15 2 * * * /srv/snapgizi/backup.sh >> /var/log/snapgizi-backup.log 2>&1' ) | crontab -
```
(Copy `deploy/backup.sh` and `deploy/restore-drill.sh` into `/srv/snapgizi/` first.) Dumps are `pg_dump --format=custom` files under `snapgizi/` in the bucket; ones older than `KEEP_DAYS` are removed.

## 10. Restore drill
Run this after the first backup, and now and then afterwards. It restores into a scratch database that is dropped at the end; the live database is never touched.
```bash
cd /srv/snapgizi
aws s3 cp "s3://<bucket>/snapgizi/<latest dump>" ./latest.dump --endpoint-url "https://<account-id>.r2.cloudflarestorage.com"
./restore-drill.sh ./latest.dump
rm ./latest.dump
```
Success prints `restore drill ok: N tables, M migrations; scratch database dropped`. (Source the credentials first: `set -a; . /etc/snapgizi/backup.conf; set +a`.)

### Real restore (disaster only)
Stop the app, `docker compose ... exec -T db pg_restore -U snapgizi -d snapgizi --clean --if-exists < latest.dump`, start the app.
