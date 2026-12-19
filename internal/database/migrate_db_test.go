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
