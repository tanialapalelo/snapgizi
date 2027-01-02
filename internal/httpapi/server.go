// Package httpapi is the handler layer: it turns HTTP requests into calls on
// services and writes JSON back. Business rules live in services, SQL lives in
// repositories; handlers only parse, validate, call and respond.
package httpapi

import (
	"context"
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"

	"github.com/tanialapalelo/snapgizi/internal/auth"
	"github.com/tanialapalelo/snapgizi/internal/meals"
	"github.com/tanialapalelo/snapgizi/internal/profile"
	"github.com/tanialapalelo/snapgizi/internal/scan"
	"github.com/tanialapalelo/snapgizi/internal/weight"
	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

// Pinger reports whether the database is reachable.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Deps are the things the handlers need. Tests pass real ones (a real
// Postgres pool); only the Claude client is ever faked.
type Deps struct {
	DB     Pinger
	Static fs.FS // the built web app; nil or empty serves a placeholder page
	Logger *slog.Logger
	// Version is the build that is running, set at build time. Empty means "dev".
	Version string
	// Auth is the accounts service; every /api route except health and
	// /api/auth/* needs one of its sessions.
	Auth *auth.Service
	// Profile holds onboarding answers and targets.
	Profile *profile.Service
	// Meals saves meals and adds up the user's local day.
	Meals *meals.Service
	// Weight keeps one weight per local day.
	Weight *weight.Service
	// Scan reads meal photos with the AI; nil turns scanning off.
	Scan *scan.Service
	// Workouts records exercise and estimates the kcal burned.
	Workouts *workouts.Service
	// TrustProxy reads the client address from X-Forwarded-For (set it only
	// when nginx is the sole way in).
	TrustProxy bool
}

// New returns the root handler: /api/* for the API, everything else for the
// embedded web app.
func New(d Deps) http.Handler {
	if d.Logger == nil {
		d.Logger = slog.Default()
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth(d))
	mux.HandleFunc("POST /api/auth/signup", handleSignUp(d))
	mux.HandleFunc("POST /api/auth/login", handleLogin(d))
	mux.HandleFunc("POST /api/auth/logout", handleLogout(d))
	mux.HandleFunc("GET /api/auth/session", handleSession(d))
	mux.HandleFunc("GET /api/me", handleMe(d))
	mux.HandleFunc("POST /api/targets/suggest", handleSuggestTargets(d))
	mux.HandleFunc("PUT /api/profile", handleSaveProfile(d))
	mux.HandleFunc("PUT /api/targets", handleSaveTargets(d))
	mux.HandleFunc("PUT /api/password", handleChangePassword(d))
	mux.HandleFunc("PUT /api/timezone", handleSetTimezone(d))
	mux.HandleFunc("GET /api/weight", handleGetWeight(d))
	mux.HandleFunc("GET /api/weight/history", handleWeightHistory(d))
	mux.HandleFunc("GET /api/meals/recent", handleRecentMeals(d))
	mux.HandleFunc("PUT /api/weight", handleLogWeight(d))
	mux.HandleFunc("POST /api/meals", handleAddMeal(d))
	mux.HandleFunc("POST /api/meals/estimate", handleEstimateMeal(d))
	mux.HandleFunc("POST /api/scan", handleScan(d))
	mux.HandleFunc("GET /api/meals/{id}/thumbnail", handleThumbnail(d))
	mux.HandleFunc("PUT /api/meals/{id}", handleEditMeal(d))
	mux.HandleFunc("DELETE /api/meals/{id}", handleDeleteMeal(d))
	mux.HandleFunc("DELETE /api/meals/{id}/items/{itemID}", handleRemoveItem(d))
	mux.HandleFunc("POST /api/workouts/estimate", handleEstimateWorkout(d))
	mux.HandleFunc("POST /api/workouts", handleAddWorkout(d))
	mux.HandleFunc("PUT /api/workouts/{id}", handleEditWorkout(d))
	mux.HandleFunc("DELETE /api/workouts/{id}", handleDeleteWorkout(d))
	mux.HandleFunc("GET /api/today", handleToday(d))
	mux.HandleFunc("GET /api/history", handleHistory(d))
	mux.HandleFunc("GET /api/days/{date}", handleDay(d))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "no such API route")
	})
	mux.Handle("/", spaHandler(d.Static))

	// Browsers say where a request comes from; one that changes something must
	// come from this site, not another one using the visitor's cookie.
	sameOrigin := http.NewCrossOriginProtection()
	sameOrigin.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusForbidden, "cross_origin", "open Snapgizi itself to do that")
	}))
	return securityHeaders(sameOrigin.Handler(requireSession(d, mux)))
}

// errorBody is the shape of every API error response.
type errorBody struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorBody{Error: code, Message: message})
}

// contentPolicy lets the page run only its own files and the maintainer's
// Umami (see web/index.html), so injected markup cannot run code. data: and
// blob: are photos in the browser's memory: previews, and the photo a new
// thumbnail is cut from (web/src/thumbCrop.ts fetches it).
const contentPolicy = "default-src 'self'; script-src 'self' https://stats.madebytl.com; " +
	"connect-src 'self' blob: https://stats.madebytl.com; img-src 'self' data: blob:; " +
	"object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", contentPolicy)
		h.Set("Strict-Transport-Security", "max-age=31536000")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			h.Set("Cache-Control", "no-store") // personal data; the thumbnail handler sets its own
		}
		next.ServeHTTP(w, r)
	})
}
