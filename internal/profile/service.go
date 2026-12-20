package profile

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Limits on what a person can enter. They catch typos, not medical cases.
const (
	minAge, maxAge       = 14, 100
	minHeight, maxHeight = 120, 230
	minWeight, maxWeight = 300, 2500 // tenths of a kg
	minKcal, maxKcal     = 800, 6000
	minProtein, maxProt  = 20, 400
	minCarbs, maxCarbs   = 0, 10000  // tenths: 0-1000 g
	minFat, maxFat       = 100, 3000 // tenths: 10-300 g
)

// InvalidError says which answer was refused, in words for the user.
type InvalidError struct{ Message string }

func (e *InvalidError) Error() string { return e.Message }

// Targets are the daily goals shown on Today. Protein is whole grams; carbs
// and fat are tenths of a gram (24.5 g = 245), so no float is ever stored.
type Targets struct {
	Kcal         int
	ProteinG     int
	CarbsTenthsG int
	FatTenthsG   int
}

// Saved is everything stored at the end of onboarding.
type Saved struct {
	Sex      Sex
	Age      int
	HeightCm int
	Activity Activity
	Goal     Goal
	Targets  Targets
}

// Service owns the onboarding rules.
type Service struct {
	repo repository
}

// New returns a Service backed by Postgres.
func New(db *pgxpool.Pool) *Service {
	return &Service{repo: repository{db: db}}
}

// SuggestTargets validates the stats and suggests targets for them.
func (s *Service) SuggestTargets(st Stats) (Suggestion, error) {
	if err := validateStats(st.Sex, st.Age, st.HeightCm, st.Activity, st.Goal); err != nil {
		return Suggestion{}, err
	}
	if st.WeightTenthsKg < minWeight || st.WeightTenthsKg > maxWeight {
		return Suggestion{}, &InvalidError{"weight must be between 30 and 250 kg"}
	}
	return Suggest(st), nil
}

// Save stores the stats and the (possibly edited) targets.
func (s *Service) Save(ctx context.Context, userID int64, p Saved) error {
	if err := validateStats(p.Sex, p.Age, p.HeightCm, p.Activity, p.Goal); err != nil {
		return err
	}
	if err := validateTargets(p.Targets); err != nil {
		return err
	}
	if err := s.repo.save(ctx, userID, p); err != nil {
		return fmt.Errorf("save profile: %w", err)
	}
	return nil
}

// SaveTargets replaces the targets and leaves the onboarding answers alone.
// It returns ErrOnboardingNeeded before onboarding is done.
func (s *Service) SaveTargets(ctx context.Context, userID int64, t Targets) error {
	if err := validateTargets(t); err != nil {
		return err
	}
	if err := s.repo.saveTargets(ctx, userID, t); err != nil {
		return fmt.Errorf("save targets: %w", err)
	}
	return nil
}

// TargetsFor returns the user's targets, or nil before onboarding is done.
func (s *Service) TargetsFor(ctx context.Context, userID int64) (*Targets, error) {
	t, err := s.repo.targets(ctx, userID)
	if errors.Is(err, errNoTargets) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load targets: %w", err)
	}
	return &t, nil
}

func validateTargets(t Targets) error {
	if t.Kcal < minKcal || t.Kcal > maxKcal {
		return &InvalidError{"the calorie target must be between 800 and 6000"}
	}
	if t.ProteinG < minProtein || t.ProteinG > maxProt {
		return &InvalidError{"the protein target must be between 20 and 400 g"}
	}
	if t.CarbsTenthsG < minCarbs || t.CarbsTenthsG > maxCarbs {
		return &InvalidError{"the carb target must be between 0 and 1000 g"}
	}
	if t.FatTenthsG < minFat || t.FatTenthsG > maxFat {
		return &InvalidError{"the fat target must be between 10 and 300 g"}
	}
	return nil
}

func validateStats(sex Sex, age, height int, a Activity, g Goal) error {
	if sex != Male && sex != Female {
		return &InvalidError{"choose male or female"}
	}
	if age < minAge || age > maxAge {
		return &InvalidError{"age must be between 14 and 100"}
	}
	if height < minHeight || height > maxHeight {
		return &InvalidError{"height must be between 120 and 230 cm"}
	}
	if _, ok := activityFactors[a]; !ok {
		return &InvalidError{"choose an activity level"}
	}
	if g != LoseFat && g != Maintain {
		return &InvalidError{"choose lose fat or maintain"}
	}
	return nil
}

var errNoTargets = errors.New("onboarding not done")

// ErrOnboardingNeeded means targets cannot be edited before onboarding is done.
var ErrOnboardingNeeded = errors.New("onboarding not done")
