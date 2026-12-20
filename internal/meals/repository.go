package meals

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

// mealColumns sums a meal's items; the name joins the item names.
const mealColumns = `m.id, m.slot, m.eaten_at, string_agg(i.name, ', ' ORDER BY i.id),
	sum(i.kcal)::int, (sum(i.protein_g) * 10)::int, (sum(i.carbs_g) * 10)::int, (sum(i.fat_g) * 10)::int`

// addManual inserts the meal and its one item in a transaction. An id that
// already exists for this user is returned as it was stored.
func (r repository) addManual(ctx context.Context, userID int64, m Meal) (Meal, bool, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return Meal{}, false, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx,
		`INSERT INTO meals (id, user_id, eaten_at, slot, source) VALUES ($1, $2, $3, $4, 'manual')
		 ON CONFLICT (id) DO NOTHING`,
		m.ID, userID, m.EatenAt, string(m.Slot))
	if err != nil {
		return Meal{}, false, fmt.Errorf("insert meal: %w", err)
	}
	created := tag.RowsAffected() == 1
	if created {
		n := m.Nutrition
		_, err = tx.Exec(ctx,
			`INSERT INTO meal_items (meal_id, name, kcal, protein_g, carbs_g, fat_g)
			 VALUES ($1, $2, $3, $4::numeric / 10, $5::numeric / 10, $6::numeric / 10)`,
			m.ID, m.Name, n.Kcal, n.ProteinTenths, n.CarbsTenths, n.FatTenths)
		if err != nil {
			return Meal{}, false, fmt.Errorf("insert item: %w", err)
		}
	}

	saved, err := scanMeal(tx.QueryRow(ctx,
		`SELECT `+mealColumns+` FROM meals m JOIN meal_items i ON i.meal_id = m.id
		  WHERE m.id = $1 AND m.user_id = $2 GROUP BY m.id`, m.ID, userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Meal{}, false, ErrIDTaken
	}
	if err != nil {
		return Meal{}, false, fmt.Errorf("select meal: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Meal{}, false, fmt.Errorf("commit: %w", err)
	}
	return saved, created, nil
}

// between returns the user's meals eaten in [from, to), oldest first.
func (r repository) between(ctx context.Context, userID int64, from, to time.Time) ([]Meal, error) {
	rows, err := r.db.Query(ctx,
		`SELECT `+mealColumns+` FROM meals m JOIN meal_items i ON i.meal_id = m.id
		  WHERE m.user_id = $1 AND m.eaten_at >= $2 AND m.eaten_at < $3
		  GROUP BY m.id ORDER BY m.eaten_at, m.id`, userID, from, to)
	if err != nil {
		return nil, fmt.Errorf("select meals: %w", err)
	}
	meals, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Meal, error) { return scanMeal(row) })
	if err != nil {
		return nil, fmt.Errorf("read meals: %w", err)
	}
	return meals, nil
}

func scanMeal(row pgx.Row) (Meal, error) {
	var m Meal
	var slot string
	err := row.Scan(&m.ID, &slot, &m.EatenAt, &m.Name,
		&m.Nutrition.Kcal, &m.Nutrition.ProteinTenths, &m.Nutrition.CarbsTenths, &m.Nutrition.FatTenths)
	m.Slot = Slot(slot)
	return m, err
}
