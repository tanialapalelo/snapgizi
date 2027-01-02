package workouts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/tanialapalelo/snapgizi/internal/aiusage"
)

const anthropicVersion = "2023-06-01"

// Analyzer turns a prompt into an activity name and MET. The Claude API
// implements it for real; FixtureAnalyzer replays recorded replies.
type Analyzer interface {
	Analyze(ctx context.Context, p Prompt) (Estimate, error)
}

// Claude calls the Messages API. The key is only ever sent as a header.
type Claude struct {
	key     string
	model   string
	baseURL string
	http    *http.Client
	logger  *slog.Logger
}

// NewClaude returns a client for the given key and model. Each call's token
// counts go to logger.
func NewClaude(key, model string, client *http.Client, logger *slog.Logger) *Claude {
	if client == nil {
		client = http.DefaultClient
	}
	return &Claude{key: key, model: model, baseURL: "https://api.anthropic.com", http: client, logger: logger}
}

// Analyze sends one request and returns the parsed estimate.
func (c *Claude) Analyze(ctx context.Context, p Prompt) (Estimate, error) {
	body, err := json.Marshal(BuildRequest(c.model, p))
	if err != nil {
		return Estimate{}, fmt.Errorf("encode request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/messages", bytes.NewReader(body))
	if err != nil {
		return Estimate{}, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("x-api-key", c.key)
	req.Header.Set("anthropic-version", anthropicVersion)
	req.Header.Set("content-type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return Estimate{}, fmt.Errorf("call claude: %w", c.scrub(err))
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Estimate{}, fmt.Errorf("read response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		// The body is not logged: it can echo the user's text.
		return Estimate{}, fmt.Errorf("claude returned status %d", resp.StatusCode)
	}
	aiusage.Log(c.logger, "workout", c.model, raw)
	return ParseResponse(raw)
}

// scrub makes sure an error never carries the key.
func (c *Claude) scrub(err error) error {
	if c.key == "" {
		return err
	}
	return errors.New(strings.ReplaceAll(err.Error(), c.key, "[key]"))
}

// Recordings in testdata/ai-fixtures used by the fixture replays.
const (
	fixtureVideo      = "workout-video-claude.json"
	fixtureSwimming   = "workout-swimming-claude.json"
	fixtureIndonesian = "workout-indonesian-claude.json"
	fixtureOEmbed     = "workout-video-oembed.json"
)

// FixtureAnalyzer replays recorded Claude replies from a directory, so tests
// and the QA stack never call the paid API. It does not understand the text:
// a video title gets the video recording, words with "lari" or "pagi" the
// Indonesian one, anything else the swimming one.
type FixtureAnalyzer struct {
	Dir string
}

// Analyze returns the recorded reply that fits the input.
func (f FixtureAnalyzer) Analyze(_ context.Context, p Prompt) (Estimate, error) {
	name := fixtureSwimming
	switch user := strings.ToLower(p.User); {
	case strings.Contains(user, "\nvideo title: "):
		name = fixtureVideo
	case strings.Contains(user, "lari"), strings.Contains(user, "pagi"):
		name = fixtureIndonesian
	}
	raw, err := readFixture(f.Dir, name)
	if err != nil {
		return Estimate{}, err
	}
	return ParseResponse(raw)
}

func readFixture(dir, name string) ([]byte, error) {
	raw, err := os.ReadFile(filepath.Join(dir, name)) //nolint:gosec // the directory is set by the operator, the name is a constant
	if err != nil {
		return nil, fmt.Errorf("read fixture: %w", err)
	}
	return raw, nil
}
