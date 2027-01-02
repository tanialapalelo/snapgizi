package httpapi_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestHistory_RequiresSession(t *testing.T) {
	c := newApp(t).client(t)
	for _, p := range [][2]string{{"GET", "/api/history"}, {"GET", "/api/days/2026-12-19"}, {"PUT", "/api/meals/" + mealA}, {"DELETE", "/api/meals/" + mealA}} {
		if resp, _ := c.do(p[0], p[1], manualMeal(mealA, "x", "lunch", 1, 1)); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", p[0], p[1], resp.StatusCode)
		}
	}
}

func TestHistory_ListsDaysWithTotalsNewestFirst(t *testing.T) {
	a, c := loggedIn(t) // 2026-12-19 08:00 UTC = 15:00 Jakarta
	c.do("POST", "/api/meals", manualMeal(mealA, "Lunch", "lunch", 500, 10))
	c.do("POST", "/api/meals", manualMeal(mealB, "Snack", "snack", 100, 2))
	a.clk.advance(24 * time.Hour)
	c.do("POST", "/api/meals", manualMeal(mealC, "Next day", "lunch", 300, 5))

	resp, body := c.do("GET", "/api/history", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("history = %d %s", resp.StatusCode, body)
	}
	next := strings.Index(body, `"date":"2026-12-20","totals":{"kcal":300,`)
	prev := strings.Index(body, `"date":"2026-12-19","totals":{"kcal":600,"protein_g":12,`)
	if next < 0 || prev < 0 || next > prev {
		t.Errorf("history = %s, want 20 December (300 kcal) before 19 December (600 kcal)", body)
	}
}

func TestHistory_DayShowsItsMealsAndTotals(t *testing.T) {
	a, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Lunch", "lunch", 500, 10))
	a.clk.advance(24 * time.Hour)
	c.do("POST", "/api/meals", manualMeal(mealB, "Other day", "lunch", 300, 5))

	resp, body := c.do("GET", "/api/days/2026-12-19", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("day = %d %s", resp.StatusCode, body)
	}
	if !strings.Contains(body, `"date":"2026-12-19"`) || !strings.Contains(body, `"totals":{"kcal":500,`) || strings.Contains(body, "Other day") {
		t.Errorf("day = %s, want only the 19 December meal", body)
	}
	if resp, _ := c.do("GET", "/api/days/yesterday", nil); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("bad date = %d, want 400", resp.StatusCode)
	}
}

func TestMeals_EditKeepsIDAndTotalsFollow(t *testing.T) {
	a, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12))

	edit := manualMeal(mealA, "Soto ayam", "dinner", 450, 20.5)
	resp, body := c.do("PUT", "/api/meals/"+mealA, edit)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"id":"`+mealA+`"`) || !strings.Contains(body, `"name":"Soto ayam"`) {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	var meals, items int
	var id string
	if err := a.pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM meals), (SELECT count(*) FROM meal_items), (SELECT id::text FROM meals)`).Scan(&meals, &items, &id); err != nil {
		t.Fatal(err)
	}
	if meals != 1 || items != 1 || id != mealA {
		t.Errorf("meals = %d, items = %d, id = %s; want one meal with the same id", meals, items, id)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, `"totals":{"kcal":450,"protein_g":20.5,`) || !strings.Contains(today, `"slot":"dinner"`) {
		t.Errorf("today = %s, want the edited numbers", today)
	}
}

func TestMeals_EditRefusesBadInputAndUnknownMeals(t *testing.T) {
	_, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12))
	if resp, _ := c.do("PUT", "/api/meals/"+mealA, manualMeal(mealA, "", "lunch", 300, 12)); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("empty name = %d, want 400", resp.StatusCode)
	}
	if resp, _ := c.do("PUT", "/api/meals/"+mealB, manualMeal(mealB, "x", "lunch", 1, 1)); resp.StatusCode != http.StatusNotFound {
		t.Errorf("unknown meal = %d, want 404", resp.StatusCode)
	}
}

