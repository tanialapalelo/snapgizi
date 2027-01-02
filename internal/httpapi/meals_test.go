package httpapi_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

const (
	mealA = "11111111-1111-4111-8111-111111111111"
	mealB = "22222222-2222-4222-8222-222222222222"
	mealC = "33333333-3333-4333-8333-333333333333"
)

func manualMeal(id, name, slot string, kcal int, protein float64) map[string]any {
	return map[string]any{"id": id, "name": name, "slot": slot, "kcal": kcal, "protein_g": protein}
}

func TestMeals_RequireSession(t *testing.T) {
	c := newApp(t).client(t)
	for _, p := range [][2]string{{"POST", "/api/meals"}, {"GET", "/api/today"}} {
		if resp, _ := c.do(p[0], p[1], manualMeal(mealA, "x", "lunch", 1, 1)); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", p[0], p[1], resp.StatusCode)
		}
	}
}

func TestMeals_AddThenTodayShowsTotalsAndMeals(t *testing.T) {
	_, c := loggedIn(t)

	m := manualMeal(mealA, "Nasi padang", "lunch", 650, 28.5)
	m["carbs_g"] = 80.2
	m["fat_g"] = 24
	if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}
	// No carbs or fat: they count as 0.
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealB, "Kopi susu", "snack", 120, 0)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}

	resp, body := c.do("GET", "/api/today", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("today = %d %s", resp.StatusCode, body)
	}
	for _, want := range []string{
		`"date":"2026-12-19"`,
		`"totals":{"kcal":770,"protein_g":28.5,"carbs_g":80.2,"fat_g":24}`,
		`"id":"` + mealA + `","slot":"lunch","name":"Nasi padang","kcal":650,"protein_g":28.5,"carbs_g":80.2,"fat_g":24`,
		`"id":"` + mealB + `","slot":"snack","name":"Kopi susu","kcal":120,"protein_g":0,"carbs_g":0,"fat_g":0`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("today = %s\nlacks %s", body, want)
		}
	}
}

func TestMeals_SavingTwiceCreatesOneMeal(t *testing.T) {
	a, c := loggedIn(t)
	m := manualMeal(mealA, "Tempe orek", "dinner", 300, 15)

	if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated {
		t.Fatalf("first save = %d %s", resp.StatusCode, body)
	}
	resp, body := c.do("POST", "/api/meals", m)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"id":"`+mealA+`"`) {
		t.Fatalf("second save = %d %s, want 200 with the meal", resp.StatusCode, body)
	}

	var meals, items int
	if err := a.pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM meals), (SELECT count(*) FROM meal_items)`).Scan(&meals, &items); err != nil {
		t.Fatal(err)
	}
	if meals != 1 || items != 1 {
		t.Errorf("meals = %d, items = %d, want 1 and 1", meals, items)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, `"totals":{"kcal":300,`) {
		t.Errorf("today = %s, want the meal counted once", today)
	}
}

func TestMeals_SameIDFromAnotherUserIsRefused(t *testing.T) {
	a, c := loggedIn(t)
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealA, "Mine", "lunch", 100, 1)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}
	if _, err := a.pool.Exec(context.Background(),
		`INSERT INTO users (email, password_hash) VALUES ('other@example.com', 'x');
		 UPDATE meals SET user_id = (SELECT id FROM users WHERE email = 'other@example.com')`); err != nil {
		t.Fatal(err)
	}
	resp, body := c.do("POST", "/api/meals", manualMeal(mealA, "Mine", "lunch", 100, 1))
	if resp.StatusCode != http.StatusConflict || !strings.Contains(body, `"meal_id_taken"`) {
		t.Fatalf("got %d %s, want 409 meal_id_taken", resp.StatusCode, body)
	}
}

func TestMeals_TodayIsTheUsersLocalDay(t *testing.T) {
	a, c := loggedIn(t) // Asia/Jakarta, UTC+7; the clock starts at 2026-12-19 08:00 UTC

	// 15:00 on 19 December in Jakarta.
	c.do("POST", "/api/meals", manualMeal(mealA, "Yesterday", "lunch", 500, 10))
	// 20:00 UTC is 03:00 on 20 December in Jakarta: the same UTC day, a new local day.
	a.clk.advance(12 * time.Hour)
	c.do("POST", "/api/meals", manualMeal(mealB, "Midnight snack", "snack", 200, 5))

	_, body := c.do("GET", "/api/today", nil)
	if !strings.Contains(body, `"date":"2026-12-20"`) || !strings.Contains(body, `"totals":{"kcal":200,`) {
		t.Errorf("today = %s, want only the 20 December meal (200 kcal)", body)
	}
	if strings.Contains(body, "Yesterday") {
		t.Errorf("today = %s lists the previous local day's meal", body)
	}

	// Moving to another timezone moves the day boundary: at 20:00 UTC it is
	// still 19 December in Los Angeles, so both meals are today's.
	if _, err := a.pool.Exec(context.Background(), `UPDATE users SET timezone = 'America/Los_Angeles'`); err != nil {
		t.Fatal(err)
	}
	_, body = c.do("GET", "/api/today", nil)
	if !strings.Contains(body, `"date":"2026-12-19"`) || !strings.Contains(body, `"totals":{"kcal":700,`) {
		t.Errorf("today in Los Angeles = %s, want both meals (700 kcal)", body)
	}
}

