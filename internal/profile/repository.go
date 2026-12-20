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
		        target_kcal = $7, target_protein_g = $8,
		        target_carbs_g = $9::numeric / 10, target_fat_g = $10::numeric / 10
		  WHERE id = $1`,
		userID, string(p.Sex), p.Age, p.HeightCm, string(p.Activity), string(p.Goal),
		p.Targets.Kcal, p.Targets.ProteinG, p.Targets.CarbsTenthsG, p.Targets.FatTenthsG)
	if err != nil {
		return fmt.Errorf("update user profile: %w", err)
	}
	return nil
}

// targets returns errNoTargets before onboarding is done.
func (r repository) targets(ctx context.Context, userID int64) (Targets, error) {
	var kcal, protein, carbs, fat *int
	err := r.db.QueryRow(ctx,
		`SELECT target_kcal, target_protein_g, (target_carbs_g * 10)::int, (target_fat_g * 10)::int
		   FROM users WHERE id = $1`, userID).
		Scan(&kcal, &protein, &carbs, &fat)
	if err != nil {
		return Targets{}, fmt.Errorf("select targets: %w", err)
	}
	if kcal == nil || protein == nil || carbs == nil || fat == nil {
		return Targets{}, ErrOnboardingNeeded
	}
	return Targets{Kcal: *kcal, ProteinG: *protein, CarbsTenthsG: *carbs, FatTenthsG: *fat}, nil
}

// saveTargets only touches users who finished onboarding: the table requires
// the targets and the onboarding answers to be set together.
func (r repository) saveTargets(ctx context.Context, userID int64, t Targets) error {
	tag, err := r.db.Exec(ctx,
		`UPDATE users SET target_kcal = $2, target_protein_g = $3,
		        target_carbs_g = $4::numeric / 10, target_fat_g = $5::numeric / 10
		  WHERE id = $1 AND target_kcal IS NOT NULL`,
		userID, t.Kcal, t.ProteinG, t.CarbsTenthsG, t.FatTenthsG)
	if err != nil {
		return fmt.Errorf("update targets: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrOnboardingNeeded
	}
	return nil
}
