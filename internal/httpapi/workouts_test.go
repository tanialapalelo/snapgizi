package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/scan"
	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

const (
	workoutA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	workoutB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	videoID  = "wKMy9FEpOhw" // the recorded oEmbed reply is for this video
	videoURL = "https://youtu.be/" + videoID
)

// workoutRecorder replays the recorded replies and remembers each prompt it got.
type workoutRecorder struct {
	mu      sync.Mutex
	replay  workouts.FixtureAnalyzer
	prompts []workouts.Prompt
}

func (r *workoutRecorder) Analyze(ctx context.Context, p workouts.Prompt) (workouts.Estimate, error) {
	r.mu.Lock()
	r.prompts = append(r.prompts, p)
	r.mu.Unlock()
	return r.replay.Analyze(ctx, p)
}

func (r *workoutRecorder) calls() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.prompts)
}

func (r *workoutRecorder) last() workouts.Prompt {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.prompts[len(r.prompts)-1]
}

// brokenLookup is a video lookup that fails, like a private or removed video.
type brokenLookup struct{}

func (brokenLookup) Video(context.Context, string) (workouts.Video, error) {
	return workouts.Video{}, errors.New("status 404 for " + videoID)
}

const fixtures = "../../testdata/ai-fixtures"

func newWorkoutApp(t *testing.T, titles workouts.Lookup) (app, *client, *workoutRecorder) {
	t.Helper()
	rec := &workoutRecorder{replay: workouts.FixtureAnalyzer{Dir: fixtures}}
	if titles == nil {
		titles = workouts.FixtureLookup{Dir: fixtures}
	}
	a := newAppFull(t, scan.FixtureAnalyzer{Dir: fixtures}, rec, titles, nil)
	c := a.client(t)
	if resp, body := c.do("POST", "/api/auth/signup", creds(invited, password)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("signup = %d %s", resp.StatusCode, body)
	}
	return a, c, rec
}

func logWeight(t *testing.T, c *client, kg float64) {
	t.Helper()
	if resp, body := c.do("PUT", "/api/weight", map[string]any{"weight_kg": kg}); resp.StatusCode != http.StatusOK {
		t.Fatalf("weight = %d %s", resp.StatusCode, body)
	}
}

type estimateReply struct {
	Name            string  `json:"name"`
	METTenths       int     `json:"met_tenths"`
	VideoID         *string `json:"video_id"`
	HadNote         bool    `json:"had_note"`
	Minutes         *int    `json:"minutes"`
	MinutesFromLink bool    `json:"minutes_from_link"`
	WeightNeeded    bool    `json:"weight_needed"`
	WeightTenths    *int    `json:"weight_tenths"`
	Kcal            *int    `json:"kcal"`
	Reused          bool    `json:"reused"`
}

func estimate(t *testing.T, c *client, text string) (estimateReply, *http.Response, string) {
	t.Helper()
	resp, body := c.do("POST", "/api/workouts/estimate", map[string]any{"text": text})
	var r estimateReply
	if resp.StatusCode == http.StatusOK {
		if err := json.Unmarshal([]byte(body), &r); err != nil {
			t.Fatalf("estimate body %s: %v", body, err)
		}
	}
	return r, resp, body
}

type workoutReply struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Minutes   int     `json:"minutes"`
	Kcal      int     `json:"kcal"`
	VideoID   *string `json:"video_id"`
	HandTyped bool    `json:"hand_typed"`
}

type dayReply struct {
	Totals       struct{ Kcal int } `json:"totals"`
	Workouts     []workoutReply     `json:"workouts"`
	WorkoutsKcal int                `json:"workouts_kcal"`
}

func day(t *testing.T, c *client, path string) dayReply {
	t.Helper()
	resp, body := c.do("GET", path, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("%s = %d %s", path, resp.StatusCode, body)
	}
	var d dayReply
	if err := json.Unmarshal([]byte(body), &d); err != nil {
		t.Fatal(err)
	}
	return d
}

func saveBody(id, name string, minutes, met int) map[string]any {
	return map[string]any{"id": id, "name": name, "minutes": minutes, "met_tenths": met}
}