func TestMeals_OnlyYourOwnCount(t *testing.T) {
	a, c := loggedIn(t)
	if _, err := a.pool.Exec(context.Background(), `INSERT INTO users (email, password_hash) VALUES ('other@example.com', 'x')`); err != nil {
		t.Fatal(err)
	}
	c.do("POST", "/api/meals", manualMeal(mealA, "Mine", "lunch", 100, 1))
	if _, err := a.pool.Exec(context.Background(),
		`INSERT INTO meals (id, user_id, eaten_at, slot, source) SELECT $1, id, $2, 'lunch', 'manual' FROM users WHERE email = 'other@example.com'`,
		mealC, a.clk.now()); err != nil {
		t.Fatal(err)
	}
	_, body := c.do("GET", "/api/today", nil)
	if !strings.Contains(body, `"totals":{"kcal":100,`) {
		t.Errorf("today = %s, want only my 100 kcal", body)
	}
}

func TestMeals_RejectsBadInput(t *testing.T) {
	_, c := loggedIn(t)
	good := func() map[string]any { return manualMeal(mealA, "Soto", "lunch", 300, 12) }
	tests := []struct {
		name   string
		change func(m map[string]any)
	}{
		{"id is not a uuid", func(m map[string]any) { m["id"] = "not-a-uuid" }},
		{"missing name", func(m map[string]any) { m["name"] = "  " }},
		{"name too long", func(m map[string]any) { m["name"] = strings.Repeat("a", 101) }},
		{"unknown slot", func(m map[string]any) { m["slot"] = "brunch" }},
		{"negative kcal", func(m map[string]any) { m["kcal"] = -1 }},
		{"kcal too high", func(m map[string]any) { m["kcal"] = 5001 }},
		{"negative protein", func(m map[string]any) { m["protein_g"] = -0.1 }},
		{"carbs too high", func(m map[string]any) { m["carbs_g"] = 1000.1 }},
		{"fat too high", func(m map[string]any) { m["fat_g"] = 1000.1 }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			m := good()
			tc.change(m)
			resp, body := c.do("POST", "/api/meals", m)
			if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, `"invalid_meal"`) {
				t.Fatalf("got %d %s, want 400 invalid_meal", resp.StatusCode, body)
			}
		})
	}
	if resp, _ := c.do("POST", "/api/meals", nil); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("empty body = %d, want 400", resp.StatusCode)
	}
}

// originsOf reads a meal's origins from Today, joined with a comma ("" for none).
func originsOf(t *testing.T, c *client, id string) string {
	t.Helper()
	_, body := c.do("GET", "/api/today", nil)
	var day struct {
		Meals []struct {
			ID      string   `json:"id"`
			Origins []string `json:"origins"`
		} `json:"meals"`
	}
	if err := json.Unmarshal([]byte(body), &day); err != nil {
		t.Fatal(err)
	}
	for _, m := range day.Meals {
		if m.ID == id {
			if m.Origins == nil {
				t.Fatalf("origins is null in %s, want a list", body)
			}
			return strings.Join(m.Origins, ",")
		}
	}
	t.Fatalf("meal %s not in %s", id, body)
	return ""
}

