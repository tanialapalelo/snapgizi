package httpapi

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"

	"github.com/tanialapalelo/snapgizi/internal/profile"
)

const maxProfileBody = 4 << 10

// targetsResponse carries grams of carbs and fat with one decimal. Floats exist
// only at this edge; the service and the database use tenths.
type targetsResponse struct {
	Kcal     int     `json:"kcal"`
	ProteinG int     `json:"protein_g"`
	CarbsG   float64 `json:"carbs_g"`
	FatG     float64 `json:"fat_g"`
}

func newTargetsResponse(t profile.Targets) targetsResponse {
	return targetsResponse{Kcal: t.Kcal, ProteinG: t.ProteinG, CarbsG: float64(t.CarbsTenthsG) / 10, FatG: float64(t.FatTenthsG) / 10}
}

func tenths(grams float64) int { return int(math.Round(grams * 10)) }

type suggestRequest struct {
	Sex      profile.Sex      `json:"sex"`
	Age      int              `json:"age"`
	HeightCm int              `json:"height_cm"`
	WeightKg float64          `json:"weight_kg"`
	Activity profile.Activity `json:"activity"`
	Goal     profile.Goal     `json:"goal"`
}

type suggestResponse struct {
	targetsResponse
	KcalWhy    string `json:"kcal_why"`
	ProteinWhy string `json:"protein_why"`
	CarbsWhy   string `json:"carbs_why"`
	FatWhy     string `json:"fat_why"`
}

type saveRequest struct {
	Sex            profile.Sex      `json:"sex"`
	Age            int              `json:"age"`
	HeightCm       int              `json:"height_cm"`
	Activity       profile.Activity `json:"activity"`
	Goal           profile.Goal     `json:"goal"`
	TargetKcal     int              `json:"target_kcal"`
	TargetProteinG int              `json:"target_protein_g"`
	TargetCarbsG   float64          `json:"target_carbs_g"`
	TargetFatG     float64          `json:"target_fat_g"`
}

func decodeProfileBody(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxProfileBody)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with your details")
		return false
	}
	return true
}

// writeProfileError answers a refused answer with 400 and anything else with 500.
func writeProfileError(d Deps, w http.ResponseWriter, what string, err error) {
	var invalid *profile.InvalidError
	if errors.As(err, &invalid) {
		writeError(w, http.StatusBadRequest, "invalid_profile", invalid.Message)
		return
	}
	d.Logger.Error(what+" failed", "err", err)
	writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
}

func handleSuggestTargets(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req suggestRequest
		if !decodeProfileBody(w, r, &req) {
			return
		}
		// Rounding to tenths of a kg at the edge keeps floats out of the maths.
		weight := int(math.Round(req.WeightKg * 10))
		s, err := d.Profile.SuggestTargets(profile.Stats{
			Sex: req.Sex, Age: req.Age, HeightCm: req.HeightCm, WeightTenthsKg: weight,
			Activity: req.Activity, Goal: req.Goal,
		})
		if err != nil {
			writeProfileError(d, w, "suggest targets", err)
			return
		}
		writeJSON(w, http.StatusOK, suggestResponse{
			targetsResponse: newTargetsResponse(profile.Targets{
				Kcal: s.Kcal, ProteinG: s.ProteinG, CarbsTenthsG: s.CarbsTenthsG, FatTenthsG: s.FatTenthsG,
			}),
			KcalWhy: s.KcalWhy, ProteinWhy: s.ProteinWhy, CarbsWhy: s.CarbsWhy, FatWhy: s.FatWhy,
		})
	}
}

func handleSaveProfile(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req saveRequest
		if !decodeProfileBody(w, r, &req) {
			return
		}
		targets := profile.Targets{
			Kcal: req.TargetKcal, ProteinG: req.TargetProteinG,
			CarbsTenthsG: tenths(req.TargetCarbsG), FatTenthsG: tenths(req.TargetFatG),
		}
		err := d.Profile.Save(r.Context(), userFrom(r.Context()).ID, profile.Saved{
			Sex: req.Sex, Age: req.Age, HeightCm: req.HeightCm, Activity: req.Activity, Goal: req.Goal,
			Targets: targets,
		})
		if err != nil {
			writeProfileError(d, w, "save profile", err)
			return
		}
		writeJSON(w, http.StatusOK, newTargetsResponse(targets))
	}
}
