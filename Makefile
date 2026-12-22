# Run `make check` before every commit: it is what CI runs.
.PHONY: check case-check go-check web-check web db test lint run up qa-up down

check: case-check go-check web-check

case-check:
	./scripts/check-case-clash.sh

go-check: lint test
	go vet ./...

lint:
	golangci-lint run ./...

test:
	go test -race ./...

web-check:
	cd web && pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm test

web:
	cd web && pnpm install --frozen-lockfile && pnpm build

db:
	docker compose up -d --wait db

run: web db
	DATABASE_URL=postgres://snapgizi:snapgizi-dev@localhost:5432/snapgizi?sslmode=disable go run ./cmd/server

up:
	docker compose up -d --build --wait

qa-up:
	docker compose -f docker-compose.yml -f docker-compose.qa.yml up -d --build --wait

down:
	docker compose down
