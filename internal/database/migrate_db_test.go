package database_test

import (
	"context"
	"testing"

	"github.com/tanialapalelo/snapgizi/internal/database"
	"github.com/tanialapalelo/snapgizi/internal/testdb"
)

func TestMigrate_RunsOnceAndIsIdempotent(t *testing.T) {
	ctx := context.Background()
	pool := testdb.New(t) // already migrated once

	if err := database.Migrate(ctx, pool); err != nil {
		t.Fatalf("second Migrate: %v", err)
	}

	var applied, distinct int
	err := pool.QueryRow(ctx, "SELECT count(*), count(DISTINCT version) FROM schema_migrations").Scan(&applied, &distinct)
	if err != nil {
		t.Fatal(err)
	}
	if applied == 0 || applied != distinct {
		t.Fatalf("schema_migrations has %d rows for %d versions; want each version exactly once", applied, distinct)
	}
}

func TestMigrate_OriginColumnAppliesOnADatabaseWithMeals(t *testing.T) {
	ctx := context.Background()
	pool := testdb.New(t)

	// Go back to the schema before 0008 and save a meal there.
	for _, q := range []string{
		`ALTER TABLE meals DROP COLUMN origin`,
		`DELETE FROM schema_migrations WHERE version = 8`,
		`INSERT INTO users (email, password_hash) VALUES ('old@example.com', 'x')`,
		`INSERT INTO meals (id, user_id, eaten_at, slot, source)
		 SELECT '11111111-1111-4111-8111-111111111111', id, now(), 'lunch', 'manual' FROM users`,
	} {
		if _, err := pool.Exec(ctx, q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	if err := database.Migrate(ctx, pool); err != nil {
		t.Fatalf("Migrate with an existing meal: %v", err)
	}
	var origin *string
	if err := pool.QueryRow(ctx, `SELECT origin FROM meals`).Scan(&origin); err != nil {
		t.Fatal(err)
	}
	if origin != nil {
		t.Errorf("an existing meal reads origin %q, want null", *origin)
	}
	if _, err := pool.Exec(ctx, `UPDATE meals SET origin = 'street_food'`); err == nil {
		t.Error("the check accepted an unknown origin")
	}
}
