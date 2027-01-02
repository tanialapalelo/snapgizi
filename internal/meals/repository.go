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
	sum(i.kcal)::int, (sum(i.protein_g) * 10)::int, (sum(i.carbs_g) * 10)::int, (sum(i.fat_g) * 10)::int,
	m.thumbnail IS NOT NULL, m.origins`

// add inserts the meal and its items in a transaction. An id that
// already exists for this user is returned as it was stored.
func (r repository) add(ctx context.Context, userID int64, m Meal, source string) (Meal, bool, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return Meal{}, false, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx,
		`INSERT INTO meals (id, user_id, eaten_at, slot, source, thumbnail, origins) VALUES ($1, $2, $3, $4, $5, $6, $7)
		 ON CONFLICT (id) DO NOTHING`,
		m.ID, userID, m.EatenAt, string(m.Slot), source, m.Thumbnail, originsOrEmpty(m.Origins))
	if err != nil {
		return Meal{}, false, fmt.Errorf("insert meal: %w", err)
	}
	created := tag.RowsAffected() == 1
	if created {
		for _, it := range m.Items {
			n := it.Nutrition
			_, err = tx.Exec(ctx,
				`INSERT INTO meal_items (meal_id, name, portion, kcal, protein_g, carbs_g, fat_g, uncertain)
				 VALUES ($1, $2, NULLIF($3, ''), $4, $5::numeric / 10, $6::numeric / 10, $7::numeric / 10, $8)`,
				m.ID, it.Name, it.Portion, n.Kcal, n.ProteinTenths, n.CarbsTenths, n.FatTenths, it.Uncertain)
			if err != nil {
				return Meal{}, false, fmt.Errorf("insert item: %w", err)
			}
		}
	}

	saved, err := r.selectMeal(ctx, tx, userID, m.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Meal{}, false, ErrIDTaken
	}
	if err != nil {
		return Meal{}, false, err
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
	if err := r.itemsOf(ctx, meals); err != nil {
		return nil, err
	}
	return meals, nil
}

func scanMeal(row pgx.Row) (Meal, error) {
	var m Meal
	var slot string
	err := row.Scan(&m.ID, &slot, &m.EatenAt, &m.Name,
		&m.Nutrition.Kcal, &m.Nutrition.ProteinTenths, &m.Nutrition.CarbsTenths, &m.Nutrition.FatTenths, &m.HasThumbnail, &m.Origins)
	m.Slot = Slot(slot)
	return m, err
}

// history sums each local day that has meals, newest first, inside [from, to)
// when those are given.
func (r repository) history(ctx context.Context, userID int64, timezone string, from, to *time.Time, limit int) ([]Day, error) {
	rows, err := r.db.Query(ctx,
		`SELECT to_char(m.eaten_at AT TIME ZONE $2, 'YYYY-MM-DD') AS d, count(DISTINCT m.id)::int,
		        sum(i.kcal)::int, (sum(i.protein_g) * 10)::int, (sum(i.carbs_g) * 10)::int, (sum(i.fat_g) * 10)::int
		   FROM meals m JOIN meal_items i ON i.meal_id = m.id
		  WHERE m.user_id = $1 AND ($4::timestamptz IS NULL OR m.eaten_at >= $4) AND ($5::timestamptz IS NULL OR m.eaten_at < $5)
		  GROUP BY d ORDER BY d DESC LIMIT $3`, userID, timezone, limit, from, to)
	if err != nil {
		return nil, fmt.Errorf("select days: %w", err)
	}
	days, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Day, error) {
		var d Day
		err := row.Scan(&d.Date, &d.MealCount, &d.Totals.Kcal, &d.Totals.ProteinTenths, &d.Totals.CarbsTenths, &d.Totals.FatTenths)
		return d, err
	})
	if err != nil {
		return nil, fmt.Errorf("read days: %w", err)
	}
	return days, nil
}

// recent lists the meals eaten since a time, one per name (any case) with its
// latest numbers and origins: the most often eaten first, then the newest.
func (r repository) recent(ctx context.Context, userID int64, since time.Time, limit int) ([]Recent, error) {
	rows, err := r.db.Query(ctx,
		`WITH eaten AS (
		   SELECT m.id, m.eaten_at, m.origins, trim(left(string_agg(i.name, ', ' ORDER BY i.id), $3)) AS name,
		          sum(i.kcal)::int AS kcal, (sum(i.protein_g) * 10)::int AS protein, (sum(i.carbs_g) * 10)::int AS carbs, (sum(i.fat_g) * 10)::int AS fat
		     FROM meals m JOIN meal_items i ON i.meal_id = m.id
		    WHERE m.user_id = $1 AND m.eaten_at >= $2 GROUP BY m.id
		 ), latest AS (
		   SELECT DISTINCT ON (lower(name)) *, count(*) OVER (PARTITION BY lower(name)) AS times
		     FROM eaten ORDER BY lower(name), eaten_at DESC, id
		 )
		 SELECT name, kcal, protein, carbs, fat, origins FROM latest ORDER BY times DESC, eaten_at DESC, id LIMIT $4`,
		userID, since, MaxNameLen, limit)
	if err != nil {
		return nil, fmt.Errorf("select recent meals: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Recent, error) {
		var m Recent
		n := &m.Nutrition
		err := row.Scan(&m.Name, &n.Kcal, &n.ProteinTenths, &n.CarbsTenths, &n.FatTenths, &m.Origins)
		return m, err
	})
	if err != nil {
		return nil, fmt.Errorf("read recent meals: %w", err)
	}
	return list, nil
}

// edit updates the meal's slot and the items listed in m.Items, matched by
// id; the meal's other items, its id and thumbnail are untouched.
// moved is the meal's new time when date is not the local day it is on now.
// With no items listed, the meal must have exactly one item and m's own name
// and numbers go to it (a manual meal).
func (r repository) edit(ctx context.Context, userID int64, m Meal, timezone, date string, moved *time.Time) (Meal, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return Meal{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `UPDATE meals SET slot = $3, origins = CASE WHEN $4 THEN $5 ELSE origins END,
		        eaten_at = CASE WHEN $6::timestamptz IS NULL OR to_char(eaten_at AT TIME ZONE $7, 'YYYY-MM-DD') = $8 THEN eaten_at ELSE $6 END
		  WHERE id = $1 AND user_id = $2`,
		m.ID, userID, string(m.Slot), m.SetOrigins, originsOrEmpty(m.Origins), moved, timezone, date)
	if err != nil {
		return Meal{}, fmt.Errorf("update meal: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Meal{}, ErrNotFound
	}
	items := m.Items
	if len(items) == 0 && len(m.RemoveItems) == 0 {
		var ids []int64
		rows, err := tx.Query(ctx, `SELECT id FROM meal_items WHERE meal_id = $1`, m.ID)
		if err != nil {
			return Meal{}, fmt.Errorf("select items: %w", err)
		}
		if ids, err = pgx.CollectRows(rows, pgx.RowTo[int64]); err != nil {
			return Meal{}, fmt.Errorf("read items: %w", err)
		}
		if len(ids) != 1 {
			return Meal{}, &InvalidError{"this meal has several items: send each item to change"}
		}
		items = []Item{{ID: ids[0], Name: m.Name, Nutrition: m.Nutrition}}
	}
	for _, it := range items {
		n := it.Nutrition
		tag, err := tx.Exec(ctx,
			`UPDATE meal_items SET name = $3, kcal = $4, protein_g = $5::numeric / 10, carbs_g = CASE WHEN $8 THEN carbs_g ELSE $6::numeric / 10 END,
			                       fat_g = CASE WHEN $9 THEN fat_g ELSE $7::numeric / 10 END
			  WHERE id = $1 AND meal_id = $2`,
			it.ID, m.ID, it.Name, n.Kcal, n.ProteinTenths, n.CarbsTenths, n.FatTenths, n.KeepCarbs, n.KeepFat)
		if err != nil {
			return Meal{}, fmt.Errorf("update item: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return Meal{}, &InvalidError{"that item is not part of this meal"}
		}
	}
	if len(m.RemoveItems) > 0 {
		tag, err := tx.Exec(ctx, `DELETE FROM meal_items WHERE meal_id = $1 AND id = ANY($2)`, m.ID, m.RemoveItems)
		if err != nil {
			return Meal{}, fmt.Errorf("delete items: %w", err)
		}
		if int(tag.RowsAffected()) != len(uniqueIDs(m.RemoveItems)) {
			return Meal{}, &InvalidError{"that item is not part of this meal"}
		}
		var left int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM meal_items WHERE meal_id = $1`, m.ID).Scan(&left); err != nil {
			return Meal{}, fmt.Errorf("count items: %w", err)
		}
		if left == 0 {
			return Meal{}, ErrLastItem
		}
	}
	saved, err := r.selectMeal(ctx, tx, userID, m.ID)
	if err != nil {
		return Meal{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Meal{}, fmt.Errorf("commit: %w", err)
	}
	return saved, nil
}