func TestMeals_TwoOriginsCreateReadEditClear(t *testing.T) {
	_, c := loggedIn(t)
	m := manualMeal(mealA, "Nasi dan burger", "lunch", 300, 12)
	m["origins"] = []string{"restaurant", "home_cooked", "restaurant"}
	resp, body := c.do("POST", "/api/meals", m)
	if resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"origins":["home_cooked","restaurant"]`) {
		t.Fatalf("add = %d %s, want 201 with both origins, once each", resp.StatusCode, body)
	}
	if got := originsOf(t, c, mealA); got != "home_cooked,restaurant" {
		t.Errorf("origins on Today = %q", got)
	}

	// Edit without origins keeps them.
	if resp, body := c.do("PUT", "/api/meals/"+mealA, manualMeal(mealA, "Nasi", "lunch", 320, 12)); resp.StatusCode != http.StatusOK {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	if got := originsOf(t, c, mealA); got != "home_cooked,restaurant" {
		t.Errorf("origins after an edit that left them out = %q", got)
	}
	// Edit with a new list changes them.
	e := manualMeal(mealA, "Nasi", "lunch", 320, 12)
	e["origins"] = []string{"packaged", "home_cooked"}
	if resp, body := c.do("PUT", "/api/meals/"+mealA, e); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"origins":["home_cooked","packaged"]`) {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	// Edit with null, or an empty list, clears them.
	for _, cleared := range []any{nil, []string{}} {
		e["origins"] = []string{"packaged"}
		c.do("PUT", "/api/meals/"+mealA, e)
		e["origins"] = cleared
		if resp, body := c.do("PUT", "/api/meals/"+mealA, e); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"origins":[]`) || !strings.Contains(body, `"origin":null`) {
			t.Fatalf("clear with %v = %d %s", cleared, resp.StatusCode, body)
		}
		if got := originsOf(t, c, mealA); got != "" {
			t.Errorf("origins after clearing = %q, want none", got)
		}
	}
}

func TestMeals_TheOldSingleOriginStillWorks(t *testing.T) {
	_, c := loggedIn(t)
	m := manualMeal(mealA, "Soto", "lunch", 300, 12)
	m["origin"] = "restaurant"
	resp, body := c.do("POST", "/api/meals", m)
	if resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"origins":["restaurant"]`) || !strings.Contains(body, `"origin":"restaurant"`) {
		t.Fatalf("add = %d %s, want 201 with the origin as a list and the old field", resp.StatusCode, body)
	}
	e := manualMeal(mealA, "Soto", "lunch", 300, 12)
	e["origin"] = "packaged"
	if resp, body := c.do("PUT", "/api/meals/"+mealA, e); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"origins":["packaged"]`) {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	e["origin"] = nil
	if resp, body := c.do("PUT", "/api/meals/"+mealA, e); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"origins":[]`) {
		t.Fatalf("clear = %d %s", resp.StatusCode, body)
	}
}

func TestMeals_OriginsOnScannedMealAndDefaultNone(t *testing.T) {
	_, c := loggedIn(t)
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealA, "Kopi", "snack", 50, 1)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}
	if got := originsOf(t, c, mealA); got != "" {
		t.Errorf("a meal saved without origins reads %q, want none", got)
	}
	m := scannedMeal(mealB, "")
	m["origins"] = []string{"packaged", "restaurant"}
	if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"origins":["restaurant","packaged"]`) {
		t.Fatalf("add scanned = %d %s", resp.StatusCode, body)
	}
}

func TestMeals_RejectsBadOrigin(t *testing.T) {
	_, c := loggedIn(t)
	bad := manualMeal(mealA, "Soto", "lunch", 300, 12)
	bad["origins"] = []string{"home_cooked", "street_food"}
	if resp, body := c.do("POST", "/api/meals", bad); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_meal") {
		t.Errorf("add = %d %s, want 400", resp.StatusCode, body)
	}
	scanned := scannedMeal(mealC, "")
	scanned["origins"] = []string{"street_food"}
	if resp, _ := c.do("POST", "/api/meals", scanned); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("add scanned = %d, want 400", resp.StatusCode)
	}
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}
	bad["origins"] = []string{"street_food"}
	if resp, body := c.do("PUT", "/api/meals/"+mealA, bad); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("edit = %d %s, want 400", resp.StatusCode, body)
	}
	bad["origin"] = "street_food" // the old single field is checked too
	delete(bad, "origins")
	if resp, body := c.do("PUT", "/api/meals/"+mealA, bad); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("edit with the old field = %d %s, want 400", resp.StatusCode, body)
	}
}

// The test clock is 2026-12-19 15:00 in Jakarta.
func TestMeals_AddToAnEarlierDay(t *testing.T) {
	_, c := loggedIn(t)
	manual := manualMeal(mealA, "Soto", "lunch", 300, 12)
	manual["date"] = "2026-12-18"
	resp, body := c.do("POST", "/api/meals", manual)
	if resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"eaten_at":"2026-12-18T05:30:00Z"`) {
		t.Fatalf("manual = %d %s, want 201 at 12:30 Jakarta time", resp.StatusCode, body)
	}
	scanned := scannedMeal("22222222-2222-4222-8222-222222222222", "")
	scanned["date"] = "2026-12-18"
	if resp, body := c.do("POST", "/api/meals", scanned); resp.StatusCode != http.StatusCreated {
		t.Fatalf("scanned = %d %s, want 201", resp.StatusCode, body)
	}
	if _, body := c.do("GET", "/api/days/2026-12-18", nil); !strings.Contains(body, `"totals":{"kcal":900,`) {
		t.Errorf("the earlier day = %s, want 900 kcal", body)
	}
	if _, body := c.do("GET", "/api/today", nil); !strings.Contains(body, `"totals":{"kcal":0,`) {
		t.Errorf("today = %s, want nothing", body)
	}
}

