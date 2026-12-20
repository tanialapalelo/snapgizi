package scan

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// repository is SQL only.
type repository struct {
	db *pgxpool.Pool
}

// useScan adds one to the user's count for the local date, unless it is
// already at cap. One statement, so two scans at once cannot both pass.
func (r repository) useScan(ctx context.Context, userID int64, localDate string, cap int) (bool, error) {
	var count int
	err := r.db.QueryRow(ctx,
		`INSERT INTO scan_usage (user_id, local_date, count) VALUES ($1, $2::date, 1)
		 ON CONFLICT (user_id, local_date) DO UPDATE SET count = scan_usage.count + 1
		   WHERE scan_usage.count < $3
		 RETURNING count`, userID, localDate, cap).Scan(&count)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("upsert usage: %w", err)
	}
	return true, nil
}
