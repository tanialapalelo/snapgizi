package workouts

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Limits from spec section 5, Workouts.
const (
	DailyCap   = 15  // AI estimates per user and local day, apart from meal scans
	MaxTextLen = 200 // characters of the one input field
	MinMinutes = 1
	MaxMinutes = 600
	maxKcal    = 20000 // a typo guard for hand-typed kcal
	// HistoryDays is how many past days History lists at most.
	HistoryDays = 90
)

var (
	// ErrNotFound means the user has no workout with that id.
	ErrNotFound = errors.New("workout not found")
	// ErrIDTaken means the workout id already belongs to someone else.
	ErrIDTaken = errors.New("workout id belongs to another user")
	// ErrWeightNeeded means kcal need a body weight and none is logged yet.
	ErrWeightNeeded = errors.New("a weight is needed to estimate kcal")
	// ErrCapReached means the user used all of today's estimates.
	ErrCapReached = errors.New("daily estimate limit reached")
	// ErrUnavailable means no AI is configured on this server.
	ErrUnavailable = errors.New("workout estimates are not set up")
	// ErrAnalysis means the AI call failed or its answer was unusable.
	ErrAnalysis = errors.New("the AI could not estimate the workout")
	// ErrVideoLookup means the video title could not be found and there is no note to go on.
	ErrVideoLookup = errors.New("the video could not be looked up")
)

// InvalidError says why an input was refused, in words for the user.
type InvalidError struct{ Message string }

func (e *InvalidError) Error() string { return e.Message }

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Workout is one saved entry. METTenths and WeightTenths are 0 for a
// hand-typed entry, whose kcal is typed too.
type Workout struct {
	ID           string
	DoneAt       time.Time
	Name         string
	VideoID      string
	Minutes      int
	METTenths    int
	HadNote      bool
	WeightTenths int // body weight in tenths of a kg the kcal was computed with
	Kcal         int
}

// Day is one local day's workouts and their total.
type Day struct {
	Workouts  []Workout
	TotalKcal int
}

// Service owns the workout rules. ai and lookup may be nil (no AI configured).
type Service struct {
	ai     Analyzer
	lookup Lookup
	repo   repository
	now    func() time.Time
	log    *slog.Logger
}

// New returns a Service. ai may be nil when no key is configured: estimates
// then fail with ErrUnavailable and the user types the workout by hand.
func New(db *pgxpool.Pool, ai Analyzer, lookup Lookup, now func() time.Time) *Service {
	return &Service{ai: ai, lookup: lookup, repo: repository{db: db}, now: now, log: slog.Default()}
}

// KcalBurned is MET x weight (kg) x minutes / 60 in integers, rounded to the
// nearest 10. With MET and weight in tenths, that is met x weight x minutes / 6000.
func KcalBurned(metTenths, weightTenths, minutes int) int {
	return (metTenths*weightTenths*minutes + 30000) / 60000 * 10
}

// Proposal is what an estimate returns. Nothing is saved.
type Proposal struct {
	Name      string
	METTenths int
	VideoID   string
	// HadNote is true when the user wrote words beside (or instead of) a link.
	HadNote bool
	// Minutes is the requested minutes, or the link's start time rounded; 0 when neither is known.
	Minutes int
	// FromLink is true when Minutes came from the link's start time.
	FromLink bool
	// WeightTenths is the latest logged weight; 0 when none is logged: the app
	// asks for one first.
	WeightTenths int
	// Kcal is for Minutes; 0 until minutes and a weight are known.
	Kcal int
	// Reused is true when an earlier entry of the same video answered, with no AI call.
	Reused bool
}