func TestWorkouts_RequireSession(t *testing.T) {
	c := newApp(t).client(t)
	for _, p := range [][2]string{
		{"POST", "/api/workouts/estimate"}, {"POST", "/api/workouts"},
		{"PUT", "/api/workouts/" + workoutA}, {"DELETE", "/api/workouts/" + workoutA},
	} {
		if resp, _ := c.do(p[0], p[1], map[string]any{}); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", p[0], p[1], resp.StatusCode)
		}
	}
}

func TestWorkouts_EstimateFromWordsComputesKcalOnTheServer(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	logWeight(t, c, 70)

	resp, body := c.do("POST", "/api/workouts/estimate", map[string]any{"text": "swimming", "minutes": 30})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("estimate = %d %s", resp.StatusCode, body)
	}
	// Recorded: Swimming, MET 6.0. 6.0 x 70 kg x 30 min / 60 = 210 kcal.
	for _, want := range []string{`"name":"Swimming"`, `"met_tenths":60`, `"minutes":30`, `"kcal":210`, `"weight_needed":false`, `"video_id":null`, `"had_note":true`} {
		if !strings.Contains(body, want) {
			t.Errorf("estimate = %s\nlacks %s", body, want)
		}
	}
	if d := day(t, c, "/api/today"); len(d.Workouts) != 0 {
		t.Errorf("an estimate saved something: %+v", d.Workouts)
	}
}

func TestWorkouts_KcalAreRoundedToTheNearestTen(t *testing.T) {
	tests := []struct{ met, weight, minutes, want int }{
		{60, 700, 30, 210},      // 6.0 x 70 kg x 30 min = 210 exactly
		{98, 653, 45, 480},      // 9.8 x 65.3 x 45 / 60 = 479.9
		{80, 700, 2, 20},        // 18.67 rounds to 20
		{30, 700, 1, 0},         // 3.5 rounds down to 0
		{180, 2500, 600, 45000}, // the largest case: 18.0 x 250 kg x 600 min / 60
	}
	for _, tt := range tests {
		if got := workouts.KcalBurned(tt.met, tt.weight, tt.minutes); got != tt.want {
			t.Errorf("KcalBurned(%d, %d, %d) = %d, want %d", tt.met, tt.weight, tt.minutes, got, tt.want)
		}
	}
}

func TestWorkouts_EstimateReturnsTheWeightUsedSoTheAppCanFollowMinutes(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	if r, _, _ := estimate(t, c, "swimming"); r.WeightTenths != nil {
		t.Errorf("weight_tenths = %d without a logged weight, want null", *r.WeightTenths)
	}
	logWeight(t, c, 70)
	r, _, body := estimate(t, c, "swimming")
	if r.WeightTenths == nil || *r.WeightTenths != 700 {
		t.Errorf("estimate = %s, want weight_tenths 700", body)
	}
}

func TestWorkouts_EstimateWithoutAWeightSaysOneIsNeeded(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	r, resp, body := estimate(t, c, "swimming")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("estimate = %d %s", resp.StatusCode, body)
	}
	if !r.WeightNeeded || r.Kcal != nil || r.Name != "Swimming" {
		t.Errorf("estimate = %s, want a name, no kcal and weight_needed", body)
	}
	resp, body = c.do("POST", "/api/workouts", saveBody(workoutA, "Swimming", 30, 60))
	if resp.StatusCode != http.StatusConflict || !strings.Contains(body, "weight_needed") {
		t.Errorf("save without weight = %d %s, want 409 weight_needed", resp.StatusCode, body)
	}
	logWeight(t, c, 70)
	if resp, body := c.do("POST", "/api/workouts", saveBody(workoutA, "Swimming", 30, 60)); resp.StatusCode != http.StatusCreated {
		t.Errorf("save after logging weight = %d %s, want 201", resp.StatusCode, body)
	}
}

