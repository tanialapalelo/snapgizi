package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

const maxWorkoutBody = 4 << 10

// decodeWorkoutBody reads a small JSON body; it writes the error itself.
func decodeWorkoutBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxWorkoutBody)
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body")
		return false
	}
	return true
}

type workoutResponse struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Minutes int       `json:"minutes"`
	Kcal    int       `json:"kcal"`
	DoneAt  time.Time `json:"done_at"`
	VideoID *string   `json:"video_id"`
	// HandTyped entries have no MET: their kcal are typed and do not follow the minutes.
	HandTyped bool `json:"hand_typed"`
}

func newWorkoutResponse(w workouts.Workout) workoutResponse {
	var video *string
	if w.VideoID != "" {
		video = &w.VideoID
	}
	return workoutResponse{
		ID: w.ID, Name: w.Name, Minutes: w.Minutes, Kcal: w.Kcal, DoneAt: w.DoneAt,
		VideoID: video, HandTyped: w.METTenths == 0,
	}
}

// addWorkouts puts the day's workouts and their total on a Today or Day response.
func (t *todayResponse) addWorkouts(day workouts.Day) {
	t.Workouts = make([]workoutResponse, 0, len(day.Workouts))
	for _, w := range day.Workouts {
		t.Workouts = append(t.Workouts, newWorkoutResponse(w))
	}
	t.WorkoutsKcal = day.TotalKcal
}

func writeWorkoutError(d Deps, w http.ResponseWriter, what string, err error) {
	var invalid *workouts.InvalidError
	switch {
	case errors.As(err, &invalid):
		writeError(w, http.StatusBadRequest, "invalid_workout", invalid.Message)
	case errors.Is(err, workouts.ErrNotFound):
		writeError(w, http.StatusNotFound, "workout_not_found", "that workout does not exist")
	case errors.Is(err, workouts.ErrIDTaken):
		writeError(w, http.StatusConflict, "workout_id_taken", "that workout id is already used")
	case errors.Is(err, workouts.ErrWeightNeeded):
		writeError(w, http.StatusConflict, "weight_needed", "Log your weight first: kcal burned need it.")
	case errors.Is(err, workouts.ErrCapReached):
		writeError(w, http.StatusTooManyRequests, "estimate_limit", "You have used today's estimates. Type the workout in by hand.")
	case errors.Is(err, workouts.ErrUnavailable):
		writeError(w, http.StatusServiceUnavailable, "estimate_unavailable", "estimates are not set up, type the workout in by hand")
	case errors.Is(err, workouts.ErrVideoLookup):
		writeError(w, http.StatusUnprocessableEntity, "video_lookup_failed", "That video could not be looked up. Tell us what the workout was.")
	case errors.Is(err, workouts.ErrAnalysis):
		d.Logger.Error("workout estimate failed", "err", err) // never the typed text or the AI request
		writeError(w, http.StatusBadGateway, "estimate_failed", "The workout could not be estimated. Type it in by hand.")
	default:
		writeMealsInternal(d, w, what, err)
	}
}

type estimateRequest struct {
	Text    string `json:"text"`
	Minutes int    `json:"minutes"`
}

type estimateResponse struct {
	Name      string  `json:"name"`
	METTenths int     `json:"met_tenths"`
	VideoID   *string `json:"video_id"`
	HadNote   bool    `json:"had_note"`
	// Minutes is the minutes asked for, or the link's start time; null when neither.
	Minutes         *int `json:"minutes"`
	MinutesFromLink bool `json:"minutes_from_link"`
	// WeightNeeded is true when no weight is logged: the app asks for one, then saves.
	WeightNeeded bool `json:"weight_needed"`
	// WeightTenths is the weight kcal use, so the app can follow edited minutes with no new AI call.
	WeightTenths *int `json:"weight_tenths"`
	// Kcal is null until minutes and a weight are known.
	Kcal   *int `json:"kcal"`
	Reused bool `json:"reused"`
}

// handleEstimateWorkout reads a typed entry and asks the AI. It saves nothing.
func handleEstimateWorkout(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req estimateRequest
		if !decodeWorkoutBody(w, r, &req) {
			return
		}
		u := userFrom(r.Context())
		p, err := d.Workouts.Estimate(r.Context(), u.ID, u.Timezone, req.Text, req.Minutes)
		if err != nil {
			writeWorkoutError(d, w, "estimate workout", err)
			return
		}
		resp := estimateResponse{
			Name: p.Name, METTenths: p.METTenths, HadNote: p.HadNote, MinutesFromLink: p.FromLink,
			WeightNeeded: p.WeightTenths == 0, Reused: p.Reused,
		}
		if p.VideoID != "" {
			resp.VideoID = &p.VideoID
		}
		if p.WeightTenths > 0 {
			resp.WeightTenths = &p.WeightTenths
		}
		if p.Minutes > 0 {
			resp.Minutes = &p.Minutes
		}
		if p.Minutes > 0 && p.WeightTenths > 0 {
			resp.Kcal = &p.Kcal
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

type saveWorkoutRequest struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Minutes   int    `json:"minutes"`
	METTenths int    `json:"met_tenths"`
	VideoID   string `json:"video_id"`
	HadNote   bool   `json:"had_note"`
	// Kcal is read only for a hand-typed workout (no met_tenths).
	Kcal *int `json:"kcal"`
}

func handleAddWorkout(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req saveWorkoutRequest
		if !decodeWorkoutBody(w, r, &req) {
			return
		}
		e := workouts.Entry{
			ID: req.ID, Name: req.Name, VideoID: req.VideoID, Minutes: req.Minutes,
			METTenths: req.METTenths, HadNote: req.HadNote,
		}
		if req.Kcal != nil {
			e.Kcal, e.KcalSet = *req.Kcal, true
		}
		u := userFrom(r.Context())
		saved, created, err := d.Workouts.Save(r.Context(), u.ID, u.Timezone, e)
		switch {
		case err != nil:
			writeWorkoutError(d, w, "add workout", err)
		case created:
			writeJSON(w, http.StatusCreated, newWorkoutResponse(saved))
		default:
			writeJSON(w, http.StatusOK, newWorkoutResponse(saved))
		}
	}
}

type editWorkoutRequest struct {
	Name    string `json:"name"`
	Minutes int    `json:"minutes"`
	Kcal    *int   `json:"kcal"`
}

func handleEditWorkout(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req editWorkoutRequest
		if !decodeWorkoutBody(w, r, &req) {
			return
		}
		var kcal int
		if req.Kcal != nil {
			kcal = *req.Kcal
		}
		saved, err := d.Workouts.Edit(r.Context(), userFrom(r.Context()).ID, r.PathValue("id"), req.Name, req.Minutes, kcal, req.Kcal != nil)
		if err != nil {
			writeWorkoutError(d, w, "edit workout", err)
			return
		}
		writeJSON(w, http.StatusOK, newWorkoutResponse(saved))
	}
}

func handleDeleteWorkout(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := d.Workouts.Delete(r.Context(), userFrom(r.Context()).ID, r.PathValue("id")); err != nil {
			writeWorkoutError(d, w, "delete workout", err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
