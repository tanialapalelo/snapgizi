package scan

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/snapgizi/internal/meals"
)

// Limits from spec §5.
const (
	MaxPhotos   = 3
	DailyCap    = 15
	MaxNoteLen  = 200
	maxPhotoLen = 4 << 20 // a 1600 px JPEG is a few hundred KB; this is generous
)

var (
	// ErrTooManyPhotos means more than MaxPhotos photos, or none.
	ErrTooManyPhotos = errors.New("1 to 3 photos per meal")
	// ErrInvalidOrigin means an origin is not one of the three known values.
	ErrInvalidOrigin = errors.New("origin must be home_cooked, restaurant or packaged")
	// ErrNoteTooLong means the note has more than MaxNoteLen characters.
	ErrNoteTooLong = errors.New("the note must be at most 200 characters")
	// ErrCapReached means the user used all of today's scans.
	ErrCapReached = errors.New("daily scan limit reached")
	// ErrUnavailable means no AI is configured on this server.
	ErrUnavailable = errors.New("scanning is not set up")
	// ErrAnalysis means the AI call failed or its answer was unusable.
	ErrAnalysis = errors.New("the AI could not read the photos")
)

// Outcome is what a scan returns: the AI's reading and the thumbnail made
// from the first photo.
type Outcome struct {
	Result    Result
	Thumbnail []byte
}

// Service runs scans. Photos are only ever held in memory for the call.
type Service struct {
	ai   Analyzer
	repo repository
	now  func() time.Time
}

// New returns a Service. ai may be nil when no key is configured; scans then
// fail with ErrUnavailable and the app offers manual entry.
func New(db *pgxpool.Pool, ai Analyzer, now func() time.Time) *Service {
	return &Service{ai: ai, repo: repository{db: db}, now: now}
}

// Scan reads 1 to 3 JPEG photos in one AI call. It counts as one scan toward
// the user's cap for their local day, however many photos it has. A failed AI
// call still counts: the cap protects the bill, and a retry is a new call.
func (s *Service) Scan(ctx context.Context, userID int64, timezone string, photos [][]byte, hints Hints) (Outcome, error) {
	hints.Note = strings.TrimSpace(hints.Note)
	origins, validOrigins := meals.NormalizeOrigins(hints.Origins)
	if !validOrigins {
		return Outcome{}, ErrInvalidOrigin
	}
	hints.Origins = origins
	if utf8.RuneCountInString(hints.Note) > MaxNoteLen {
		return Outcome{}, ErrNoteTooLong
	}
	if len(photos) < 1 || len(photos) > MaxPhotos {
		return Outcome{}, ErrTooManyPhotos
	}
	if s.ai == nil {
		return Outcome{}, ErrUnavailable
	}
	for _, p := range photos {
		if len(p) > maxPhotoLen {
			return Outcome{}, ErrNotJPEG
		}
	}
	thumb, err := Thumbnail(photos[0], MaxPhotoPixels)
	if err != nil {
		return Outcome{}, err
	}
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return Outcome{}, fmt.Errorf("load timezone %q: %w", timezone, err)
	}
	ok, err := s.repo.useScan(ctx, userID, s.now().In(loc).Format(time.DateOnly), DailyCap)
	if err != nil {
		return Outcome{}, fmt.Errorf("count scan: %w", err)
	}
	if !ok {
		return Outcome{}, ErrCapReached
	}
	res, err := s.ai.Analyze(ctx, photos, buildPrompt(hints))
	if err != nil {
		return Outcome{}, fmt.Errorf("%w: %w", ErrAnalysis, err)
	}
	return Outcome{Result: res, Thumbnail: thumb}, nil
}
