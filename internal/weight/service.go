// Package weight keeps one body weight per user and local day. v1 only
// collects it; nothing reads it back except the Today chip.
package weight

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Limits catch typos, not medical cases (tenths of a kg: 30-250 kg).
const minTenths, maxTenths = 300, 2500

// InvalidError says why a weight was refused, in words for the user.
type InvalidError struct{ Message string }

func (e *InvalidError) Error() string { return e.Message }

// Entry is a day's weight in tenths of a kg (70.5 kg = 705). Set is false
// when nothing was logged that day.
type Entry struct {
	Date     string // YYYY-MM-DD in the user's timezone
	TenthsKg int
	Set      bool
}

// Service owns the weight rules.
type Service struct {
	db  *pgxpool.Pool
	now func() time.Time
}

// New returns a Service backed by Postgres. now is injected so tests pin the clock.
func New(db *pgxpool.Pool, now func() time.Time) *Service {
	return &Service{db: db, now: now}
}

func (s *Service) today(timezone string) (string, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return "", fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	return s.now().In(loc).Format(time.DateOnly), nil
}

// Today returns the weight logged on the user's current local day.
func (s *Service) Today(ctx context.Context, userID int64, timezone string) (Entry, error) {
	date, err := s.today(timezone)
	if err != nil {
		return Entry{}, err
	}
	e := Entry{Date: date}
	err = s.db.QueryRow(ctx,
		`SELECT (kg * 10)::int FROM weights WHERE user_id = $1 AND local_date = $2`, userID, date).
		Scan(&e.TenthsKg)
	if errors.Is(err, pgx.ErrNoRows) {
		return e, nil
	}
	if err != nil {
		return Entry{}, fmt.Errorf("select weight: %w", err)
	}
	e.Set = true
	return e, nil
}

// LogToday stores the weight for the user's current local day, replacing an earlier one.
func (s *Service) LogToday(ctx context.Context, userID int64, timezone string, tenthsKg int) (Entry, error) {
	if tenthsKg < minTenths || tenthsKg > maxTenths {
		return Entry{}, &InvalidError{"weight must be between 30 and 250 kg"}
	}
	date, err := s.today(timezone)
	if err != nil {
		return Entry{}, err
	}
	_, err = s.db.Exec(ctx,
		`INSERT INTO weights (user_id, local_date, kg) VALUES ($1, $2, $3::numeric / 10)
		 ON CONFLICT (user_id, local_date) DO UPDATE SET kg = EXCLUDED.kg`,
		userID, date, tenthsKg)
	if err != nil {
		return Entry{}, fmt.Errorf("save weight: %w", err)
	}
	return Entry{Date: date, TenthsKg: tenthsKg, Set: true}, nil
}
