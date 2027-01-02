package httpapi

import (
	"errors"
	"math"
	"net/http"

	"github.com/tanialapalelo/snapgizi/internal/auth"
	"github.com/tanialapalelo/snapgizi/internal/profile"
	"github.com/tanialapalelo/snapgizi/internal/weight"
)

// weightResponse is today's weight; WeightKg is null until it is logged.
type weightResponse struct {
	Date     string   `json:"date"`
	WeightKg *float64 `json:"weight_kg"`
}

func newWeightResponse(e weight.Entry) weightResponse {
	resp := weightResponse{Date: e.Date}
	if e.Set {
		kg := float64(e.TenthsKg) / 10
		resp.WeightKg = &kg
	}
	return resp
}

func handleGetWeight(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := userFrom(r.Context())
		e, err := d.Weight.Today(r.Context(), u.ID, u.Timezone)
		if err != nil {
			writeMealsInternal(d, w, "load weight", err)
			return
		}
		writeJSON(w, http.StatusOK, newWeightResponse(e))
	}
}

// handleWeightHistory lists the logged weights from ?from to ?to, oldest first.
func handleWeightHistory(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		list, err := d.Weight.Between(r.Context(), userFrom(r.Context()).ID, q.Get("from"), q.Get("to"))
		var invalid *weight.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_range", invalid.Message)
		case err != nil:
			writeMealsInternal(d, w, "load weights", err)
		default:
			resp := make([]weightResponse, 0, len(list))
			for _, e := range list {
				resp = append(resp, newWeightResponse(e))
			}
			writeJSON(w, http.StatusOK, map[string]any{"weights": resp})
		}
	}
}

func handleLogWeight(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			WeightKg float64 `json:"weight_kg"`
		}
		if !decodeProfileBody(w, r, &req) {
			return
		}
		u := userFrom(r.Context())
		e, err := d.Weight.LogToday(r.Context(), u.ID, u.Timezone, int(math.Round(req.WeightKg*10)))
		var invalid *weight.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_weight", invalid.Message)
		case err != nil:
			writeMealsInternal(d, w, "log weight", err)
		default:
			writeJSON(w, http.StatusOK, newWeightResponse(e))
		}
	}
}

func handleSaveTargets(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req targetsResponse
		if !decodeProfileBody(w, r, &req) {
			return
		}
		targets := profile.Targets{
			Kcal: req.Kcal, ProteinG: req.ProteinG,
			CarbsTenthsG: tenths(req.CarbsG), FatTenthsG: tenths(req.FatG),
		}
		err := d.Profile.SaveTargets(r.Context(), userFrom(r.Context()).ID, targets)
		if errors.Is(err, profile.ErrOnboardingNeeded) {
			writeError(w, http.StatusConflict, "onboarding_needed", "finish onboarding before editing targets")
			return
		}
		if err != nil {
			writeProfileError(d, w, "save targets", err)
			return
		}
		writeJSON(w, http.StatusOK, newTargetsResponse(targets))
	}
}

func handleSetTimezone(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Timezone string `json:"timezone"`
		}
		if !decodeProfileBody(w, r, &req) {
			return
		}
		err := d.Auth.SetTimezone(r.Context(), userFrom(r.Context()).ID, req.Timezone)
		switch {
		case errors.Is(err, auth.ErrInvalidTimezone):
			writeError(w, http.StatusBadRequest, "invalid_timezone", "choose a timezone like Asia/Jakarta")
		case err != nil:
			writeMealsInternal(d, w, "set timezone", err)
		default:
			writeJSON(w, http.StatusOK, userResponse{Email: userFrom(r.Context()).Email, Timezone: req.Timezone})
		}
	}
}