func TestWorkouts_LinkFillsMinutesFromTheStartTime(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	tests := []struct {
		text    string
		minutes int // 0 = none
	}{
		{videoURL, 0},
		{videoURL + "?t=90", 2},
		{videoURL + "?t=90s", 2},
		{videoURL + "?t=1m30s", 2},
		{videoURL + "?t=10", 1},
		{"https://www.youtube.com/watch?v=" + videoID + "&t=600", 10},
		{"https://m.youtube.com/watch?v=" + videoID, 0},
		{"https://www.youtube.com/shorts/" + videoID, 0},
		{"https://www.youtube.com/live/" + videoID, 0},
	}
	for _, tt := range tests {
		r, resp, body := estimate(t, c, tt.text)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("%s = %d %s", tt.text, resp.StatusCode, body)
		}
		if r.VideoID == nil || *r.VideoID != videoID || r.Name != "Calisthenics workout" {
			t.Errorf("%s: %s, want the recorded video", tt.text, body)
		}
		switch {
		case tt.minutes == 0 && (r.Minutes != nil || r.MinutesFromLink || r.Kcal != nil):
			t.Errorf("%s: %s, want empty minutes", tt.text, body)
		case tt.minutes > 0 && (r.Minutes == nil || *r.Minutes != tt.minutes || !r.MinutesFromLink):
			t.Errorf("%s: %s, want %d minutes from the link", tt.text, body, tt.minutes)
		}
	}
}

func TestWorkouts_LinkPlusNoteSendsTitleChannelAndNoteTogether(t *testing.T) {
	_, c, rec := newWorkoutApp(t, nil)
	r, resp, body := estimate(t, c, videoURL+"?t=90 low impact, skipped the jumps")
	if resp.StatusCode != http.StatusOK || !r.HadNote {
		t.Fatalf("estimate = %d %s", resp.StatusCode, body)
	}
	got := rec.last().User
	for _, want := range []string{"text: low impact, skipped the jumps", "video title: 30 Min CALISTHENICS WORKOUT", "channel: Tom Peto Training", "outweighs the title"} {
		if !strings.Contains(got, want) {
			t.Errorf("the AI prompt lacks %q:\n%s", want, got)
		}
	}
	if strings.Contains(got, "youtu.be") || strings.Contains(got, videoID) {
		t.Errorf("the link itself reached the AI: %s", got)
	}
}

func TestWorkouts_FailedLookupEstimatesFromTheNoteOrAsksForOne(t *testing.T) {
	_, c, rec := newWorkoutApp(t, brokenLookup{})
	r, resp, body := estimate(t, c, videoURL+" swimming laps")
	if resp.StatusCode != http.StatusOK || r.Name != "Swimming" {
		t.Fatalf("with a note: %d %s, want an estimate from the note", resp.StatusCode, body)
	}
	if strings.Contains(rec.last().User, "\nvideo title:") {
		t.Errorf("no title was found, yet the prompt has one: %s", rec.last().User)
	}
	calls := rec.calls()
	resp, body = c.do("POST", "/api/workouts/estimate", map[string]any{"text": videoURL})
	if resp.StatusCode != http.StatusUnprocessableEntity || !strings.Contains(body, "video_lookup_failed") {
		t.Errorf("without a note: %d %s, want 422 video_lookup_failed", resp.StatusCode, body)
	}
	if rec.calls() != calls {
		t.Error("a failed lookup without a note still called the AI")
	}
}

func TestWorkouts_RepeatedVideoWithoutNotesMakesNoAICall(t *testing.T) {
	_, c, rec := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	if _, resp, body := estimate(t, c, videoURL); resp.StatusCode != http.StatusOK {
		t.Fatalf("first estimate = %d %s", resp.StatusCode, body)
	}
	if rec.calls() != 1 {
		t.Fatalf("AI calls = %d, want 1", rec.calls())
	}
	save := saveBody(workoutA, "Calisthenics workout", 30, 80)
	save["video_id"] = videoID
	if resp, body := c.do("POST", "/api/workouts", save); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}

	// A second entry of the video, also without a note, reuses the saved name and MET.
	r, resp, body := estimate(t, c, videoURL+"?t=15m")
	if resp.StatusCode != http.StatusOK || !r.Reused || r.Name != "Calisthenics workout" || r.METTenths != 80 {
		t.Fatalf("repeat = %d %s, want the saved name and MET, reused", resp.StatusCode, body)
	}
	if r.Kcal == nil || *r.Kcal != 140 { // 8.0 x 70 kg x 15 min / 60
		t.Errorf("kcal = %v, want 140", r.Kcal)
	}
	if rec.calls() != 1 {
		t.Errorf("AI calls = %d after the repeat, want still 1", rec.calls())
	}

	// A note on the new entry: the AI is asked again.
	if _, resp, body := estimate(t, c, videoURL+" only the warm-up"); resp.StatusCode != http.StatusOK {
		t.Fatalf("estimate with note = %d %s", resp.StatusCode, body)
	}
	if rec.calls() != 2 {
		t.Errorf("AI calls = %d after an entry with a note, want 2", rec.calls())
	}
}

