// Package meals saves what a person ate and adds it up by their local day.
package meals

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Slot is the part of the day a meal belongs to.
type Slot string

// The four slots on Today.
const (
	Breakfast Slot = "breakfast"
	Lunch     Slot = "lunch"
	Dinner    Slot = "dinner"
	Snack     Slot = "snack"
)

// Limits that catch typos, not medical cases.
const (
	maxNameLen    = 100
	maxKcal       = 5000
	maxTenthsGram = 10000 // 1000 g
)

// InvalidError says which field was refused, in words for the user.
type InvalidError struct{ Message string }

func (e *InvalidError) Error() string { return e.Message }

// ErrIDTaken means the meal id already belongs to someone else.
var ErrIDTaken = errors.New("meal id belongs to another user")

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Nutrition is kcal as whole numbers and grams as tenths of a gram
// (28.5 g = 285), so no float is ever stored or added up.
type Nutrition struct {
	Kcal          int
	ProteinTenths int
	CarbsTenths   int
	FatTenths     int
}

// Meal is one saved meal with its totals.
type Meal struct {
	ID        string
	Slot      Slot
	Name      string
	EatenAt   time.Time
	Nutrition Nutrition
}

// Day is one local day: its date, what was eaten in total and the meals.
type Day struct {
	Date   string // YYYY-MM-DD in the user's timezone
	Totals Nutrition
	Meals  []Meal
}

// Service owns the meal rules.
type Service struct {
	repo repository
	now  func() time.Time
}

// New returns a Service backed by Postgres. now is injected so tests pin the clock.
func New(db *pgxpool.Pool, now func() time.Time) *Service {
	return &Service{repo: repository{db: db}, now: now}
}

// AddManual saves a hand-entered meal as eaten now. It reports whether the
// meal was new: saving the same id again returns the stored meal unchanged.
func (s *Service) AddManual(ctx context.Context, userID int64, m Meal) (Meal, bool, error) {
	if err := validate(m); err != nil {
		return Meal{}, false, err
	}
	m.Name = strings.TrimSpace(m.Name)
	m.EatenAt = s.now()
	saved, created, err := s.repo.addManual(ctx, userID, m)
	if err != nil {
		return Meal{}, false, fmt.Errorf("save meal: %w", err)
	}
	return saved, created, nil
}

// Today returns the meals eaten on the user's current local day.
func (s *Service) Today(ctx context.Context, userID int64, timezone string) (Day, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Day{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	local := s.now().In(loc)
	start := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, loc)
	meals, err := s.repo.between(ctx, userID, start, start.AddDate(0, 0, 1))
	if err != nil {
		return Day{}, fmt.Errorf("load today: %w", err)
	}
	day := Day{Date: start.Format(time.DateOnly), Meals: meals}
	for _, m := range meals {
		day.Totals.Kcal += m.Nutrition.Kcal
		day.Totals.ProteinTenths += m.Nutrition.ProteinTenths
		day.Totals.CarbsTenths += m.Nutrition.CarbsTenths
		day.Totals.FatTenths += m.Nutrition.FatTenths
	}
	return day, nil
}

func validate(m Meal) error {
	if !uuidPattern.MatchString(m.ID) {
		return &InvalidError{"the meal id must be a UUID"}
	}
	name := strings.TrimSpace(m.Name)
	if name == "" || utf8.RuneCountInString(name) > maxNameLen {
		return &InvalidError{"the meal name must be 1 to 100 characters"}
	}
	switch m.Slot {
	case Breakfast, Lunch, Dinner, Snack:
	default:
		return &InvalidError{"choose breakfast, lunch, dinner or snack"}
	}
	n := m.Nutrition
	if n.Kcal < 0 || n.Kcal > maxKcal {
		return &InvalidError{"calories must be between 0 and 5000"}
	}
	for label, v := range map[string]int{"protein": n.ProteinTenths, "carbs": n.CarbsTenths, "fat": n.FatTenths} {
		if v < 0 || v > maxTenthsGram {
			return &InvalidError{label + " must be between 0 and 1000 g"}
		}
	}
	return nil
}
