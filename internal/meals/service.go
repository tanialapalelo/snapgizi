// Package meals saves what a person ate and adds it up by their local day.
package meals

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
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
	MaxNameLen    = 100
	MaxKcal       = 5000
	MaxTenthsGram = 10000 // 1000 g
)

// InvalidError says which field was refused, in words for the user.
type InvalidError struct{ Message string }

func (e *InvalidError) Error() string { return e.Message }

// origins are the places a meal can come from, in the order they are stored.
var origins = []string{"home_cooked", "restaurant", "packaged"}

// NormalizeOrigins checks every origin against the three known values and
// returns them without duplicates, in a fixed order. ok is false for an
// unknown value. No origins is fine: the origin is unknown.
func NormalizeOrigins(in []string) (out []string, ok bool) {
	for _, o := range in {
		if !slices.Contains(origins, o) {
			return nil, false
		}
	}
	out = []string{}
	for _, o := range origins {
		if slices.Contains(in, o) {
			out = append(out, o)
		}
	}
	return out, true
}

var errOrigin = &InvalidError{"origin must be home_cooked, restaurant or packaged"}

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
	// KeepCarbs and KeepFat only matter when editing: the request left the
	// value out, so the stored one stays instead of becoming 0.
	KeepCarbs bool
	KeepFat   bool
}

// Item is one food or drink of a scanned meal.
type Item struct {
	// ID is set on items read back; an edit names the item to change by it.
	ID        int64
	Name      string
	Portion   string
	Nutrition Nutrition
	Uncertain bool
}

// Meal is one saved meal with its totals.
type Meal struct {
	ID        string
	Slot      Slot
	Name      string
	EatenAt   time.Time
	Nutrition Nutrition
	// Items and Thumbnail are only set when saving a scanned meal.
	Items     []Item
	Thumbnail []byte
	// RemoveItems lists item ids to delete when the meal is edited.
	RemoveItems []int64
	// Origins lists home_cooked, restaurant and packaged, as many as apply;
	// empty when unknown.
	Origins []string
	// SetOrigins only matters when editing: the request named the origins
	// (maybe null, to clear them); without it the stored origins stay.
	SetOrigins bool
	// HasThumbnail is set on meals read back: the bytes stay in the database
	// until GET /api/meals/{id}/thumbnail asks for them.
	HasThumbnail bool
}

