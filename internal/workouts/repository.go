package workouts

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// repository is SQL only.
type repository struct {
	db *pgxpool.Pool
}

const columns = `id, done_at, name, coalesce(video_id, ''), minutes, coalesce(met_tenths, 0), had_note, coalesce(weight_tenths, 0), kcal`

func scanWorkout(row pgx.CollectableRow) (Workout, error) {
	var w Workout
	err := row.Scan(&w.ID, &w.DoneAt, &w.Name, &w.VideoID, &w.Minutes, &w.METTenths, &w.HadNote, &w.WeightTenths, &w.Kcal)
	return w, err
}

// useEstimate adds one to the user's count for the local date, unless it is
// already at cap. One statement, so two estimates at once cannot both pass.
func (r repository) useEstimate(ctx context.Context, userID int64, localDate string, cap int) (bool, error) {
	var count int
	err := r.db.QueryRow(ctx,
		`INSERT INTO workout_usage (user_id, local_date, count) VALUES ($1, $2::date, 1)
		 ON CONFLICT (user_id, local_date) DO UPDATE SET count = workout_usage.count + 1
		   WHERE workout_usage.count < $3
		 RETURNING count`, userID, localDate, cap).Scan(&count)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("upsert usage: %w", err)
	}
	return true, nil
}

// latestWeight returns the user's newest weight (tenths of a kg) logged on or
// before the local date, or 0 when there is none.
func (r repository) latestWeight(ctx context.Context, userID int64, localDate string) (int, error) {
	var tenths int
	err := r.db.QueryRow(ctx,
		`SELECT (kg * 10)::int FROM weights WHERE user_id = $1 AND local_date <= $2::date
		  ORDER BY local_date DESC LIMIT 1`, userID, localDate).Scan(&tenths)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("select weight: %w", err)
	}
	return tenths, nil
}

// earlierVideo returns the name and MET of the user's earlier entry of the
// video that had no note, or ok=false. Newest first, so the latest edit wins.
func (r repository) earlierVideo(ctx context.Context, userID int64, videoID string) (name string, metTenths int, ok bool, err error) {
	err = r.db.QueryRow(ctx,
		`SELECT name, met_tenths FROM workouts
		  WHERE user_id = $1 AND video_id = $2 AND NOT had_note AND met_tenths IS NOT NULL
		  ORDER BY done_at DESC LIMIT 1`, userID, videoID).Scan(&name, &metTenths)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	if err != nil {
		return "", 0, false, fmt.Errorf("select earlier video: %w", err)
	}
	return name, metTenths, true, nil
}

// add inserts the workout; an id that already exists for this user is
// returned as it was stored. An id of another user is ErrIDTaken.
func (r repository) add(ctx context.Context, userID int64, w Workout) (Workout, bool, error) {
	tag, err := r.db.Exec(ctx,
		`INSERT INTO workouts (id, user_id, done_at, name, video_id, minutes, met_tenths, had_note, weight_tenths, kcal)
		 VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, NULLIF($7, 0), $8, NULLIF($9, 0), $10)
		 ON CONFLICT (id) DO NOTHING`,
		w.ID, userID, w.DoneAt, w.Name, w.VideoID, w.Minutes, w.METTenths, w.HadNote, w.WeightTenths, w.Kcal)
	if err != nil {
		return Workout{}, false, fmt.Errorf("insert workout: %w", err)
	}
	saved, err := r.find(ctx, userID, w.ID)
	if errors.Is(err, ErrNotFound) {
		return Workout{}, false, ErrIDTaken
	}
	if err != nil {
		return Workout{}, false, err
	}
	return saved, tag.RowsAffected() == 1, nil
}

func (r repository) find(ctx context.Context, userID int64, id string) (Workout, error) {
	rows, err := r.db.Query(ctx, `SELECT `+columns+` FROM workouts WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return Workout{}, fmt.Errorf("select workout: %w", err)
	}
	w, err := pgx.CollectExactlyOneRow(rows, scanWorkout)
	if errors.Is(err, pgx.ErrNoRows) {
		return Workout{}, ErrNotFound
	}
	if err != nil {
		return Workout{}, fmt.Errorf("read workout: %w", err)
	}
	return w, nil
}

// update changes the name, minutes and kcal of the user's workout.
func (r repository) update(ctx context.Context, userID int64, w Workout) error {
	tag, err := r.db.Exec(ctx,
		`UPDATE workouts SET name = $3, minutes = $4, kcal = $5 WHERE id = $1 AND user_id = $2`,
		w.ID, userID, w.Name, w.Minutes, w.Kcal)
	if err != nil {
		return fmt.Errorf("update workout: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r repository) delete(ctx context.Context, userID int64, id string) error {
	tag, err := r.db.Exec(ctx, `DELETE FROM workouts WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return fmt.Errorf("delete workout: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// between returns the user's workouts done in [from, to), oldest first.
func (r repository) between(ctx context.Context, userID int64, from, to time.Time) ([]Workout, error) {
	rows, err := r.db.Query(ctx,
		`SELECT `+columns+` FROM workouts WHERE user_id = $1 AND done_at >= $2 AND done_at < $3
		  ORDER BY done_at, id`, userID, from, to)
	if err != nil {
		return nil, fmt.Errorf("select workouts: %w", err)
	}
	list, err := pgx.CollectRows(rows, scanWorkout)
	if err != nil {
		return nil, fmt.Errorf("read workouts: %w", err)
	}
	return list, nil
}

// days lists the local dates that have workouts, newest first.
func (r repository) days(ctx context.Context, userID int64, timezone, month string, limit int) ([]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT DISTINCT to_char(done_at AT TIME ZONE $2, 'YYYY-MM-DD') AS d FROM workouts
		  WHERE user_id = $1 AND ($4 = '' OR to_char(done_at AT TIME ZONE $2, 'YYYY-MM') = $4) ORDER BY d DESC LIMIT $3`, userID, timezone, limit, month)
	if err != nil {
		return nil, fmt.Errorf("select days: %w", err)
	}
	dates, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read days: %w", err)
	}
	return dates, nil
}
