package scan

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
)

// FixtureAnalyzer replays recorded Claude responses from a directory, so tests
// and the QA stack never call the paid API. It does not look at the photos:
// one photo gets the single-photo recording, several get the label recording, and a meal described in words gets
// the text one.
type FixtureAnalyzer struct {
	Dir string
}

// Recordings in testdata/ai-fixtures used by FixtureAnalyzer.
const (
	FixtureSinglePhoto = "single-photo-whole-pack-uncertain.json"
	FixtureLabel       = "two-photos-readable-label.json"
	FixtureText        = "text-meal-handwritten.json"
)

// Analyze returns the recorded response that matches the number of photos.
func (f FixtureAnalyzer) Analyze(_ context.Context, photos [][]byte, _ Prompt) (Result, error) {
	name := FixtureSinglePhoto
	switch {
	case len(photos) == 0:
		name = FixtureText
	case len(photos) > 1:
		name = FixtureLabel
	}
	raw, err := os.ReadFile(filepath.Join(f.Dir, name)) //nolint:gosec // the directory is set by the operator, the name is a constant
	if err != nil {
		return Result{}, fmt.Errorf("read fixture: %w", err)
	}
	return ParseResponse(raw)
}
