// Package weight keeps one body weight per user and local day, for the Today
// chip, the workout estimates and the line on History.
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

// maxRangeDays is more than any period the app shows.
const maxRangeDays = 366

// Between lists the weights logged from one local day to another (YYYY-MM-DD,
// both included), oldest first.
func (s *Service) Between(ctx context.Context, userID int64, from, to string) ([]Entry, error) {
	first, err1 := time.Parse(time.DateOnly, from)
	last, err2 := time.Parse(time.DateOnly, to)
	if err1 != nil || err2 != nil || last.Before(first) || last.Sub(first) > maxRangeDays*24*time.Hour {
		return nil, &InvalidError{"give from and to as dates like 2026-12-19, at most a year apart"}
	}
	rows, err := s.db.Query(ctx,
		`SELECT to_char(local_date, 'YYYY-MM-DD'), (kg * 10)::int FROM weights
		  WHERE user_id = $1 AND local_date BETWEEN $2 AND $3 ORDER BY local_date`, userID, first, last)
	if err != nil {
		return nil, fmt.Errorf("select weights: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Entry, error) {
		e := Entry{Set: true}
		err := row.Scan(&e.Date, &e.TenthsKg)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("read weights: %w", err)
	}
	return list, nil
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
