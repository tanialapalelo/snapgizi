package httpapi_test

import (
	"context"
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
