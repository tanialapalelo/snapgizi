package httpapi

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"

	"github.com/tanialapalelo/snapgizi/internal/profile"
)

const maxProfileBody = 4 << 10

type targetsResponse struct {
	Kcal     int `json:"kcal"`
	ProteinG int `json:"protein_g"`
}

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
}

type saveRequest struct {
	Sex            profile.Sex      `json:"sex"`
	Age            int              `json:"age"`
	HeightCm       int              `json:"height_cm"`
	Activity       profile.Activity `json:"activity"`
	Goal           profile.Goal     `json:"goal"`
	TargetKcal     int              `json:"target_kcal"`
	TargetProteinG int              `json:"target_protein_g"`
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
			targetsResponse: targetsResponse{Kcal: s.Kcal, ProteinG: s.ProteinG},
			KcalWhy:         s.KcalWhy, ProteinWhy: s.ProteinWhy,
		})
	}
}

func handleSaveProfile(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req saveRequest
		if !decodeProfileBody(w, r, &req) {
			return
		}
		err := d.Profile.Save(r.Context(), userFrom(r.Context()).ID, profile.Saved{
			Sex: req.Sex, Age: req.Age, HeightCm: req.HeightCm, Activity: req.Activity, Goal: req.Goal,
			Targets: profile.Targets{Kcal: req.TargetKcal, ProteinG: req.TargetProteinG},
		})
		if err != nil {
			writeProfileError(d, w, "save profile", err)
			return
		}
		writeJSON(w, http.StatusOK, targetsResponse{Kcal: req.TargetKcal, ProteinG: req.TargetProteinG})
	}
}
