// Package testdb gives each test its own fresh, migrated Postgres database.
//
// Tests run against a real Postgres, never a mock. Set TEST_DATABASE_URL to an
// admin connection (it must be allowed to CREATE DATABASE). The default points
// at the docker-compose database: `docker compose up -d db`.
package testdb

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/url"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/snapgizi/internal/database"
)

// The docker-compose dev database; its password is a public throwaway value.
const defaultURL = "postgres://snapgizi:snapgizi-dev@localhost:5432/snapgizi?sslmode=disable" //nolint:gosec // G101: local dev value, not a secret

// New creates an empty database, applies every migration and returns a pool
// on it. The database is dropped when the test ends.
func New(t *testing.T) *pgxpool.Pool {
	t.Helper()
	ctx := context.Background()

	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		adminURL = defaultURL
	}

	admin, err := pgx.Connect(ctx, adminURL)
	if err != nil {
		t.Fatalf("testdb: cannot reach Postgres at TEST_DATABASE_URL (start it with `docker compose up -d db`): %v", err)
	}
	t.Cleanup(func() { _ = admin.Close(context.Background()) })

	name := "test_" + randomSuffix(t)
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize()); err != nil {
		t.Fatalf("testdb: create database: %v", err)
	}

	u, err := url.Parse(adminURL)
	if err != nil {
		t.Fatalf("testdb: parse TEST_DATABASE_URL: %v", err)
	}
	u.Path = "/" + name

	pool, err := database.Open(ctx, u.String())
	if err != nil {
		t.Fatalf("testdb: %v", err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(context.Background(), "DROP DATABASE IF EXISTS "+pgx.Identifier{name}.Sanitize()+" WITH (FORCE)")
	})

	if err := database.Migrate(ctx, pool); err != nil {
		t.Fatalf("testdb: migrate: %v", err)
	}
	return pool
}

func randomSuffix(t *testing.T) string {
	t.Helper()
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		t.Fatalf("testdb: %v", err)
	}
	return hex.EncodeToString(b)
}
