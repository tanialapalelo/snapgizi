package httpapi_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestSettings_RequireSession(t *testing.T) {
	c := newApp(t).client(t)
	for _, p := range [][2]string{{"GET", "/api/weight"}, {"GET", "/api/weight/history"}, {"PUT", "/api/weight"}, {"PUT", "/api/targets"}, {"PUT", "/api/timezone"}} {
		if resp, _ := c.do(p[0], p[1], map[string]any{}); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", p[0], p[1], resp.StatusCode)
		}
	}
}

func TestWeight_OnePerDayAndReentryOverwrites(t *testing.T) {
	a, c := loggedIn(t) // 2026-12-19 15:00 Jakarta
	_, body := c.do("GET", "/api/weight", nil)
	if !strings.Contains(body, `"weight_kg":null`) {
		t.Fatalf("before logging = %s, want weight_kg null", body)
	}

	if resp, body := c.do("PUT", "/api/weight", map[string]any{"weight_kg": 70.5}); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"weight_kg":70.5`) {
		t.Fatalf("log = %d %s", resp.StatusCode, body)
	}
	if resp, body := c.do("PUT", "/api/weight", map[string]any{"weight_kg": 69.8}); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"weight_kg":69.8`) {
		t.Fatalf("re-entry = %d %s", resp.StatusCode, body)
	}
	_, body = c.do("GET", "/api/weight", nil)
	if !strings.Contains(body, `"date":"2026-12-19"`) || !strings.Contains(body, `"weight_kg":69.8`) {
		t.Errorf("today's weight = %s, want 69.8 on 2026-12-19", body)
	}
	var rows int
	if err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM weights`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Errorf("weights rows = %d, want 1", rows)
	}

	a.clk.advance(24 * time.Hour)
	if _, body := c.do("GET", "/api/weight", nil); !strings.Contains(body, `"weight_kg":null`) {
		t.Errorf("next day = %s, want no weight yet", body)
	}
	c.do("PUT", "/api/weight", map[string]any{"weight_kg": 69.5})
	if err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM weights`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 2 {
		t.Errorf("weights rows after a second day = %d, want 2", rows)
	}
}

func TestWeight_RejectsImplausibleValues(t *testing.T) {
	_, c := loggedIn(t)
	for _, kg := range []float64{0, 12, 400, -5} {
		resp, body := c.do("PUT", "/api/weight", map[string]any{"weight_kg": kg})
		if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, `"invalid_weight"`) {
			t.Errorf("weight %v = %d %s, want 400 invalid_weight", kg, resp.StatusCode, body)
		}
	}
}

func TestTimezone_ChangeMovesDayBoundaries(t *testing.T) {
	a, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Lunch", "lunch", 500, 10)) // 15:00 on 19 Dec in Jakarta
	a.clk.advance(12 * time.Hour)                                            // 03:00 on 20 Dec in Jakarta, 12:00 on 19 Dec in Los Angeles

	if _, body := c.do("GET", "/api/today", nil); !strings.Contains(body, `"date":"2026-12-20"`) || strings.Contains(body, "Lunch") {
		t.Fatalf("today in Jakarta = %s, want an empty 20 December", body)
	}
	if resp, body := c.do("PUT", "/api/timezone", map[string]any{"timezone": "America/Los_Angeles"}); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"timezone":"America/Los_Angeles"`) {
		t.Fatalf("set timezone = %d %s", resp.StatusCode, body)
	}
	if _, body := c.do("GET", "/api/today", nil); !strings.Contains(body, `"date":"2026-12-19"`) || !strings.Contains(body, "Lunch") {
		t.Errorf("today in Los Angeles = %s, want 19 December with the lunch", body)
	}
	if _, body := c.do("GET", "/api/me", nil); !strings.Contains(body, `"timezone":"America/Los_Angeles"`) {
		t.Errorf("me = %s, want the new timezone", body)
	}
}

func TestTimezone_RejectsUnknownZone(t *testing.T) {
	_, c := loggedIn(t)
	for _, tz := range []string{"", "Mars/Olympus", "Local"} {
		resp, body := c.do("PUT", "/api/timezone", map[string]any{"timezone": tz})
		if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, `"invalid_timezone"`) {
			t.Errorf("timezone %q = %d %s, want 400 invalid_timezone", tz, resp.StatusCode, body)
		}
	}
}

func TestTargets_EditKeepsStats(t *testing.T) {
	a, c := loggedIn(t)
	edit := map[string]any{"kcal": 1900, "protein_g": 130, "carbs_g": 200.5, "fat_g": 60}

	// Before onboarding there is nothing to edit.
	if resp, body := c.do("PUT", "/api/targets", edit); resp.StatusCode != http.StatusConflict || !strings.Contains(body, `"onboarding_needed"`) {
		t.Fatalf("edit before onboarding = %d %s, want 409 onboarding_needed", resp.StatusCode, body)
	}

	save := map[string]any{"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "lose_fat",
		"target_kcal": 2040, "target_protein_g": 126, "target_carbs_g": 243.8, "target_fat_g": 62.3}
	if resp, body := c.do("PUT", "/api/profile", save); resp.StatusCode != http.StatusOK {
		t.Fatalf("onboard = %d %s", resp.StatusCode, body)
	}
	resp, body := c.do("PUT", "/api/targets", edit)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"kcal":1900`) || !strings.Contains(body, `"carbs_g":200.5`) {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	if _, body := c.do("GET", "/api/me", nil); !strings.Contains(body, `"kcal":1900,"protein_g":130,"carbs_g":200.5,"fat_g":60`) {
		t.Errorf("me = %s, want the edited targets", body)
	}
	var age int
	if err := a.pool.QueryRow(context.Background(), `SELECT age FROM users`).Scan(&age); err != nil || age != 30 {
		t.Errorf("age = %d (%v), want it kept at 30", age, err)
	}

	bad := map[string]any{"kcal": 100, "protein_g": 130, "carbs_g": 200, "fat_g": 60}
	if resp, body := c.do("PUT", "/api/targets", bad); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, `"invalid_profile"`) {
		t.Errorf("bad targets = %d %s, want 400 invalid_profile", resp.StatusCode, body)
	}
}

func TestWeightHistory_ListsThePeriodOldestFirst(t *testing.T) {
	a, c := loggedIn(t) // 2026-12-19
	for _, kg := range []float64{70.5, 70.1, 69.8} {
		c.do("PUT", "/api/weight", map[string]any{"weight_kg": kg})
		a.clk.advance(24 * time.Hour)
	}
	other := a.client(t)
	other.do("POST", "/api/auth/signup", creds(otherInvited, password))
	for _, tc := range []struct {
		name string
		c    *client
		want string
	}{
		{"mine", c, `{"weights":[{"date":"2026-12-20","weight_kg":70.1},{"date":"2026-12-21","weight_kg":69.8}]}`},
		{"someone else", other, `{"weights":[]}`},
	} {
		if _, body := tc.c.do("GET", "/api/weight/history?from=2026-12-20&to=2026-12-31", nil); strings.TrimSpace(body) != tc.want {
			t.Errorf("%s = %s, want %s", tc.name, body, tc.want)
		}
	}
	for _, q := range []string{"", "?from=2026-12-20", "?from=x&to=y", "?from=2026-12-20&to=2026-12-19", "?from=2020-01-01&to=2026-12-19"} {
		if resp, body := c.do("GET", "/api/weight/history"+q, nil); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_range") {
			t.Errorf("%q = %d %s, want 400 invalid_range", q, resp.StatusCode, body)
		}
	}
}
