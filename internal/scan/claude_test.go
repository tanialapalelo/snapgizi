package scan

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
	reply, err := os.ReadFile("../../testdata/ai-fixtures/two-photos-readable-label.json")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(reply) }))
	defer srv.Close()
	for _, tc := range []struct {
		feature string
		photos  [][]byte
	}{{"scan", [][]byte{{1}}}, {"describe", nil}} {
		var out bytes.Buffer
		c := NewClaude("secret-key", "some-model", srv.Client(), slog.New(slog.NewJSONHandler(&out, nil)))
		c.baseURL = srv.URL
		res, err := c.Analyze(context.Background(), tc.photos, Prompt{User: "my private note"})
		if err != nil {
			t.Fatal(err)
		}
		log := out.String()
		for _, want := range []string{`"msg":"ai call"`, `"feature":"` + tc.feature + `"`, `"model":"some-model"`, `"input_tokens":`, `"output_tokens":`} {
			if !strings.Contains(log, want) {
				t.Errorf("log = %s, lacks %s", log, want)
			}
		}
		if strings.Contains(log, `_tokens":0`) {
			t.Errorf("log = %s, want the tokens of the recording", log)
		}
		for _, never := range []string{"private", "secret-key", res.Items[0].Name} {
			if strings.Contains(log, never) {
				t.Errorf("log = %s, must not hold %q", log, never)
			}
		}
	}
}
