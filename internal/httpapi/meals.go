package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/meals"
)

const maxMealBody = 4 << 10

// addMealRequest is a hand-entered meal. Carbs and fat are optional and count
// as 0 when left out.
type addMealRequest struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Slot     string   `json:"slot"`
	Kcal     int      `json:"kcal"`
	ProteinG float64  `json:"protein_g"`
	CarbsG   *float64 `json:"carbs_g"`
	FatG     *float64 `json:"fat_g"`
}

// nutritionResponse carries grams with one decimal. Floats exist only at this
// edge; the service and the database use tenths.
type nutritionResponse struct {
	Kcal     int     `json:"kcal"`
	ProteinG float64 `json:"protein_g"`
	CarbsG   float64 `json:"carbs_g"`
	FatG     float64 `json:"fat_g"`
}

func newNutritionResponse(n meals.Nutrition) nutritionResponse {
	return nutritionResponse{
		Kcal: n.Kcal, ProteinG: float64(n.ProteinTenths) / 10,
		CarbsG: float64(n.CarbsTenths) / 10, FatG: float64(n.FatTenths) / 10,
	}
}

type mealResponse struct {
	ID   string `json:"id"`
	Slot string `json:"slot"`
	Name string `json:"name"`
	nutritionResponse
	EatenAt time.Time `json:"eaten_at"`
}

func newMealResponse(m meals.Meal) mealResponse {
	return mealResponse{
		ID: m.ID, Slot: string(m.Slot), Name: m.Name,
		nutritionResponse: newNutritionResponse(m.Nutrition), EatenAt: m.EatenAt,
	}
}

type todayResponse struct {
	Date   string            `json:"date"`
	Totals nutritionResponse `json:"totals"`
	Meals  []mealResponse    `json:"meals"`
}

func newTodayResponse(day meals.Day) todayResponse {
	resp := todayResponse{Date: day.Date, Totals: newNutritionResponse(day.Totals), Meals: make([]mealResponse, 0, len(day.Meals))}
	for _, m := range day.Meals {
		resp.Meals = append(resp.Meals, newMealResponse(m))
	}
	return resp
}

func optionalTenths(grams *float64) int {
	if grams == nil {
		return 0
	}
	return tenths(*grams)
}

func writeMealsInternal(d Deps, w http.ResponseWriter, what string, err error) {
	d.Logger.Error(what+" failed", "err", err)
	writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
}

func handleAddMeal(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req addMealRequest
		r.Body = http.MaxBytesReader(w, r.Body, maxMealBody)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with the meal")
			return
		}
		saved, created, err := d.Meals.AddManual(r.Context(), userFrom(r.Context()).ID, meals.Meal{
			ID: req.ID, Name: req.Name, Slot: meals.Slot(req.Slot),
			Nutrition: meals.Nutrition{
				Kcal: req.Kcal, ProteinTenths: tenths(req.ProteinG),
				CarbsTenths: optionalTenths(req.CarbsG), FatTenths: optionalTenths(req.FatG),
			},
		})
		var invalid *meals.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_meal", invalid.Message)
		case errors.Is(err, meals.ErrIDTaken):
			writeError(w, http.StatusConflict, "meal_id_taken", "that meal id is already used")
		case err != nil:
			writeMealsInternal(d, w, "add meal", err)
		case created:
			writeJSON(w, http.StatusCreated, newMealResponse(saved))
		default:
			writeJSON(w, http.StatusOK, newMealResponse(saved))
		}
	}
}

func handleToday(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := userFrom(r.Context())
		day, err := d.Meals.Today(r.Context(), u.ID, u.Timezone)
		if err != nil {
			writeMealsInternal(d, w, "load today", err)
			return
		}
		writeJSON(w, http.StatusOK, newTodayResponse(day))
	}
}

type dayTotalsResponse struct {
	Date   string            `json:"date"`
	Totals nutritionResponse `json:"totals"`
}

func handleHistory(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := userFrom(r.Context())
		days, err := d.Meals.History(r.Context(), u.ID, u.Timezone)
		if err != nil {
			writeMealsInternal(d, w, "load history", err)
			return
		}
		resp := make([]dayTotalsResponse, 0, len(days))
		for _, day := range days {
			resp = append(resp, dayTotalsResponse{Date: day.Date, Totals: newNutritionResponse(day.Totals)})
		}
		writeJSON(w, http.StatusOK, map[string]any{"days": resp})
	}
}

func handleDay(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := userFrom(r.Context())
		day, err := d.Meals.OnDay(r.Context(), u.ID, u.Timezone, r.PathValue("date"))
		var invalid *meals.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_date", invalid.Message)
		case err != nil:
			writeMealsInternal(d, w, "load day", err)
		default:
			writeJSON(w, http.StatusOK, newTodayResponse(day))
		}
	}
}

func handleEditMeal(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req addMealRequest
		r.Body = http.MaxBytesReader(w, r.Body, maxMealBody)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with the meal")
			return
		}
		// The id in the path wins: an edit never changes it.
		saved, err := d.Meals.Edit(r.Context(), userFrom(r.Context()).ID, meals.Meal{
			ID: r.PathValue("id"), Name: req.Name, Slot: meals.Slot(req.Slot),
			Nutrition: meals.Nutrition{
				Kcal: req.Kcal, ProteinTenths: tenths(req.ProteinG),
				CarbsTenths: optionalTenths(req.CarbsG), FatTenths: optionalTenths(req.FatG),
			},
		})
		var invalid *meals.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_meal", invalid.Message)
		case errors.Is(err, meals.ErrNotFound):
			writeError(w, http.StatusNotFound, "meal_not_found", "that meal does not exist")
		case err != nil:
			writeMealsInternal(d, w, "edit meal", err)
		default:
			writeJSON(w, http.StatusOK, newMealResponse(saved))
		}
	}
}

func handleDeleteMeal(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		err := d.Meals.Delete(r.Context(), userFrom(r.Context()).ID, r.PathValue("id"))
		switch {
		case errors.Is(err, meals.ErrNotFound):
			writeError(w, http.StatusNotFound, "meal_not_found", "that meal does not exist")
		case err != nil:
			writeMealsInternal(d, w, "delete meal", err)
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	}
}
