package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/meals"
	"github.com/tanialapalelo/snapgizi/internal/scan"
)

const maxMealBody = 64 << 10 // a scanned meal carries its ~15 KB thumbnail as base64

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
	// Items and Thumbnail come from a checked scan; leave them out for a manual meal.
	Items     []scannedItem `json:"items"`
	Thumbnail string        `json:"thumbnail"` // base64 JPEG, as the scan returned it
}

// scannedItem is one line of a checked scan, with the answers already applied.
type scannedItem struct {
	Name      string  `json:"name"`
	Portion   string  `json:"portion"`
	Kcal      int     `json:"kcal"`
	ProteinG  float64 `json:"protein_g"`
	CarbsG    float64 `json:"carbs_g"`
	FatG      float64 `json:"fat_g"`
	Uncertain bool    `json:"uncertain"`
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
	// HasThumbnail tells the app to show /api/meals/{id}/thumbnail.
	HasThumbnail bool `json:"has_thumbnail"`
}

func newMealResponse(m meals.Meal) mealResponse {
	return mealResponse{
		ID: m.ID, Slot: string(m.Slot), Name: m.Name,
		nutritionResponse: newNutritionResponse(m.Nutrition), EatenAt: m.EatenAt, HasThumbnail: m.HasThumbnail,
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
		meal := meals.Meal{
			ID: req.ID, Name: req.Name, Slot: meals.Slot(req.Slot),
			Nutrition: meals.Nutrition{
				Kcal: req.Kcal, ProteinTenths: tenths(req.ProteinG),
				CarbsTenths: optionalTenths(req.CarbsG), FatTenths: optionalTenths(req.FatG),
			},
		}
		userID := userFrom(r.Context()).ID
		var saved meals.Meal
		var created bool
		var err error
		if len(req.Items) == 0 {
			saved, created, err = d.Meals.AddManual(r.Context(), userID, meal)
		} else {
			if meal.Thumbnail, err = cleanThumbnail(req.Thumbnail); err != nil {
				writeError(w, http.StatusBadRequest, "invalid_thumbnail", "the thumbnail must be a JPEG")
				return
			}
			meal.Nutrition = meals.Nutrition{}
			for _, it := range req.Items {
				meal.Items = append(meal.Items, meals.Item{
					Name: it.Name, Portion: it.Portion, Uncertain: it.Uncertain,
					Nutrition: meals.Nutrition{
						Kcal: it.Kcal, ProteinTenths: tenths(it.ProteinG),
						CarbsTenths: tenths(it.CarbsG), FatTenths: tenths(it.FatG),
					},
				})
			}
			saved, created, err = d.Meals.AddScanned(r.Context(), userID, meal)
		}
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

// cleanThumbnail decodes the base64 thumbnail a scan returned and re-encodes
// it, so a client cannot store anything but a small, metadata-free JPEG. An
// empty string means no thumbnail.
func cleanThumbnail(b64 string) ([]byte, error) {
	if b64 == "" {
		return nil, nil
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return nil, fmt.Errorf("decode thumbnail: %w", err)
	}
	clean, err := scan.Thumbnail(raw)
	if err != nil {
		return nil, fmt.Errorf("clean thumbnail: %w", err)
	}
	return clean, nil
}

// handleThumbnail serves a meal's thumbnail to its owner only; anyone else, and
// meals without one, get the same 404.
func handleThumbnail(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		b, err := d.Meals.Thumbnail(r.Context(), userFrom(r.Context()).ID, r.PathValue("id"))
		switch {
		case errors.Is(err, meals.ErrNotFound):
			writeError(w, http.StatusNotFound, "thumbnail_not_found", "that meal has no thumbnail")
		case err != nil:
			writeMealsInternal(d, w, "load thumbnail", err)
		default:
			w.Header().Set("Content-Type", "image/jpeg")
			w.Header().Set("Cache-Control", "private, max-age=86400")
			_, _ = w.Write(b) //nolint:gosec // G705: image/jpeg bytes the server itself re-encoded, not HTML
		}
	}
}
