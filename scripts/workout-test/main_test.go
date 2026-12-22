package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const testKey = "sk-ant-test-key-do-not-leak"

const claudeReply = `{"content":[{"type":"tool_use","name":"report_workout","input":{"name":"Swimming","met":5.8}}]}`

func fakes(t *testing.T) (claudeURL, oembedURL string, prompts *[]string) {
	t.Helper()
	var seen []string
	claude := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != testKey {
			http.Error(w, "no key", http.StatusUnauthorized)
			return
		}
		b, _ := io.ReadAll(r.Body)
		seen = append(seen, string(b))
		_, _ = io.WriteString(w, claudeReply)
	}))
	oembed := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.URL.RawQuery, "dQw4w9WgXcQ") {
			http.Error(w, "gone", http.StatusNotFound)
			return
		}
		_, _ = io.WriteString(w, `{"title":"20 min HIIT","author_name":"Fit Co"}`)
	}))
	t.Cleanup(claude.Close)
	t.Cleanup(oembed.Close)
	return claude.URL, oembed.URL, &seen
}

func TestRunSavesRawRepliesWithoutTheKey(t *testing.T) {
	claudeURL, oembedURL, prompts := fakes(t)
	out := t.TempDir()
	var stdout bytes.Buffer
	env := func(k string) string {
		if k == "ANTHROPIC_API_KEY" {
			return testKey
		}
		return ""
	}
	err := run(context.Background(), []string{
		"-out", out, "-base-url", claudeURL, "-oembed-url", oembedURL,
		"https://youtu.be/dQw4w9WgXcQ?t=90", "swimming", "lari pagi 5 km",
	}, env, &stdout)
	if err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob(filepath.Join(out, "*"))
	if len(files) != 4 { // 3 claude replies + 1 oembed reply
		t.Fatalf("saved %d files, want 4: %v", len(files), files)
	}
	for _, f := range files {
		b, _ := os.ReadFile(f)
		if strings.Contains(string(b), testKey) {
			t.Errorf("%s holds the key", f)
		}
	}
	if !strings.Contains(stdout.String(), out) {
		t.Errorf("output does not say where files were saved: %s", stdout.String())
	}
	if strings.Contains(stdout.String(), testKey) {
		t.Error("output holds the key")
	}
	if !strings.Contains((*prompts)[0], "video title: 20 min HIIT") || !strings.Contains((*prompts)[0], "channel: Fit Co") {
		t.Errorf("the link's title and channel did not reach the prompt")
	}
	if strings.Contains((*prompts)[0], "youtu.be") {
		t.Errorf("the link itself went to the AI")
	}
}

func TestRunNeedsTheKeyFromTheEnvironment(t *testing.T) {
	err := run(context.Background(), []string{"swimming"}, func(string) string { return "" }, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "ANTHROPIC_API_KEY") {
		t.Errorf("err = %v, want a hint about ANTHROPIC_API_KEY", err)
	}
}

func TestRunKeepsGoingWhenALookupFails(t *testing.T) {
	claudeURL, oembedURL, _ := fakes(t)
	out := t.TempDir()
	var stdout bytes.Buffer
	err := run(context.Background(), []string{
		"-out", out, "-base-url", claudeURL, "-oembed-url", oembedURL,
		"https://youtu.be/aaaaaaaaaaa", "swimming",
	}, func(string) string { return testKey }, &stdout)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(stdout.String(), "lookup failed") {
		t.Errorf("output does not report the failed lookup: %s", stdout.String())
	}
}

func TestVideoID(t *testing.T) {
	for in, want := range map[string]string{
		"https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5": "dQw4w9WgXcQ",
		"https://youtube.com/shorts/dQw4w9WgXcQ":          "dQw4w9WgXcQ",
		"https://youtu.be/dQw4w9WgXcQ?t=90":               "dQw4w9WgXcQ",
		"https://m.youtube.com/live/dQw4w9WgXcQ":          "dQw4w9WgXcQ",
		"https://example.com/watch?v=dQw4w9WgXcQ":         "",
		"swimming": "",
	} {
		if got := videoID(in); got != want {
			t.Errorf("videoID(%q) = %q, want %q", in, got, want)
		}
	}
}
