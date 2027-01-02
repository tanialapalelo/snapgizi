# Snapgizi

Snap a meal, get calories and protein. A photo-first calorie and protein tracker PWA, built by a small AI agent factory (Developer, QA and Reviewer agents on GitHub Actions) and reviewed and merged by a human, every time.

- **Stack:** Go (stdlib HTTP, pgx) serving an embedded Vite + React + TypeScript app · Postgres 17 · one Docker image.
- **Spec:** [`docs/spec-v1.md`](docs/spec-v1.md) · **Standards:** [`docs/standards.md`](docs/standards.md) · **How the factory works:** [`docs/agents/factory.md`](docs/agents/factory.md)

## Run it locally
Needs Go 1.26, Node 24 + pnpm 10, Docker.

```bash
git config core.hooksPath .githooks   # Conventional Commits, no Co-Authored-By
git config commit.template .gitmessage
make db       # Postgres on 127.0.0.1:5432
make check    # what CI runs
make run      # http://127.0.0.1:8080
```

Status: early development, invite-only. Not open for sign-ups.

## Self-hosting
The image is the whole app. Build it with `docker build -t snapgizi .` (CI also publishes one to GHCR on every merge). Run it next to Postgres 17 with these environment variables: `DATABASE_URL`, `PORT`, `ALLOWED_EMAILS` (comma-separated emails that may sign up) and `TRUST_PROXY=true` when it sits behind a reverse proxy. Put any HTTPS reverse proxy in front. `docker-compose.yml` shows a working local stack. There are no secrets in this repo, so set yours in the environment, never in git.

Back the database up every night: [`docs/backup.md`](docs/backup.md) has the script, the restore steps and how to follow the AI cost.

## License
MIT, see [`LICENSE`](LICENSE).
