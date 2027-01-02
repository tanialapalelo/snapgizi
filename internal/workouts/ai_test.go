package workouts

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestClaude_LogsTokensButNothingTyped(t *testing.T) {
	reply, err := os.ReadFile("../../testdata/ai-fixtures/workout-indonesian-claude.json")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(reply) }))
	defer srv.Close()
	var out bytes.Buffer
	c := NewClaude("secret-key", "some-model", srv.Client(), slog.New(slog.NewJSONHandler(&out, nil)))
	c.baseURL = srv.URL
	if _, err := c.Analyze(context.Background(), Prompt{User: "my private run"}); err != nil {
		t.Fatal(err)
	}
	log := out.String()
	if !strings.Contains(log, `"feature":"workout","model":"some-model","input_tokens":839,"output_tokens":76`) {
		t.Errorf("log = %s, want the recording's 839 and 76 tokens", log)
	}
	for _, never := range []string{"private", "secret-key", "Lari"} {
		if strings.Contains(log, never) {
			t.Errorf("log = %s, must not hold %q", log, never)
		}
	}
}