func TestWorkouts_EarlierEntryWithANoteIsNotReused(t *testing.T) {
	_, c, rec := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	save := saveBody(workoutA, "Calisthenics workout", 20, 60)
	save["video_id"] = videoID
	save["had_note"] = true
	if resp, body := c.do("POST", "/api/workouts", save); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	r, resp, body := estimate(t, c, videoURL)
	if resp.StatusCode != http.StatusOK || r.Reused || rec.calls() != 1 {
		t.Errorf("estimate = %d %s with %d AI calls, want a fresh AI answer", resp.StatusCode, body, rec.calls())
	}
}

func TestWorkouts_SixteenthEstimateOfALocalDayIsRefusedButScansStillWork(t *testing.T) {
	a, c, rec := newWorkoutApp(t, nil)
	for i := range 15 {
		if _, resp, body := estimate(t, c, "swimming"); resp.StatusCode != http.StatusOK {
			t.Fatalf("estimate %d = %d %s", i+1, resp.StatusCode, body)
		}
	}
	_, resp, body := estimate(t, c, "swimming")
	if resp.StatusCode != http.StatusTooManyRequests || !strings.Contains(body, "estimate_limit") {
		t.Fatalf("16th estimate = %d %s, want 429 estimate_limit", resp.StatusCode, body)
	}
	if rec.calls() != 15 {
		t.Errorf("AI calls = %d, want 15", rec.calls())
	}
	if resp, body := c.scanDo(photo(t, 100, 100, false)); resp.StatusCode != http.StatusOK {
		t.Errorf("a meal scan after the workout cap = %d %s, want 200", resp.StatusCode, body)
	}
	if n := scansToday(t, a); n != 1 {
		t.Errorf("scan count = %d, want 1: estimates do not use scans", n)
	}

	// Hand-typed workouts are never blocked.
	hand := map[string]any{"id": workoutA, "name": "Walk", "minutes": 20, "kcal": 80}
	if resp, body := c.do("POST", "/api/workouts", hand); resp.StatusCode != http.StatusCreated {
		t.Errorf("hand-typed save at the cap = %d %s, want 201", resp.StatusCode, body)
	}

	// The next local day starts a new count.
	a.clk.advance(24 * time.Hour)
	if _, resp, body := estimate(t, c, "swimming"); resp.StatusCode != http.StatusOK {
		t.Errorf("estimate the next day = %d %s, want 200", resp.StatusCode, body)
	}
}