func TestMeals_DeleteRemovesMealItemsAndTotals(t *testing.T) {
	a, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12))
	c.do("POST", "/api/meals", manualMeal(mealB, "Kopi", "snack", 50, 0))

	if resp, body := c.do("DELETE", "/api/meals/"+mealA, nil); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete = %d %s", resp.StatusCode, body)
	}
	var meals, items int
	if err := a.pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM meals), (SELECT count(*) FROM meal_items)`).Scan(&meals, &items); err != nil {
		t.Fatal(err)
	}
	if meals != 1 || items != 1 {
		t.Errorf("meals = %d, items = %d, want 1 and 1", meals, items)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, `"totals":{"kcal":50,`) {
		t.Errorf("today = %s, want 50 kcal", today)
	}
	if resp, _ := c.do("DELETE", "/api/meals/"+mealA, nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("second delete = %d, want 404", resp.StatusCode)
	}
}

func TestMeals_EditAndDeleteOnlyYourOwn(t *testing.T) {
	a, c := loggedIn(t)
	c.do("POST", "/api/meals", manualMeal(mealA, "Mine", "lunch", 100, 1))
	if _, err := a.pool.Exec(context.Background(),
		`INSERT INTO users (email, password_hash) VALUES ('other@example.com', 'x');
		 UPDATE meals SET user_id = (SELECT id FROM users WHERE email = 'other@example.com')`); err != nil {
		t.Fatal(err)
	}
	if resp, _ := c.do("PUT", "/api/meals/"+mealA, manualMeal(mealA, "Hacked", "lunch", 1, 1)); resp.StatusCode != http.StatusNotFound {
		t.Errorf("edit other's = %d, want 404", resp.StatusCode)
	}
	if resp, _ := c.do("DELETE", "/api/meals/"+mealA, nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("delete other's = %d, want 404", resp.StatusCode)
	}
	var n int
	_ = a.pool.QueryRow(context.Background(), `SELECT count(*) FROM meals WHERE id = $1`, mealA).Scan(&n)
	if n != 1 {
		t.Errorf("meal count = %d, want it untouched", n)
	}
}

func TestHistory_CountsMealsAndSplitsDaysAtLocalMidnight(t *testing.T) {
	a, c := loggedIn(t)                         // Jakarta is UTC+7
	a.clk.advance(8*time.Hour + 30*time.Minute) // 16:30 UTC = 23:30 on 19 Dec in Jakarta
	c.do("POST", "/api/meals", manualMeal(mealA, "Late snack", "snack", 100, 1))
	a.clk.advance(time.Hour) // 17:30 UTC = 00:30 on 20 Dec in Jakarta, still 19 Dec in UTC
	c.do("POST", "/api/meals", manualMeal(mealB, "Early breakfast", "breakfast", 200, 2))
	c.do("POST", "/api/meals", manualMeal(mealC, "Second", "breakfast", 50, 1))

	_, body := c.do("GET", "/api/history", nil)
	next := strings.Index(body, `"date":"2026-12-20","totals":{"kcal":250,"protein_g":3,"carbs_g":0,"fat_g":0},"meals":2}`)
	prev := strings.Index(body, `"date":"2026-12-19","totals":{"kcal":100,"protein_g":1,"carbs_g":0,"fat_g":0},"meals":1}`)
	if next < 0 || prev < 0 {
		t.Errorf("history = %s, want 19 December with 1 meal (100 kcal) and 20 December with 2 meals (250 kcal)", body)
	}
}

func TestHistory_AMonthReachesAnyDay(t *testing.T) {
	a, c := loggedIn(t)
	// More than the latest 90 days, and days on both edges of a month in Jakarta.
	if _, err := a.pool.Exec(context.Background(),
		`WITH m AS (INSERT INTO meals (id, user_id, eaten_at, slot, source)
		   SELECT gen_random_uuid(), (SELECT id FROM users), at, 'lunch', 'manual'
		     FROM (SELECT '2026-12-18 05:00Z'::timestamptz - n * interval '1 day' AS at FROM generate_series(0, 99) n
		           UNION ALL VALUES ('2025-02-28 16:59Z'::timestamptz), ('2025-02-28 17:00Z')) d RETURNING id)
		 INSERT INTO meal_items (meal_id, name, kcal, protein_g) SELECT id, 'x', 100, 1 FROM m`); err != nil {
		t.Fatal(err)
	}
	if _, err := a.pool.Exec(context.Background(),
		`INSERT INTO workouts (id, user_id, done_at, name, minutes, kcal) SELECT gen_random_uuid(), id, '2025-02-10 05:00Z', 'Run', 10, 100 FROM users`); err != nil {
		t.Fatal(err)
	}
	if _, body := c.do("GET", "/api/history", nil); strings.Contains(body, "2025-02") {
		t.Errorf("latest days = %s, want none of February 2025", body)
	}
	_, body := c.do("GET", "/api/history?month=2025-02", nil)
	if strings.Count(body, `"date"`) != 2 || !strings.Contains(body, `"date":"2025-02-28"`) || !strings.Contains(body, `"date":"2025-02-10"`) {
		t.Errorf("February 2025 = %s, want the 28th and the workout on the 10th", body)
	}
	for _, month := range []string{"2025", "2025-13", "x"} {
		if resp, body := c.do("GET", "/api/history?month="+month, nil); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_month") {
			t.Errorf("month %s = %d %s, want 400 invalid_month", month, resp.StatusCode, body)
		}
	}
}

func TestMeals_EditMovesAMealToAnotherDay(t *testing.T) {
	_, c := loggedIn(t) // 2026-12-19 15:00 in Jakarta
	c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12))
	edit := manualMeal(mealA, "Soto", "lunch", 300, 12)

	// Its own day, or none: the time it was eaten stays.
	for _, date := range []string{"", "2026-12-19"} {
		edit["date"] = date
		if resp, body := c.do("PUT", "/api/meals/"+mealA, edit); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"eaten_at":"2026-12-19T08:00:00Z"`) {
			t.Errorf("edit with date %q = %d %s, want the time unchanged", date, resp.StatusCode, body)
		}
	}
	edit["date"] = "2026-12-17"
	if resp, body := c.do("PUT", "/api/meals/"+mealA, edit); resp.StatusCode != http.StatusOK || !strings.Contains(body, `"eaten_at":"2026-12-17T05:30:00Z"`) {
		t.Errorf("move = %d %s, want 17 December at 12:30 in Jakarta", resp.StatusCode, body)
	}
	if _, body := c.do("GET", "/api/today", nil); !strings.Contains(body, `"meals":[]`) {
		t.Errorf("today = %s, want the meal gone", body)
	}
	edit["date"] = "2026-12-20"
	if resp, body := c.do("PUT", "/api/meals/"+mealA, edit); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_meal") {
		t.Errorf("move to tomorrow = %d %s, want 400", resp.StatusCode, body)
	}
}