// Estimate reads a typed entry (words, a YouTube link, or both) and asks the
// AI for a name and a MET value. It saves nothing. A video logged before
// without a note, now without a note, is answered from the earlier entry: no
// lookup, no AI call, no use of the daily cap.
func (s *Service) Estimate(ctx context.Context, userID int64, timezone, text string, minutes int) (Proposal, error) {
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > MaxTextLen {
		return Proposal{}, &InvalidError{"write 1 to 200 characters: a YouTube link, or what you did"}
	}
	if minutes != 0 && (minutes < MinMinutes || minutes > MaxMinutes) {
		return Proposal{}, errMinutes
	}
	if s.ai == nil {
		return Proposal{}, ErrUnavailable
	}
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Proposal{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	today := s.now().In(loc).Format(time.DateOnly)
	link := ParseLink(text)
	p := Proposal{VideoID: link.VideoID, HadNote: link.Note != "", Minutes: link.StartMinutes()}
	p.FromLink = p.Minutes > 0
	if minutes != 0 {
		p.Minutes, p.FromLink = minutes, false
	}
	if p.WeightTenths, err = s.repo.latestWeight(ctx, userID, today); err != nil {
		return Proposal{}, err
	}

	in := Input{Text: link.Note}
	if link.VideoID != "" {
		if !p.HadNote {
			name, met, ok, err := s.repo.earlierVideo(ctx, userID, link.VideoID)
			if err != nil {
				return Proposal{}, err
			}
			if ok {
				p.Name, p.METTenths, p.Reused = name, met, true
				return s.withKcal(p), nil
			}
		}
		v, err := s.lookupVideo(ctx, link.VideoID)
		switch {
		case err == nil:
			in.VideoTitle, in.Channel = v.Title, v.Channel
		case p.HadNote:
			// Estimate from the note alone. The error is not logged with the video.
		default:
			return Proposal{}, ErrVideoLookup
		}
	}

	ok, err := s.repo.useEstimate(ctx, userID, today, DailyCap)
	if err != nil {
		return Proposal{}, fmt.Errorf("count estimate: %w", err)
	}
	if !ok {
		return Proposal{}, ErrCapReached
	}
	est, err := s.ai.Analyze(ctx, BuildPrompt(in))
	if err != nil {
		return Proposal{}, fmt.Errorf("%w: %w", ErrAnalysis, err)
	}
	p.Name, p.METTenths = est.Name, est.METTenths
	return s.withKcal(p), nil
}

func (s *Service) lookupVideo(ctx context.Context, id string) (Video, error) {
	if s.lookup == nil {
		return Video{}, errors.New("no video lookup")
	}
	v, err := s.lookup.Video(ctx, id)
	if err != nil {
		s.log.WarnContext(ctx, "video lookup failed") // not the error: it can carry the video's URL
		return Video{}, fmt.Errorf("lookup video: %w", err)
	}
	return v, nil
}

func (s *Service) withKcal(p Proposal) Proposal {
	if p.Minutes > 0 && p.WeightTenths > 0 {
		p.Kcal = KcalBurned(p.METTenths, p.WeightTenths, p.Minutes)
	}
	return p
}

var errMinutes = &InvalidError{"minutes must be 1 to 600"}

// Entry is what the app sends to save a workout. METTenths 0 means hand-typed:
// then Kcal is the typed number; otherwise the server computes it.
type Entry struct {
	ID        string
	Name      string
	VideoID   string
	Minutes   int
	METTenths int
	HadNote   bool
	Kcal      int
	KcalSet   bool
}

func (e Entry) validate() error {
	if !uuidPattern.MatchString(e.ID) {
		return &InvalidError{"the workout id must be a UUID"}
	}
	if err := validateEdit(e.Name, e.Minutes); err != nil {
		return err
	}
	if e.VideoID != "" && !idPattern.MatchString(e.VideoID) {
		return &InvalidError{"that is not a YouTube video id"}
	}
	switch {
	case e.METTenths == 0:
		return validateKcal(e.Kcal, e.KcalSet)
	case e.METTenths < int(MinMET*10) || e.METTenths > int(MaxMET*10):
		return &InvalidError{"the MET value must be 1.0 to 18.0"}
	}
	return nil
}

func validateEdit(name string, minutes int) error {
	if n := utf8.RuneCountInString(strings.TrimSpace(name)); n < 1 || n > MaxNameLen {
		return &InvalidError{"the name must be 1 to 60 characters"}
	}
	if minutes < MinMinutes || minutes > MaxMinutes {
		return errMinutes
	}
	return nil
}

func validateKcal(kcal int, set bool) error {
	if !set || kcal < 0 || kcal > maxKcal {
		return &InvalidError{"kcal must be 0 to 20000"}
	}
	return nil
}

// Save adds a workout to the user's current local day. Saving the same id
// again returns the stored workout unchanged (created is false). An entry with
// a MET needs a logged weight (ErrWeightNeeded); its kcal come from the server.
func (s *Service) Save(ctx context.Context, userID int64, timezone string, e Entry) (Workout, bool, error) {
	if err := e.validate(); err != nil {
		return Workout{}, false, err
	}
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Workout{}, false, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	now := s.now()
	w := Workout{
		ID: e.ID, DoneAt: now, Name: strings.TrimSpace(e.Name), VideoID: e.VideoID, Minutes: e.Minutes,
		METTenths: e.METTenths, HadNote: e.HadNote, Kcal: e.Kcal,
	}
	if w.METTenths != 0 {
		if w.WeightTenths, err = s.repo.latestWeight(ctx, userID, now.In(loc).Format(time.DateOnly)); err != nil {
			return Workout{}, false, err
		}
		if w.WeightTenths == 0 {
			return Workout{}, false, ErrWeightNeeded
		}
		w.Kcal = KcalBurned(w.METTenths, w.WeightTenths, w.Minutes)
	}
	saved, created, err := s.repo.add(ctx, userID, w)
	if err != nil {
		return Workout{}, false, fmt.Errorf("save workout: %w", err)
	}
	return saved, created, nil
}

// Edit changes a workout's name and minutes. With a MET the kcal are
// recalculated from the stored MET and the weight it was first computed with;
// a hand-typed workout takes the typed kcal.
func (s *Service) Edit(ctx context.Context, userID int64, id, name string, minutes, kcal int, kcalSet bool) (Workout, error) {
	if !uuidPattern.MatchString(id) {
		return Workout{}, ErrNotFound
	}
	if err := validateEdit(name, minutes); err != nil {
		return Workout{}, err
	}
	w, err := s.repo.find(ctx, userID, id)
	if err != nil {
		return Workout{}, err
	}
	w.Name, w.Minutes = strings.TrimSpace(name), minutes
	if w.METTenths != 0 {
		w.Kcal = KcalBurned(w.METTenths, w.WeightTenths, w.Minutes)
	} else {
		if err := validateKcal(kcal, kcalSet); err != nil {
			return Workout{}, err
		}
		w.Kcal = kcal
	}
	if err := s.repo.update(ctx, userID, w); err != nil {
		return Workout{}, err
	}
	return w, nil
}

// Delete removes the user's workout.
func (s *Service) Delete(ctx context.Context, userID int64, id string) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.repo.delete(ctx, userID, id)
}

// OnDay returns the workouts done on a local date (YYYY-MM-DD) and their total.
func (s *Service) OnDay(ctx context.Context, userID int64, timezone, date string) (Day, error) {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Day{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	d, err := time.ParseInLocation(time.DateOnly, date, loc)
	if err != nil {
		return Day{}, &InvalidError{"the date must look like 2026-12-19"}
	}
	list, err := s.repo.between(ctx, userID, d, d.AddDate(0, 0, 1))
	if err != nil {
		return Day{}, fmt.Errorf("load workouts: %w", err)
	}
	day := Day{Workouts: list}
	for _, w := range list {
		day.TotalKcal += w.Kcal
	}
	return day, nil
}

// Days lists the local dates that have workouts, newest first, at most
// HistoryDays: those of a month (YYYY-MM), or the latest ones when it is empty.
func (s *Service) Days(ctx context.Context, userID int64, timezone, month string) ([]string, error) {
	if _, err := time.LoadLocation(timezone); err != nil {
		return nil, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	dates, err := s.repo.days(ctx, userID, timezone, month, HistoryDays)
	if err != nil {
		return nil, fmt.Errorf("load workout days: %w", err)
	}
	return dates, nil
}