func TestWorkouts_SaveIsIdempotentAndKeepsKcalWhenWeightChanges(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	resp, body := c.do("POST", "/api/workouts", saveBody(workoutA, "Swimming", 30, 60))
	if resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"kcal":210`) {
		t.Fatalf("save = %d %s, want 201 with 210 kcal", resp.StatusCode, body)
	}
	logWeight(t, c, 80)
	resp, body = c.do("POST", "/api/workouts", saveBody(workoutA, "Swimming", 30, 60))
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"kcal":210`) {
		t.Errorf("save again = %d %s, want 200 and the stored 210 kcal", resp.StatusCode, body)
	}
	if d := day(t, c, "/api/today"); len(d.Workouts) != 1 || d.Workouts[0].Kcal != 210 {
		t.Errorf("today = %+v, want one workout of 210 kcal, unchanged by the new weight", d.Workouts)
	}

	// A new minutes value recalculates from the stored MET and the first weight (70 kg).
	resp, body = c.do("PUT", "/api/workouts/"+workoutA, map[string]any{"name": "Swim", "minutes": 60})
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"kcal":420`) || !strings.Contains(body, `"name":"Swim"`) {
		t.Errorf("edit = %d %s, want 420 kcal (6.0 x 70 x 60 / 60)", resp.StatusCode, body)
	}
}

func TestWorkouts_HandTypedKeepsItsKcalAndEditsThem(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	hand := map[string]any{"id": workoutA, "name": "Padel", "minutes": 60, "kcal": 400}
	resp, body := c.do("POST", "/api/workouts", hand)
	if resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"kcal":400`) || !strings.Contains(body, `"hand_typed":true`) {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	resp, body = c.do("PUT", "/api/workouts/"+workoutA, map[string]any{"name": "Padel", "minutes": 30, "kcal": 400})
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"minutes":30`) || !strings.Contains(body, `"kcal":400`) {
		t.Errorf("edit minutes = %d %s, want kcal unchanged", resp.StatusCode, body)
	}
	resp, body = c.do("PUT", "/api/workouts/"+workoutA, map[string]any{"name": "Padel", "minutes": 30, "kcal": 250})
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"kcal":250`) {
		t.Errorf("edit kcal = %d %s, want 250", resp.StatusCode, body)
	}
	if resp, body := c.do("POST", "/api/workouts", map[string]any{"id": workoutB, "name": "Walk", "minutes": 20}); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("hand-typed without kcal = %d %s, want 400", resp.StatusCode, body)
	}
}

func TestWorkouts_RefuseBadInput(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	long := strings.Repeat("a", 201)
	for name, tt := range map[string]struct {
		path string
		body map[string]any
	}{
		"empty text":         {"/api/workouts/estimate", map[string]any{"text": "  "}},
		"text too long":      {"/api/workouts/estimate", map[string]any{"text": long}},
		"estimate minutes":   {"/api/workouts/estimate", map[string]any{"text": "run", "minutes": 601}},
		"bad id":             {"/api/workouts", saveBody("nope", "Run", 10, 80)},
		"no name":            {"/api/workouts", saveBody(workoutA, " ", 10, 80)},
		"zero minutes":       {"/api/workouts", saveBody(workoutA, "Run", 0, 80)},
		"601 minutes":        {"/api/workouts", saveBody(workoutA, "Run", 601, 80)},
		"MET below 1.0":      {"/api/workouts", saveBody(workoutA, "Run", 10, 5)},
		"MET above 18.0":     {"/api/workouts", saveBody(workoutA, "Run", 10, 181)},
		"negative kcal":      {"/api/workouts", map[string]any{"id": workoutA, "name": "Run", "minutes": 10, "kcal": -1}},
		"not a video id":     {"/api/workouts", map[string]any{"id": workoutA, "name": "Run", "minutes": 10, "met_tenths": 80, "video_id": "../x"}},
		"name over 60 chars": {"/api/workouts", saveBody(workoutA, strings.Repeat("n", 61), 10, 80)},
	} {
		if resp, body := c.do("POST", tt.path, tt.body); resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%s = %d %s, want 400", name, resp.StatusCode, body)
		}
	}
}

func TestWorkouts_TodayAndDayListThemWithATotalAndMealTotalsDoNotChange(t *testing.T) {
	a, c, _ := newWorkoutApp(t, nil)
	logWeight(t, c, 70)
	c.do("POST", "/api/meals", manualMeal(mealA, "Lunch", "lunch", 500, 10))
	before := day(t, c, "/api/today").Totals.Kcal
	c.do("POST", "/api/workouts", saveBody(workoutA, "Swimming", 30, 60))
	c.do("POST", "/api/workouts", saveBody(workoutB, "HIIT", 12, 100))

	d := day(t, c, "/api/today")
	// 210 + (10.0 x 70 x 12 / 60 = 140) = 350.
	if len(d.Workouts) != 2 || d.WorkoutsKcal != 350 || d.Totals.Kcal != before || before != 500 {
		t.Errorf("today = %+v, want 2 workouts, 350 kcal burned and meal totals still 500", d)
	}
	if d := day(t, c, "/api/days/2026-12-19"); len(d.Workouts) != 2 || d.WorkoutsKcal != 350 {
		t.Errorf("day = %+v, want the same 2 workouts", d)
	}
	a.clk.advance(24 * time.Hour)
	if d := day(t, c, "/api/today"); len(d.Workouts) != 0 || d.WorkoutsKcal != 0 {
		t.Errorf("the next day = %+v, want no workouts", d)
	}
}

