package workouts

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
)

// Video is what YouTube's oEmbed tells about a video: title and channel, not length.
type Video struct {
	Title   string
	Channel string
}

// Lookup finds a video's title and channel from its ID alone.
type Lookup interface {
	Video(ctx context.Context, videoID string) (Video, error)
}

// OEmbed asks YouTube's oEmbed address. The request is built here from the
// video ID only: a user-supplied URL is never fetched.
type OEmbed struct {
	baseURL string
	http    *http.Client
}

// NewOEmbed returns a lookup against YouTube.
func NewOEmbed(client *http.Client) *OEmbed {
	if client == nil {
		client = http.DefaultClient
	}
	return &OEmbed{baseURL: "https://www.youtube.com/oembed", http: client}
}

// Video returns the title and channel of the video.
func (o *OEmbed) Video(ctx context.Context, videoID string) (Video, error) {
	if !idPattern.MatchString(videoID) {
		return Video{}, errors.New("not a video ID")
	}
	q := url.Values{"url": {"https://www.youtube.com/watch?v=" + videoID}, "format": {"json"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, o.baseURL+"?"+q.Encode(), nil)
	if err != nil {
		return Video{}, fmt.Errorf("build request: %w", err)
	}
	resp, err := o.http.Do(req)
	if err != nil {
		return Video{}, fmt.Errorf("oembed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return Video{}, fmt.Errorf("oembed returned status %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Video{}, fmt.Errorf("read oembed: %w", err)
	}
	return parseOEmbed(raw)
}

func parseOEmbed(raw []byte) (Video, error) {
	var body struct {
		Title      string `json:"title"`
		AuthorName string `json:"author_name"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		return Video{}, fmt.Errorf("parse oembed: %w", err)
	}
	if body.Title == "" {
		return Video{}, errors.New("oembed has no title")
	}
	return Video{Title: body.Title, Channel: body.AuthorName}, nil
}

// FixtureLookup replays the recorded oEmbed reply for any video ID, so tests
// and the QA stack never reach YouTube.
type FixtureLookup struct {
	Dir string
}

// Video returns the recorded title and channel.
func (f FixtureLookup) Video(_ context.Context, _ string) (Video, error) {
	raw, err := readFixture(f.Dir, fixtureOEmbed)
	if err != nil {
		return Video{}, err
	}
	return parseOEmbed(raw)
}
