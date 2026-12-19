package profile

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// repository is SQL only.
type repository struct {
	db *pgxpool.Pool
}

func (r repository) save(ctx context.Context, userID int64, p Saved) error {
	_, err := r.db.Exec(ctx,
		`UPDATE users SET sex = $2, age = $3, height_cm = $4, activity = $5, goal = $6,
		        target_kcal = $7, target_protein_g = $8
		  WHERE id = $1`,
		userID, string(p.Sex), p.Age, p.HeightCm, string(p.Activity), string(p.Goal),
		p.Targets.Kcal, p.Targets.ProteinG)
	if err != nil {
		return fmt.Errorf("update user profile: %w", err)
	}
	return nil
}

// targets returns errNoTargets before onboarding is done.
func (r repository) targets(ctx context.Context, userID int64) (Targets, error) {
	var kcal, protein *int
	err := r.db.QueryRow(ctx, `SELECT target_kcal, target_protein_g FROM users WHERE id = $1`, userID).
		Scan(&kcal, &protein)
	if err != nil {
		return Targets{}, fmt.Errorf("select targets: %w", err)
	}
	if kcal == nil || protein == nil {
		return Targets{}, errNoTargets
	}
	return Targets{Kcal: *kcal, ProteinG: *protein}, nil
}