// Day is one local day: its date, what was eaten in total and the meals.
type Day struct {
	Date   string // YYYY-MM-DD in the user's timezone
	Totals Nutrition
	Meals  []Meal
	// MealCount is how many meals the day has; History fills it without the meals.
	MealCount int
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

// maxDaysBack is how far back a forgotten meal can be added.
const maxDaysBack = 365

// slotTime is the usual time of a slot. A meal added to an earlier day gets it:
// nobody is asked when they ate, and the day's meals keep their order.
var slotTime = map[Slot]time.Duration{
	Breakfast: 7*time.Hour + 30*time.Minute,
	Lunch:     12*time.Hour + 30*time.Minute,
	Snack:     16 * time.Hour,
	Dinner:    19 * time.Hour,
}

// eatenAt is when a new meal counts as eaten: now, or for an earlier local date
// (YYYY-MM-DD) the usual time of its slot. An empty date means today.
func (s *Service) eatenAt(timezone, date string, slot Slot) (time.Time, error) {
	now := s.now()
	if date == "" {
		return now, nil
	}
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return time.Time{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	d, err := time.ParseInLocation(time.DateOnly, date, loc)
	if err != nil {
		return time.Time{}, &InvalidError{"the date must look like 2026-12-19"}
	}
	today := now.In(loc)
	// YYYY-MM-DD sorts like the dates do.
	switch {
	case date == today.Format(time.DateOnly):
		return now, nil
	case date > today.Format(time.DateOnly):
		return time.Time{}, &InvalidError{"that day has not come yet"}
	case date < today.AddDate(0, 0, -maxDaysBack).Format(time.DateOnly):
		return time.Time{}, &InvalidError{"meals can be added up to a year back"}
	}
	at := slotTime[slot]
	return time.Date(d.Year(), d.Month(), d.Day(), int(at.Hours()), int(at.Minutes())%60, 0, 0, loc), nil
}

// AddManual saves a hand-entered meal as eaten now, or on an earlier local date
// of timezone. It reports whether the meal was new: saving the same id again
// returns the stored meal unchanged.
func (s *Service) AddManual(ctx context.Context, userID int64, timezone, date string, m Meal) (Meal, bool, error) {
	if err := validate(m); err != nil {
		return Meal{}, false, err
	}
	var err error
	if m.EatenAt, err = s.eatenAt(timezone, date, m.Slot); err != nil {
		return Meal{}, false, err
	}
	m.Name = strings.TrimSpace(m.Name)
	m.Origins, _ = NormalizeOrigins(m.Origins) // validate accepted them
	m.Items = []Item{{Name: m.Name, Nutrition: m.Nutrition}}
	saved, created, err := s.repo.add(ctx, userID, m, "manual")
	if err != nil {
		return Meal{}, false, fmt.Errorf("save meal: %w", err)
	}
	return saved, created, nil
}

// maxItems is more than any photo of one meal needs.
const maxItems = 20

// AddScanned saves a checked scan: its items (already adjusted by the user's
// answers) and the thumbnail. The meal name is the item names joined. Like
// AddManual, saving the same id again returns the stored meal.
func (s *Service) AddScanned(ctx context.Context, userID int64, timezone, date string, m Meal) (Meal, bool, error) {
	if len(m.Items) == 0 || len(m.Items) > maxItems {
		return Meal{}, false, &InvalidError{"a meal needs 1 to 20 items"}
	}
	var okOrigins bool
	if m.Origins, okOrigins = NormalizeOrigins(m.Origins); !okOrigins {
		return Meal{}, false, errOrigin
	}
	names := make([]string, 0, len(m.Items))
	for i, it := range m.Items {
		it.Name = strings.TrimSpace(it.Name)
		it.Portion = strings.TrimSpace(it.Portion)
		if utf8.RuneCountInString(it.Portion) > MaxNameLen {
			return Meal{}, false, &InvalidError{"a portion must be at most 100 characters"}
		}
		m.Items[i] = it
		names = append(names, it.Name)
		m.Nutrition.Kcal += it.Nutrition.Kcal
		m.Nutrition.ProteinTenths += it.Nutrition.ProteinTenths
		m.Nutrition.CarbsTenths += it.Nutrition.CarbsTenths
		m.Nutrition.FatTenths += it.Nutrition.FatTenths
		if err := validate(Meal{ID: m.ID, Name: it.Name, Slot: m.Slot, Nutrition: it.Nutrition}); err != nil {
			return Meal{}, false, err
		}
	}
	m.Name = strings.Join(names, ", ")
	var err error
	if m.EatenAt, err = s.eatenAt(timezone, date, m.Slot); err != nil {
		return Meal{}, false, err
	}
	saved, created, err := s.repo.add(ctx, userID, m, "scan")
	if err != nil {
		return Meal{}, false, fmt.Errorf("save scanned meal: %w", err)
	}
	return saved, created, nil
}

// Thumbnail returns the meal's thumbnail, or ErrNotFound when the meal is
// not this user's or has none.
func (s *Service) Thumbnail(ctx context.Context, userID int64, id string) ([]byte, error) {
	if !uuidPattern.MatchString(id) {
		return nil, ErrNotFound
	}
	b, err := s.repo.thumbnail(ctx, userID, id)
	if err != nil {
		return nil, fmt.Errorf("load thumbnail: %w", err)
	}
	return b, nil
}

// ErrNotFound means the user has no meal with that id.
var ErrNotFound = errors.New("meal not found")

// historyDays is how many past days History lists at most.
const historyDays = 90

// What the add form offers again: this far back, at most this many.
const recentDays, recentMeals = 180, 50

// Today returns the meals eaten on the user's current local day.
func (s *Service) Today(ctx context.Context, userID int64, timezone string) (Day, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Day{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	return s.day(ctx, userID, loc, s.now().In(loc))
}

// OnDay returns the meals eaten on a local date (YYYY-MM-DD).
func (s *Service) OnDay(ctx context.Context, userID int64, timezone, date string) (Day, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Day{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	d, err := time.ParseInLocation(time.DateOnly, date, loc)
	if err != nil {
		return Day{}, &InvalidError{"the date must look like 2026-12-19"}
	}
	return s.day(ctx, userID, loc, d)
}

func (s *Service) day(ctx context.Context, userID int64, loc *time.Location, at time.Time) (Day, error) {
	start := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, loc)
	meals, err := s.repo.between(ctx, userID, start, start.AddDate(0, 0, 1))
	if err != nil {
		return Day{}, fmt.Errorf("load day: %w", err)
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

// History returns the user's days that have meals, newest first, with totals
// only: those of a month (YYYY-MM), or the latest ones when month is empty.
func (s *Service) History(ctx context.Context, userID int64, timezone, month string) ([]Day, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return nil, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	from, to, err := monthRange(month, loc)
	if err != nil {
		return nil, err
	}
	days, err := s.repo.history(ctx, userID, timezone, from, to, historyDays)
	if err != nil {
		return nil, fmt.Errorf("load history: %w", err)
	}
	return days, nil
}

// Recent is a meal eaten before, to add again.
type Recent struct {
	Name      string
	Nutrition Nutrition
	Origins   []string
}

// Recent lists what the user ate in the last half year, one entry per name.
func (s *Service) Recent(ctx context.Context, userID int64) ([]Recent, error) {
	list, err := s.repo.recent(ctx, userID, s.now().AddDate(0, 0, -recentDays), recentMeals)
	if err != nil {
		return nil, fmt.Errorf("load recent meals: %w", err)
	}
	return list, nil
}

// monthRange is the start of a local month (YYYY-MM) and of the next one. An
// empty month gives nil times: no limit.
func monthRange(month string, loc *time.Location) (from, to *time.Time, err error) {
	if month == "" {
		return nil, nil, nil
	}
	start, err := time.ParseInLocation("2006-01", month, loc)
	if err != nil {
		return nil, nil, &InvalidError{"the month must look like 2026-12"}
	}
	end := start.AddDate(0, 1, 0)
	return &start, &end, nil
}

// ErrLastItem means the item is the meal's only one: delete the meal instead.
var ErrLastItem = errors.New("last item of the meal")

// Edit changes a meal's slot and the items listed in m.Items (by id); other
// items stay as they are. Items in m.RemoveItems are deleted in the same
// transaction (ErrLastItem if none would be left). With neither it edits the meal's only item
// from m's name and numbers. The id and thumbnail never change; the origins change only when m.SetOrigins.
// A date (YYYY-MM-DD) other than the meal's own day moves it there; an empty one
// leaves it where it is.
func (s *Service) Edit(ctx context.Context, userID int64, timezone, date string, m Meal) (Meal, error) {
	if len(m.Items) > maxItems {
		return Meal{}, &InvalidError{"a meal needs 1 to 20 items"}
	}
	var okOrigins bool
	if m.Origins, okOrigins = NormalizeOrigins(m.Origins); !okOrigins {
		return Meal{}, errOrigin
	}
	if len(m.Items) == 0 && len(m.RemoveItems) == 0 {
		if err := validate(m); err != nil {
			return Meal{}, err
		}
		m.Name = strings.TrimSpace(m.Name)
	}
	for i, it := range m.Items {
		it.Name = strings.TrimSpace(it.Name)
		m.Items[i] = it
		if err := validate(Meal{ID: m.ID, Name: it.Name, Slot: m.Slot, Nutrition: it.Nutrition}); err != nil {
			return Meal{}, err
		}
	}
	if len(m.Items) > 0 || len(m.RemoveItems) > 0 {
		if err := validate(Meal{ID: m.ID, Name: "x", Slot: m.Slot}); err != nil {
			return Meal{}, err
		}
	}
	var moved *time.Time
	if date != "" {
		at, err := s.eatenAt(timezone, date, m.Slot)
		if err != nil {
			return Meal{}, err
		}
		moved = &at
	}
	saved, err := s.repo.edit(ctx, userID, m, timezone, date, moved)
	if err != nil {
		return Meal{}, fmt.Errorf("edit meal: %w", err)
	}
	return saved, nil
}

// RemoveItem deletes one item of a meal and returns the meal as it is now.
// Removing the only item returns ErrLastItem and changes nothing.
func (s *Service) RemoveItem(ctx context.Context, userID int64, mealID string, itemID int64) (Meal, error) {
	if !uuidPattern.MatchString(mealID) {
		return Meal{}, ErrNotFound
	}
	saved, err := s.repo.removeItem(ctx, userID, mealID, itemID)
	if err != nil {
		return Meal{}, fmt.Errorf("remove item: %w", err)
	}
	return saved, nil
}

// Delete removes a meal with its items (and its thumbnail, which lives on the meal row).
func (s *Service) Delete(ctx context.Context, userID int64, id string) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	if err := s.repo.delete(ctx, userID, id); err != nil {
		return fmt.Errorf("delete meal: %w", err)
	}
	return nil
}

func validate(m Meal) error {
	if !uuidPattern.MatchString(m.ID) {
		return &InvalidError{"the meal id must be a UUID"}
	}
	name := strings.TrimSpace(m.Name)
	if name == "" || utf8.RuneCountInString(name) > MaxNameLen {
		return &InvalidError{"the meal name must be 1 to 100 characters"}
	}
	switch m.Slot {
	case Breakfast, Lunch, Dinner, Snack:
	default:
		return &InvalidError{"choose breakfast, lunch, dinner or snack"}
	}
	if _, ok := NormalizeOrigins(m.Origins); !ok {
		return errOrigin
	}
	n := m.Nutrition
	if n.Kcal < 0 || n.Kcal > MaxKcal {
		return &InvalidError{"calories must be between 0 and 5000"}
	}
	for label, v := range map[string]int{"protein": n.ProteinTenths, "carbs": n.CarbsTenths, "fat": n.FatTenths} {
		if v < 0 || v > MaxTenthsGram {
			return &InvalidError{label + " must be between 0 and 1000 g"}
		}
	}
	return nil
}