func uniqueIDs(ids []int64) map[int64]struct{} {
	set := make(map[int64]struct{}, len(ids))
	for _, id := range ids {
		set[id] = struct{}{}
	}
	return set
}

// removeItem deletes one item of the user's meal. ErrLastItem when it is the
// meal's only item: the caller deletes the whole meal instead.
func (r repository) removeItem(ctx context.Context, userID int64, mealID string, itemID int64) (Meal, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return Meal{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var count int
	err = tx.QueryRow(ctx,
		`SELECT (SELECT count(*) FROM meal_items WHERE meal_id = m.id) FROM meals m
		  WHERE m.id = $1 AND m.user_id = $2 FOR UPDATE`, mealID, userID).Scan(&count)
	if errors.Is(err, pgx.ErrNoRows) {
		return Meal{}, ErrNotFound
	}
	if err != nil {
		return Meal{}, fmt.Errorf("lock meal: %w", err)
	}
	var found bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM meal_items WHERE id = $1 AND meal_id = $2)`, itemID, mealID).Scan(&found); err != nil {
		return Meal{}, fmt.Errorf("find item: %w", err)
	}
	if !found {
		return Meal{}, ErrNotFound
	}
	if count <= 1 {
		return Meal{}, ErrLastItem
	}
	if _, err := tx.Exec(ctx, `DELETE FROM meal_items WHERE id = $1 AND meal_id = $2`, itemID, mealID); err != nil {
		return Meal{}, fmt.Errorf("delete item: %w", err)
	}
	saved, err := r.selectMeal(ctx, tx, userID, mealID)
	if err != nil {
		return Meal{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Meal{}, fmt.Errorf("commit: %w", err)
	}
	return saved, nil
}

// selectMeal reads one meal with its totals and its items.
func (r repository) selectMeal(ctx context.Context, tx pgx.Tx, userID int64, id string) (Meal, error) {
	saved, err := scanMeal(tx.QueryRow(ctx,
		`SELECT `+mealColumns+` FROM meals m JOIN meal_items i ON i.meal_id = m.id
		  WHERE m.id = $1 AND m.user_id = $2 GROUP BY m.id`, id, userID))
	if err != nil {
		return Meal{}, fmt.Errorf("select meal: %w", err)
	}
	rows, err := tx.Query(ctx, itemsSQL+` WHERE meal_id = $1 ORDER BY id`, id)
	if err != nil {
		return Meal{}, fmt.Errorf("select items: %w", err)
	}
	if saved.Items, err = pgx.CollectRows(rows, scanItem); err != nil {
		return Meal{}, fmt.Errorf("read items: %w", err)
	}
	return saved, nil
}

const itemsSQL = `SELECT id, name, coalesce(portion, ''), kcal, (protein_g * 10)::int, (carbs_g * 10)::int, (fat_g * 10)::int, uncertain FROM meal_items`

func scanItem(row pgx.CollectableRow) (Item, error) {
	var it Item
	err := row.Scan(&it.ID, &it.Name, &it.Portion, &it.Nutrition.Kcal,
		&it.Nutrition.ProteinTenths, &it.Nutrition.CarbsTenths, &it.Nutrition.FatTenths, &it.Uncertain)
	return it, err
}

// itemsOf attaches each meal's items, in one query for all of them.
func (r repository) itemsOf(ctx context.Context, meals []Meal) error {
	if len(meals) == 0 {
		return nil
	}
	ids := make([]string, len(meals))
	for i, m := range meals {
		ids[i] = m.ID
	}
	rows, err := r.db.Query(ctx, `SELECT meal_id::text, id, name, coalesce(portion, ''), kcal, (protein_g * 10)::int, (carbs_g * 10)::int, (fat_g * 10)::int, uncertain
		FROM meal_items WHERE meal_id = ANY($1::uuid[]) ORDER BY id`, ids)
	if err != nil {
		return fmt.Errorf("select items: %w", err)
	}
	defer rows.Close()
	byMeal := map[string][]Item{}
	for rows.Next() {
		var mealID string
		var it Item
		if err := rows.Scan(&mealID, &it.ID, &it.Name, &it.Portion, &it.Nutrition.Kcal,
			&it.Nutrition.ProteinTenths, &it.Nutrition.CarbsTenths, &it.Nutrition.FatTenths, &it.Uncertain); err != nil {
			return fmt.Errorf("read item: %w", err)
		}
		byMeal[mealID] = append(byMeal[mealID], it)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read items: %w", err)
	}
	for i := range meals {
		meals[i].Items = byMeal[meals[i].ID]
	}
	return nil
}

// delete removes the user's meal; its items go with it (ON DELETE CASCADE).
func (r repository) delete(ctx context.Context, userID int64, id string) error {
	tag, err := r.db.Exec(ctx, `DELETE FROM meals WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return fmt.Errorf("delete: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// thumbnail returns the stored thumbnail of the user's meal; ErrNotFound when
// the meal is someone else's, missing, or has none.
func (r repository) thumbnail(ctx context.Context, userID int64, id string) ([]byte, error) {
	var b []byte
	err := r.db.QueryRow(ctx, `SELECT thumbnail FROM meals WHERE id = $1 AND user_id = $2`, id, userID).Scan(&b)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && b == nil) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("select thumbnail: %w", err)
	}
	return b, nil
}

// originsOrEmpty keeps a nil list from being written as SQL null.
func originsOrEmpty(o []string) []string {
	if o == nil {
		return []string{}
	}
	return o
}