func TestWorkouts_DaysAreLocalDays(t *testing.T) {
	a, c, _ := newWorkoutApp(t, nil)
	hand := func(id string) map[string]any {
		return map[string]any{"id": id, "name": "Walk", "minutes": 20, "kcal": 80}
	}
	a.clk.advance(16*time.Hour + 30*time.Minute) // 00:30 on 20 Dec in Jakarta, still 19 Dec in UTC
	c.do("POST", "/api/workouts", hand(workoutA))
	if d := day(t, c, "/api/days/2026-12-20"); len(d.Workouts) != 1 {
		t.Errorf("20 Dec = %+v, want the workout", d.Workouts)
	}
	if d := day(t, c, "/api/days/2026-12-19"); len(d.Workouts) != 0 {
		t.Errorf("19 Dec = %+v, want none", d.Workouts)
	}
}

func TestWorkouts_HistoryListsDaysWithOnlyWorkouts(t *testing.T) {
	a, c, _ := newWorkoutApp(t, nil)
	c.do("POST", "/api/meals", manualMeal(mealA, "Lunch", "lunch", 500, 10))
	c.do("POST", "/api/workouts", map[string]any{"id": workoutA, "name": "Walk", "minutes": 20, "kcal": 80})
	a.clk.advance(24 * time.Hour)
	c.do("POST", "/api/workouts", map[string]any{"id": workoutB, "name": "Walk", "minutes": 20, "kcal": 80})
	a.clk.advance(24 * time.Hour)
	c.do("POST", "/api/meals", manualMeal(mealB, "Dinner", "dinner", 300, 5))

	resp, body := c.do("GET", "/api/history", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("history = %d %s", resp.StatusCode, body)
	}
	var h struct {
		Days []struct {
			Date   string             `json:"date"`
			Totals struct{ Kcal int } `json:"totals"`
			Meals  int                `json:"meals"`
		} `json:"days"`
	}
	if err := json.Unmarshal([]byte(body), &h); err != nil {
		t.Fatal(err)
	}
	if len(h.Days) != 3 {
		t.Fatalf("history = %s, want 3 days", body)
	}
	want := []struct {
		date        string
		kcal, meals int
	}{{"2026-12-21", 300, 1}, {"2026-12-20", 0, 0}, {"2026-12-19", 500, 1}}
	for i, w := range want {
		if g := h.Days[i]; g.Date != w.date || g.Totals.Kcal != w.kcal || g.Meals != w.meals {
			t.Errorf("day %d = %+v, want %+v", i, g, w)
		}
	}
}

func TestWorkouts_AnotherUsersWorkoutCannotBeReadEditedOrDeleted(t *testing.T) {
	a, c, _ := newWorkoutApp(t, nil)
	hand := map[string]any{"id": workoutA, "name": "Padel", "minutes": 60, "kcal": 400}
	if resp, body := c.do("POST", "/api/workouts", hand); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	other := a.client(t)
	if resp, body := other.do("POST", "/api/auth/signup", creds(otherInvited, password)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("signup = %d %s", resp.StatusCode, body)
	}
	if d := day(t, other, "/api/today"); len(d.Workouts) != 0 || d.WorkoutsKcal != 0 {
		t.Errorf("the other user sees %+v", d)
	}
	if resp, _ := other.do("PUT", "/api/workouts/"+workoutA, map[string]any{"name": "Mine", "minutes": 5, "kcal": 1}); resp.StatusCode != http.StatusNotFound {
		t.Errorf("edit = %d, want 404", resp.StatusCode)
	}
	if resp, _ := other.do("DELETE", "/api/workouts/"+workoutA, nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("delete = %d, want 404", resp.StatusCode)
	}
	if resp, body := other.do("POST", "/api/workouts", hand); resp.StatusCode != http.StatusConflict || !strings.Contains(body, "workout_id_taken") {
		t.Errorf("saving with the same id = %d %s, want 409", resp.StatusCode, body)
	}
	if d := day(t, c, "/api/today"); len(d.Workouts) != 1 || d.Workouts[0].Name != "Padel" || d.Workouts[0].Kcal != 400 {
		t.Errorf("the owner's workout changed: %+v", d.Workouts)
	}
}

