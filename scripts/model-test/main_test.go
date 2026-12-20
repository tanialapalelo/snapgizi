package main

import (
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

const testKey = "sk-ant-test-key-do-not-leak"

// toolBody builds a Messages API body whose tool call reports one item with the given kcal.
func toolBody(t *testing.T, kcal int, protein float64) string {
	t.Helper()
	input := map[string]any{
		"items": []any{map[string]any{
			"name": "nasi goreng", "portion": "1 plate", "kcal": kcal,
			"protein_g": protein, "carbs_g": 60.0, "fat_g": 20.0, "uncertain": false,
		}},
		"questions": []any{},
	}
	body, err := json.Marshal(map[string]any{
		"content": []any{map[string]any{"type": "tool_use", "name": scanToolName, "input": input}},
		"usage":   map[string]any{"input_tokens": 1000, "output_tokens": 200},
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func writeJPEG(t *testing.T, path string, w, h int) {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for x := range w {
		img.Set(x, 0, color.White)
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	if err := jpeg.Encode(f, img, nil); err != nil {
		t.Fatal(err)
	}
}

func TestParseResponse(t *testing.T) {
	got, err := parseResponse([]byte(toolBody(t, 550, 18.5)))
	if err != nil {
		t.Fatal(err)
	}
	if got.Result.totalKcal() != 550 || got.Result.Items[0].Name != "nasi goreng" {
		t.Errorf("unexpected result: %+v", got.Result)
	}
	if got.Usage.InputTokens != 1000 || got.Usage.OutputTokens != 200 {
		t.Errorf("unexpected usage: %+v", got.Usage)
	}
	if _, err := parseResponse([]byte(`{"content":[{"type":"text","text":"hi"}]}`)); err == nil {
		t.Error("want an error when there is no tool call")
	}
}

func TestSpread(t *testing.T) {
	tests := []struct {
		name    string
		kcals   []int
		wantAbs int
		wantPct float64
	}{
		{"steady", []int{500, 500, 500}, 0, 0},
		{"mean 500", []int{450, 500, 550}, 100, 20},
		{"single run", []int{400}, 0, 0},
		{"none", nil, 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			abs, pct := spread(tt.kcals)
			if abs != tt.wantAbs || pct != tt.wantPct {
				t.Errorf("spread = %d, %v; want %d, %v", abs, pct, tt.wantAbs, tt.wantPct)
			}
		})
	}
}

func TestErrorPct(t *testing.T) {
	// runs average 450 against a printed 500: 10% under.
	if got := errorPct([]float64{400, 500, 450}, 500); got != 10 {
		t.Errorf("under: got %v, want 10", got)
	}
	// runs average 330 against a printed 300: 10% over, still a positive error.
	if got := errorPct([]float64{330}, 300); got < 9.99 || got > 10.01 {
		t.Errorf("over: got %v, want 10", got)
	}
}

func TestCost(t *testing.T) {
	// 1000 in x $3/M + 200 out x $15/M = $0.003 + $0.003
	got := price{in: 3, out: 15}.cost(usage{InputTokens: 1000, OutputTokens: 200})
	if got < 0.005999 || got > 0.006001 {
		t.Errorf("cost = %v, want 0.006", got)
	}
}

func TestShrinkLongSide(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 3200, 2400))
	got := shrink(src, 1600).Bounds()
	if got.Dx() != 1600 || got.Dy() != 1200 {
		t.Errorf("got %dx%d, want 1600x1200", got.Dx(), got.Dy())
	}
	small := image.NewRGBA(image.Rect(0, 0, 800, 600))
	if b := shrink(small, 1600).Bounds(); b.Dx() != 800 || b.Dy() != 600 {
		t.Errorf("small photo was resized to %dx%d", b.Dx(), b.Dy())
	}
}

func TestReadLabels(t *testing.T) {
	path := filepath.Join(t.TempDir(), "labels.csv")
	if err := os.WriteFile(path, []byte("file,kcal,protein_g\nmie.jpg,380,8.5\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := readLabels(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got["mie.jpg"] != (label{kcal: 380, proteinG: 8.5}) {
		t.Errorf("labels = %+v", got)
	}
}

func TestRunAgainstFakeServer(t *testing.T) {
	var calls atomic.Int32
	var gotKey, gotImage atomic.Value
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := calls.Add(1)
		gotKey.Store(r.Header.Get("x-api-key"))
		body, _ := io.ReadAll(r.Body)
		gotImage.Store(strings.Contains(string(body), `"media_type":"image/jpeg"`))
		// kcal alternates 450 / 550 so the spread is 100 kcal on a mean of 500.
		kcal := 450 + int(n%2)*100
		_, _ = io.WriteString(w, toolBody(t, kcal, 10))
	}))
	t.Cleanup(srv.Close)

	dir := t.TempDir()
	photos := filepath.Join(dir, "photos")
	if err := os.Mkdir(photos, 0o750); err != nil {
		t.Fatal(err)
	}
	writeJPEG(t, filepath.Join(photos, "mie.jpg"), 64, 48)
	labels := filepath.Join(dir, "labels.csv")
	if err := os.WriteFile(labels, []byte("mie.jpg,400,10\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "results")

	var stdout strings.Builder
	env := func(k string) string {
		if k == "ANTHROPIC_API_KEY" {
			return testKey
		}
		return ""
	}
	err := runTest(context.Background(), []string{
		"-photos", photos, "-labels", labels, "-out", out, "-runs", "2", "-base-url", srv.URL,
		"-haiku", "model-a", "-sonnet", "model-b",
	}, env, &stdout)
	if err != nil {
		t.Fatal(err)
	}

	if got := calls.Load(); got != 4 { // 1 photo x 2 models x 2 runs
		t.Errorf("api calls = %d, want 4", got)
	}
	if gotKey.Load() != testKey {
		t.Error("key was not sent as x-api-key")
	}
	if gotImage.Load() != true {
		t.Error("request had no JPEG image")
	}
	for _, want := range []string{"mie.jpg | model-a", "nasi goreng", "[550 450]", "spread: 100 kcal (20.0% of mean)", "kcal error 25.0%", "Summary per model", "model-b: average spread"} {
		if !strings.Contains(stdout.String(), want) && !strings.Contains(stdout.String(), strings.Replace(want, "[550 450]", "[450 550]", 1)) {
			t.Errorf("report is missing %q:\n%s", want, stdout.String())
		}
	}

	csvBytes, err := os.ReadFile(filepath.Join(out, "recognition.csv"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(csvBytes), "photo,model,item name,correct\n") || !strings.Contains(string(csvBytes), "mie.jpg,model-a,nasi goreng,\n") {
		t.Errorf("recognition.csv = %q", csvBytes)
	}
	if _, err := os.Stat(filepath.Join(out, "raw", "model-a", "mie-run1.json")); err != nil {
		t.Errorf("raw response not kept: %v", err)
	}

	// The key must not show up in the printed report or in any file written.
	if strings.Contains(stdout.String(), testKey) {
		t.Error("key printed to stdout")
	}
	err = filepath.WalkDir(out, func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, rerr := os.ReadFile(p)
		if rerr != nil {
			return rerr
		}
		if strings.Contains(string(b), testKey) {
			t.Errorf("key written to %s", p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestRunNeedsKey(t *testing.T) {
	err := runTest(context.Background(), []string{"-photos", t.TempDir()}, func(string) string { return "" }, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "ANTHROPIC_API_KEY") {
		t.Errorf("err = %v", err)
	}
}

func TestFailedCallKeyScrubbed(t *testing.T) {
	err := scrub(stringErr("boom "+testKey), testKey)
	if strings.Contains(err.Error(), testKey) {
		t.Error("key survived scrub")
	}
}

type stringErr string

func (e stringErr) Error() string { return string(e) }

func testEnv(k string) string {
	if k == "ANTHROPIC_API_KEY" {
		return testKey
	}
	return ""
}

// countImages reports how many image blocks a Messages API request carries.
func countImages(t *testing.T, body []byte) int {
	t.Helper()
	var req struct {
		Messages []struct {
			Content []struct {
				Type string `json:"type"`
			} `json:"content"`
		} `json:"messages"`
	}
	if err := json.Unmarshal(body, &req); err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, c := range req.Messages[0].Content {
		if c.Type == "image" {
			n++
		}
	}
	return n
}

func TestMultiPhotoMeals(t *testing.T) {
	var mu sync.Mutex
	var imageCounts []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		imageCounts = append(imageCounts, countImages(t, body))
		mu.Unlock()
		_, _ = io.WriteString(w, toolBody(t, 300, 8))
	}))
	t.Cleanup(srv.Close)

	dir := t.TempDir()
	photos := filepath.Join(dir, "photos")
	for _, d := range []string{"mie-instan", "too-many", "empty"} {
		if err := os.MkdirAll(filepath.Join(photos, d), 0o750); err != nil {
			t.Fatal(err)
		}
	}
	writeJPEG(t, filepath.Join(photos, "nasi.jpg"), 64, 48)
	writeJPEG(t, filepath.Join(photos, "mie-instan", "1-front.jpg"), 64, 48)
	writeJPEG(t, filepath.Join(photos, "mie-instan", "2-label.jpg"), 64, 48)
	for _, n := range []string{"a", "b", "c", "d"} {
		writeJPEG(t, filepath.Join(photos, "too-many", n+".jpg"), 32, 32)
	}
	labels := filepath.Join(dir, "labels.csv")
	if err := os.WriteFile(labels, []byte("mie-instan,400,10\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "results")

	var stdout strings.Builder
	err := runTest(context.Background(), []string{
		"-photos", photos, "-labels", labels, "-out", out, "-runs", "2", "-base-url", srv.URL,
		"-haiku", "model-a", "-sonnet", "model-b",
	}, testEnv, &stdout)
	if err != nil {
		t.Fatal(err)
	}

	// nasi.jpg: 1 image; mie-instan: 2 images in one request; 2 models x 2 runs each.
	ones, twos := 0, 0
	for _, n := range imageCounts {
		switch n {
		case 1:
			ones++
		case 2:
			twos++
		default:
			t.Errorf("unexpected request with %d images", n)
		}
	}
	if ones != 4 || twos != 4 || len(imageCounts) != 8 {
		t.Errorf("requests: %d single, %d double, %d total; want 4, 4, 8", ones, twos, len(imageCounts))
	}

	report := stdout.String()
	for _, want := range []string{
		"nasi.jpg | model-a",
		"mie-instan | model-a",
		"vs label (400 kcal", // labels keyed by subfolder name
		"too-many | model-a",
		"has 4 photos; at most 3 are allowed",
		"empty | model-b",
		"has no .jpg, .jpeg or .png photos",
	} {
		if !strings.Contains(report, want) {
			t.Errorf("report is missing %q:\n%s", want, report)
		}
	}

	csvBytes, err := os.ReadFile(filepath.Join(out, "recognition.csv"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(csvBytes), "mie-instan,model-a,nasi goreng,\n") || !strings.Contains(string(csvBytes), "nasi.jpg,model-b,nasi goreng,\n") {
		t.Errorf("recognition.csv = %q", csvBytes)
	}
	if _, err := os.Stat(filepath.Join(out, "raw", "model-a", "mie-instan-run1.json")); err != nil {
		t.Errorf("raw response not keyed by meal name: %v", err)
	}
}

// capturedRequest runs one scan against a fake server and returns the request body.
func capturedRequest(t *testing.T, model, reply string) (map[string]any, response, error) {
	t.Helper()
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(body, &got); err != nil {
			t.Error(err)
		}
		_, _ = io.WriteString(w, reply)
	}))
	t.Cleanup(srv.Close)
	c := &client{baseURL: srv.URL, key: testKey, http: srv.Client()}
	resp, err := c.scan(context.Background(), model, [][]byte{{1, 2, 3}})
	return got, resp, err
}

func TestRequestShapeForBothModels(t *testing.T) {
	for _, model := range []string{"claude-haiku-5-5", "claude-sonnet-5-5"} {
		t.Run(model, func(t *testing.T) {
			got, resp, err := capturedRequest(t, model, toolBody(t, 500, 10))
			if err != nil {
				t.Fatal(err)
			}
			if got["model"] != model {
				t.Errorf("model = %v", got["model"])
			}
			if tc, _ := got["tool_choice"].(map[string]any); tc != nil && tc["type"] != "auto" {
				t.Errorf("tool_choice = %v; must not force a tool", tc)
			}
			tools, _ := got["tools"].([]any)
			if len(tools) != 1 || tools[0].(map[string]any)["name"] != scanToolName {
				t.Errorf("tools = %v", got["tools"])
			}
			if resp.Result.totalKcal() != 500 {
				t.Errorf("result = %+v", resp.Result)
			}
		})
	}
}

func TestScanRepliesAreValidated(t *testing.T) {
	reply := func(input string) string {
		return `{"content":[{"type":"tool_use","name":"report_meal","input":` + input + `}],"usage":{"input_tokens":1,"output_tokens":1}}`
	}
	const item = `{"name":"x","portion":"1","kcal":100,"protein_g":1,"carbs_g":1,"fat_g":1,"uncertain":true}`
	q := func(opts string) string { return `{"text":"q","options":` + opts + `}` }
	opt := `{"label":"a","adjustments":[{"item_index":0,"kcal_delta":10,"protein_g_delta":0,"carbs_g_delta":0,"fat_g_delta":0}]}`
	two := `[` + opt + `,` + opt + `]`
	tests := []struct {
		name, reply string
		wantErr     bool
	}{
		{"valid", reply(`{"items":[` + item + `],"questions":[` + q(two) + `]}`), false},
		{"valid json in text", `{"content":[{"type":"text","text":"Here: {\"items\":[],\"questions\":[],\"note\":\"no food\"}"}]}`, false},
		{"missing uncertain", reply(`{"items":[{"name":"x","portion":"1","kcal":1,"protein_g":1,"carbs_g":1,"fat_g":1}],"questions":[]}`), true},
		{"three questions", reply(`{"items":[],"questions":[` + q(two) + `,` + q(two) + `,` + q(two) + `]}`), true},
		{"option without adjustments", reply(`{"items":[],"questions":[` + q(`[{"label":"a"},`+opt+`]`) + `]}`), true},
		{"fractional kcal", reply(`{"items":[{"name":"x","portion":"1","kcal":1.5,"protein_g":1,"carbs_g":1,"fat_g":1,"uncertain":false}],"questions":[]}`), true},
		{"plain text", `{"content":[{"type":"text","text":"sorry"}]}`, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, resp, err := capturedRequest(t, "m", tt.reply)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if err != nil && len(resp.Raw) == 0 {
				t.Error("raw reply should be kept for a failed run")
			}
		})
	}
}
