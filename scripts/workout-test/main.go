// Command workout-test sends a few workout descriptions (a YouTube link, a
// short text, an Indonesian sentence) through the workout estimate prompt and
// saves each raw Claude reply and oEmbed reply for review. The maintainer runs
// it on a laptop with a local API key; CI never calls the API.
//
//	ANTHROPIC_API_KEY=... go run ./scripts/workout-test "https://youtu.be/ID" "swimming" "lari pagi 5 km"
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

func main() {
	if err := run(context.Background(), os.Args[1:], os.Getenv, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "workout-test:", err)
		os.Exit(1)
	}
}

const anthropicVersion = "2023-06-01"

func run(ctx context.Context, args []string, getenv func(string) string, stdout io.Writer) error {
	fs := flag.NewFlagSet("workout-test", flag.ContinueOnError)
	out := fs.String("out", "scripts/workout-test/results", "folder for the raw replies")
	model := fs.String("model", "claude-haiku-5-5", "model ID")
	baseURL := fs.String("base-url", "https://api.anthropic.com", "API base URL (tests point this at a fake server)")
	oembedURL := fs.String("oembed-url", "https://www.youtube.com/oembed", "oEmbed URL (tests point this at a fake server)")
	if err := fs.Parse(args); err != nil {
		return fmt.Errorf("parse flags: %w", err)
	}
	inputs := fs.Args()
	if len(inputs) == 0 {
		return errors.New("give at least one input: a YouTube link or a description")
	}
	key := getenv("ANTHROPIC_API_KEY")
	if key == "" {
		return errors.New("set ANTHROPIC_API_KEY in your environment")
	}
	if err := os.MkdirAll(*out, 0o750); err != nil {
		return fmt.Errorf("create output folder: %w", err)
	}
	httpc := &http.Client{Timeout: time.Minute}
	for i, input := range inputs {
		stem := fmt.Sprintf("%02d", i+1)
		in := workouts.Input{Text: input}
		if id := videoID(input); id != "" {
			raw, title, channel, err := lookup(ctx, httpc, *oembedURL, id)
			if len(raw) > 0 {
				if serr := save(*out, stem+"-oembed.json", raw); serr != nil {
					return serr
				}
			}
			if err != nil {
				_, _ = fmt.Fprintf(stdout, "%s: lookup failed: %v\n", stem, err)
				continue
			}
			in = workouts.Input{VideoTitle: title, Channel: channel}
		}
		raw, err := estimate(ctx, httpc, *baseURL, key, *model, in)
		if len(raw) > 0 {
			if serr := save(*out, stem+"-claude.json", raw); serr != nil {
				return serr
			}
		}
		if err != nil {
			_, _ = fmt.Fprintf(stdout, "%s: %v\n", stem, scrub(err, key))
			continue
		}
		est, err := workouts.ParseResponse(raw)
		if err != nil {
			_, _ = fmt.Fprintf(stdout, "%s: reply refused: %v\n", stem, err)
			continue
		}
		_, _ = fmt.Fprintf(stdout, "%s: %s, MET %.1f\n", stem, est.Name, float64(est.METTenths)/10)
	}
	_, _ = fmt.Fprintf(stdout, "Raw replies saved in %s\n", *out)
	return nil
}

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

// videoID takes the video ID from the link shapes of spec section 5, or "".
func videoID(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return ""
	}
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	var id string
	switch host {
	case "youtu.be":
		id = strings.TrimPrefix(u.Path, "/")
	case "youtube.com", "m.youtube.com":
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		switch {
		case u.Path == "/watch":
			id = u.Query().Get("v")
		case len(parts) == 2 && (parts[0] == "shorts" || parts[0] == "live"):
			id = parts[1]
		}
	}
	if !idPattern.MatchString(id) {
		return ""
	}
	return id
}

// lookup asks oEmbed for the title and channel of a video ID. The request is
// built here from the ID only.
func lookup(ctx context.Context, c *http.Client, base, id string) (raw []byte, title, channel string, err error) {
	q := url.Values{"url": {"https://www.youtube.com/watch?v=" + id}, "format": {"json"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+q.Encode(), nil)
	if err != nil {
		return nil, "", "", fmt.Errorf("build request: %w", err)
	}
	resp, err := c.Do(req)
	if err != nil {
		return nil, "", "", fmt.Errorf("oembed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err = io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, "", "", fmt.Errorf("read oembed: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return raw, "", "", fmt.Errorf("oembed returned status %d", resp.StatusCode)
	}
	var body struct {
		Title  string `json:"title"`
		Author string `json:"author_name"`
	}
	if err := json.Unmarshal(raw, &body); err != nil || body.Title == "" {
		return raw, "", "", errors.New("oembed reply has no title")
	}
	return raw, body.Title, body.Author, nil
}

// estimate makes the one Claude call and returns the raw body. The key is only
// ever sent as a header.
func estimate(ctx context.Context, c *http.Client, base, key, model string, in workouts.Input) ([]byte, error) {
	reqBody, err := json.Marshal(workouts.BuildRequest(model, workouts.BuildPrompt(in)))
	if err != nil {
		return nil, fmt.Errorf("encode request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/v1/messages", bytes.NewReader(reqBody))
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("x-api-key", key)
	req.Header.Set("anthropic-version", anthropicVersion)
	req.Header.Set("content-type", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call claude: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return raw, fmt.Errorf("claude returned status %d", resp.StatusCode)
	}
	return raw, nil
}

func save(dir, name string, raw []byte) error {
	if err := os.WriteFile(filepath.Join(dir, name), raw, 0o600); err != nil {
		return fmt.Errorf("save %s: %w", name, err)
	}
	return nil
}

// scrub makes sure a printed error never carries the key.
func scrub(err error, key string) error {
	return errors.New(strings.ReplaceAll(err.Error(), key, "[key]"))
}