func TestWorkouts_DeleteRemovesItAndTheTotal(t *testing.T) {
	_, c, _ := newWorkoutApp(t, nil)
	c.do("POST", "/api/workouts", map[string]any{"id": workoutA, "name": "Padel", "minutes": 60, "kcal": 400})
	if resp, body := c.do("DELETE", "/api/workouts/"+workoutA, nil); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete = %d %s", resp.StatusCode, body)
	}
	if d := day(t, c, "/api/today"); len(d.Workouts) != 0 || d.WorkoutsKcal != 0 {
		t.Errorf("today = %+v, want empty", d)
	}
	if resp, _ := c.do("DELETE", "/api/workouts/"+workoutA, nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("delete again = %d, want 404", resp.StatusCode)
	}
}

func TestWorkouts_WithoutAIEstimateIsUnavailableButHandTypedWorks(t *testing.T) {
	a := newAppFull(t, nil, nil, nil, nil)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	resp, body := c.do("POST", "/api/workouts/estimate", map[string]any{"text": "swimming"})
	if resp.StatusCode != http.StatusServiceUnavailable || !strings.Contains(body, "estimate_unavailable") {
		t.Errorf("estimate = %d %s, want 503 estimate_unavailable", resp.StatusCode, body)
	}
	hand := map[string]any{"id": workoutA, "name": "Padel", "minutes": 60, "kcal": 400}
	if resp, body := c.do("POST", "/api/workouts", hand); resp.StatusCode != http.StatusCreated {
		t.Errorf("hand-typed save = %d %s, want 201", resp.StatusCode, body)
	}
}

// failingAI is a Claude client that fails.
type failingAI struct{}

func (failingAI) Analyze(context.Context, workouts.Prompt) (workouts.Estimate, error) {
	return workouts.Estimate{}, errors.New("boom: secret words")
}

func TestWorkouts_AIFailureIsAFriendlyErrorAndNothingIsLogged(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	prev := slog.Default()
	slog.SetDefault(logger)
	t.Cleanup(func() { slog.SetDefault(prev) })

	const typed = "my private secret words"
	a := newAppFull(t, nil, failingAI{}, brokenLookup{}, logger)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	resp, body := c.do("POST", "/api/workouts/estimate", map[string]any{"text": typed})
	if resp.StatusCode != http.StatusBadGateway || !strings.Contains(body, "estimate_failed") || strings.Contains(body, "boom") {
		t.Errorf("estimate = %d %s, want a friendly 502", resp.StatusCode, body)
	}
	// A link whose lookup fails, with a note: the title lookup logs nothing about it.
	c.do("POST", "/api/workouts/estimate", map[string]any{"text": videoURL + " " + typed})

	for _, secret := range []string{typed, videoID, "Calisthenics", "Tom Peto"} {
		if strings.Contains(logs.String(), secret) {
			t.Errorf("the log holds %q:\n%s", secret, logs.String())
		}
	}
}

func TestWorkouts_TypedTextAndTitlesAreNotLoggedOnSuccess(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	prev := slog.Default()
	slog.SetDefault(logger)
	t.Cleanup(func() { slog.SetDefault(prev) })

	a := newAppFull(t, nil, workouts.FixtureAnalyzer{Dir: fixtures}, workouts.FixtureLookup{Dir: fixtures}, logger)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	c.do("POST", "/api/workouts/estimate", map[string]any{"text": videoURL + " felt easy today"})
	for _, secret := range []string{"felt easy", videoID, "CALISTHENICS", "Tom Peto"} {
		if strings.Contains(logs.String(), secret) {
			t.Errorf("the log holds %q:\n%s", secret, logs.String())
		}
	}
}
