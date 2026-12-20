package weight

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type repository struct{ db *pgxpool.Pool }

// onDate returns the weight in tenths of a kg for a local day, and whether one exists.
func (r repository) onDate(ctx context.Context, userID int64, date string) (int, bool, error) {
	var tenths int
	err := r.db.QueryRow(ctx,
		`SELECT (kg * 10)::int FROM weights WHERE user_id = $1 AND local_date = $2`, userID, date).
		Scan(&tenths)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("select weight: %w", err)
	}
	return tenths, true, nil
}

// upsert stores the weight for a local day, replacing an earlier one.
func (r repository) upsert(ctx context.Context, userID int64, date string, tenthsKg int) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO weights (user_id, local_date, kg) VALUES ($1, $2, $3::numeric / 10)
		 ON CONFLICT (user_id, local_date) DO UPDATE SET kg = EXCLUDED.kg`,
		userID, date, tenthsKg)
	if err != nil {
		return fmt.Errorf("save weight: %w", err)
	}
	return nil
}