func TestMeals_AddOnTodaysDateIsNow(t *testing.T) {
	_, c := loggedIn(t)
	m := manualMeal(mealA, "Soto", "lunch", 300, 12)
	m["date"] = "2026-12-19"
	if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated || !strings.Contains(body, `"eaten_at":"2026-12-19T08:00:00Z"`) {
		t.Errorf("save = %d %s, want 201 at the clock's time", resp.StatusCode, body)
	}
}

// Every slot's time must fall on the chosen local day, also far from UTC.
func TestMeals_EarlierDayIsTheUsersLocalDay(t *testing.T) {
	_, c := loggedIn(t)
	c.do("PUT", "/api/timezone", map[string]string{"timezone": "Pacific/Auckland"})
	for i, slot := range []string{"breakfast", "lunch", "snack", "dinner"} {
		m := manualMeal(fmt.Sprintf("1111111%d-1111-4111-8111-111111111111", i), slot, slot, 100, 1)
		m["date"] = "2026-12-17"
		if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated {
			t.Fatalf("%s = %d %s", slot, resp.StatusCode, body)
		}
	}
	if _, body := c.do("GET", "/api/days/2026-12-17", nil); !strings.Contains(body, `"totals":{"kcal":400,`) {
		t.Errorf("day = %s, want all four meals", body)
	}
}

func TestMeals_RefusesADayThatCannotBe(t *testing.T) {
	_, c := loggedIn(t)
	for _, date := range []string{"2026-12-20", "2025-12-18", "2026-02-30", "yesterday"} {
		m := manualMeal(mealA, "Soto", "lunch", 300, 12)
		m["date"] = date
		if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_meal") {
			t.Errorf("%s = %d %s, want 400 invalid_meal", date, resp.StatusCode, body)
		}
	}
}

func TestRecentMeals_OnePerNameWithItsLatestNumbers(t *testing.T) {
	a, c := loggedIn(t)
	if resp, _ := a.client(t).do("GET", "/api/meals/recent", nil); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("without a session = %d, want 401", resp.StatusCode)
	}
	if _, body := c.do("GET", "/api/meals/recent", nil); strings.TrimSpace(body) != `{"meals":[]}` {
		t.Errorf("with no meals = %s, want an empty list", body)
	}
	add := func(id, name string, kcal int, origins ...string) {
		t.Helper()
		m := manualMeal(id, name, "lunch", kcal, 12.5)
		m["origins"] = origins
		if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusCreated {
			t.Fatalf("add %s = %d %s", name, resp.StatusCode, body)
		}
		a.clk.advance(24 * time.Hour)
	}
	add(mealA, "Soto ayam", 300)
	add(mealB, "soto ayam", 350, "restaurant")
	add(mealC, "Bubur", 320)

	// someone else's meals stay theirs
	other := a.client(t)
	other.do("POST", "/api/auth/signup", creds(otherInvited, password))
	other.do("POST", "/api/meals", manualMeal("44444444-4444-4444-8444-444444444444", "Private", "lunch", 1, 1))

	_, body := c.do("GET", "/api/meals/recent", nil)
	want := `{"meals":[{"name":"soto ayam","kcal":350,"protein_g":12.5,"carbs_g":0,"fat_g":0,"origins":["restaurant"]},{"name":"Bubur","kcal":320,"protein_g":12.5,"carbs_g":0,"fat_g":0,"origins":[]}]}`
	if strings.TrimSpace(body) != want {
		t.Errorf("recent = %s\nwant %s", body, want)
	}

	a.clk.advance(200 * 24 * time.Hour)
	c.do("POST", "/api/auth/login", creds(invited, password))
	if _, body := c.do("GET", "/api/meals/recent", nil); strings.TrimSpace(body) != `{"meals":[]}` {
		t.Errorf("after 200 days = %s, want an empty list", body)
	}
}

func TestRecentMeals_ALongScanFitsTheForm(t *testing.T) {
	_, c := loggedIn(t)
	items := []map[string]any{}
	for range 3 {
		items = append(items, map[string]any{"name": strings.Repeat("é", 60), "portion": "1", "kcal": 100, "protein_g": 1, "carbs_g": 1, "fat_g": 1})
	}
	if resp, body := c.do("POST", "/api/meals", map[string]any{"id": mealA, "slot": "lunch", "items": items}); resp.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d %s", resp.StatusCode, body)
	}
	_, body := c.do("GET", "/api/meals/recent", nil)
	var got struct{ Meals []struct{ Name string } }
	if err := json.Unmarshal([]byte(body), &got); err != nil || len(got.Meals) != 1 {
		t.Fatalf("recent = %s (%v)", body, err)
	}
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealB, got.Meals[0].Name, "lunch", 300, 3)); resp.StatusCode != http.StatusCreated {
		t.Errorf("adding it again = %d %s, want 201", resp.StatusCode, body)
	}
}
