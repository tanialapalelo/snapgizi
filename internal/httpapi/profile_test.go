package httpapi_test

import (
	"net/http"
	"strings"
	"testing"
)

func loggedIn(t *testing.T) (app, *client) {
	t.Helper()
	a := newApp(t)
	c := a.client(t)
	if resp, body := c.do("POST", "/api/auth/signup", creds(invited, password)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("signup = %d %s", resp.StatusCode, body)
	}
	return a, c
}

var stats = map[string]any{
	"sex": "male", "age": 30, "height_cm": 175, "weight_kg": 70, "activity": "moderate", "goal": "lose_fat",
}

func TestSuggestTargets(t *testing.T) {
	_, c := loggedIn(t)
	resp, body := c.do("POST", "/api/targets/suggest", stats)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d %s", resp.StatusCode, body)
	}
	for _, want := range []string{`"kcal":2040`, `"protein_g":126`, `"carbs_g":243.8`, `"fat_g":62.3`, `"carbs_why":"`, `"fat_why":"`, `"kcal_why":"`, `"protein_why":"`} {
		if !strings.Contains(body, want) {
			t.Errorf("body %s lacks %s", body, want)
		}
	}
}

func TestSuggestTargets_RejectsBadStats(t *testing.T) {
	_, c := loggedIn(t)
	bad := map[string]any{"sex": "male", "age": 3, "height_cm": 175, "weight_kg": 70, "activity": "moderate", "goal": "lose_fat"}
	resp, body := c.do("POST", "/api/targets/suggest", bad)
	if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, `"invalid_profile"`) {
		t.Fatalf("got %d %s, want 400 invalid_profile", resp.StatusCode, body)
	}
}

func TestProfile_RequiresSession(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	for _, p := range [][2]string{{"POST", "/api/targets/suggest"}, {"PUT", "/api/profile"}} {
		if resp, _ := c.do(p[0], p[1], stats); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", p[0], p[1], resp.StatusCode)
		}
	}
}

func TestOnboarding_SaveEditedTargets(t *testing.T) {
	_, c := loggedIn(t)

	// Before onboarding there are no targets.
	_, body := c.do("GET", "/api/me", nil)
	if !strings.Contains(body, `"targets":null`) {
		t.Fatalf("me before onboarding = %s, want targets null", body)
	}

	// The user edits the suggestion (2040 / 126) before saving.
	save := map[string]any{
		"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "lose_fat",
		"target_kcal": 2100, "target_protein_g": 140, "target_carbs_g": 230.5, "target_fat_g": 65,
	}
	resp, body := c.do("PUT", "/api/profile", save)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}

	_, body = c.do("GET", "/api/me", nil)
	if !strings.Contains(body, `"targets":{"kcal":2100,"protein_g":140,"carbs_g":230.5,"fat_g":65}`) {
		t.Errorf("me after onboarding = %s, want the edited targets", body)
	}
}

func TestOnboarding_RejectsBadSave(t *testing.T) {
	_, c := loggedIn(t)
	tests := map[string]map[string]any{
		"kcal too low":   {"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "maintain", "target_kcal": 100, "target_protein_g": 100, "target_carbs_g": 200, "target_fat_g": 60},
		"unknown goal":   {"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "bulk", "target_kcal": 2000, "target_protein_g": 100, "target_carbs_g": 200, "target_fat_g": 60},
		"carbs absurd":   {"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "maintain", "target_kcal": 2000, "target_protein_g": 100, "target_carbs_g": 5000, "target_fat_g": 60},
		"fat too low":    {"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "maintain", "target_kcal": 2000, "target_protein_g": 100, "target_carbs_g": 200, "target_fat_g": 1},
		"protein absurd": {"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "maintain", "target_kcal": 2000, "target_protein_g": 9000, "target_carbs_g": 200, "target_fat_g": 60},
	}
	for name, body := range tests {
		t.Run(name, func(t *testing.T) {
			if resp, out := c.do("PUT", "/api/profile", body); resp.StatusCode != http.StatusBadRequest {
				t.Errorf("status = %d %s, want 400", resp.StatusCode, out)
			}
		})
	}
}

func TestLogin_ReturnsTargetsLikeMe(t *testing.T) {
	_, c := loggedIn(t)
	c.do("POST", "/api/auth/logout", nil)
	c.session = nil

	// Not onboarded yet: login says targets null.
	resp, body := c.do("POST", "/api/auth/login", creds(invited, password))
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"targets":null`) {
		t.Fatalf("login before onboarding = %d %s, want targets null", resp.StatusCode, body)
	}

	save := map[string]any{
		"sex": "male", "age": 30, "height_cm": 175, "activity": "moderate", "goal": "lose_fat",
		"target_kcal": 2100, "target_protein_g": 140, "target_carbs_g": 230.5, "target_fat_g": 65,
	}
	if resp, body := c.do("PUT", "/api/profile", save); resp.StatusCode != http.StatusOK {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	c.do("POST", "/api/auth/logout", nil)
	c.session = nil

	resp, body = c.do("POST", "/api/auth/login", creds(invited, password))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("login = %d %s", resp.StatusCode, body)
	}
	_, me := c.do("GET", "/api/me", nil)
	if body != me {
		t.Errorf("login = %s, want the same as me = %s", body, me)
	}
	if !strings.Contains(body, `"targets":{"kcal":2100,"protein_g":140,"carbs_g":230.5,"fat_g":65}`) {
		t.Errorf("login after onboarding = %s, want the saved targets", body)
	}
}
