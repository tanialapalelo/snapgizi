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

func TestMigrate_OriginsKeepTheOriginOfExistingMeals(t *testing.T) {
	ctx := context.Background()
	pool := testdb.New(t)

	// Go back to the schema before 0010: one origin per meal.
	for _, q := range []string{
		`ALTER TABLE meals DROP COLUMN origins`,
		`ALTER TABLE meals ADD COLUMN origin text CHECK (origin IN ('home_cooked', 'restaurant', 'packaged'))`,
		`DELETE FROM schema_migrations WHERE version = 10`,
		`INSERT INTO users (email, password_hash) VALUES ('old@example.com', 'x')`,
		`INSERT INTO meals (id, user_id, eaten_at, slot, source, origin)
		 SELECT '11111111-1111-4111-8111-111111111111', id, now(), 'lunch', 'manual', 'restaurant' FROM users`,
		`INSERT INTO meals (id, user_id, eaten_at, slot, source)
		 SELECT '22222222-2222-4222-8222-222222222222', id, now(), 'lunch', 'manual' FROM users`,
	} {
		if _, err := pool.Exec(ctx, q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	if err := database.Migrate(ctx, pool); err != nil {
		t.Fatalf("Migrate with existing meals: %v", err)
	}
	var withOrigin, without []string
	if err := pool.QueryRow(ctx, `SELECT origins FROM meals WHERE id = '11111111-1111-4111-8111-111111111111'`).Scan(&withOrigin); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT origins FROM meals WHERE id = '22222222-2222-4222-8222-222222222222'`).Scan(&without); err != nil {
		t.Fatal(err)
	}
	if len(withOrigin) != 1 || withOrigin[0] != "restaurant" {
		t.Errorf("a meal with an origin reads %v, want [restaurant]", withOrigin)
	}
	if len(without) != 0 {
		t.Errorf("a meal without an origin reads %v, want none", without)
	}
	if _, err := pool.Exec(ctx, `UPDATE meals SET origins = ARRAY['home_cooked', 'street_food']`); err == nil {
		t.Error("the check accepted an unknown origin")
	}
	if _, err := pool.Exec(ctx, `UPDATE meals SET origins = ARRAY['home_cooked', 'packaged']`); err != nil {
		t.Errorf("two known origins refused: %v", err)
	}
}
