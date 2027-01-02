package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/meals"
	"github.com/tanialapalelo/snapgizi/internal/scan"
	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

const maxMealBody = 1 << 20 // a scanned meal carries its thumbnail (about 35 KB, more for a detailed photo) as base64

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
	// Date (YYYY-MM-DD, the user's local day) adds to an earlier day; without it
	// the meal is eaten now. On an edit it moves the meal to that day.
	Date string `json:"date"`
	// Items and Thumbnail come from a checked scan; leave them out for a manual meal.
	Items   []scannedItem `json:"items"`
	Origins originsField  `json:"origins"`
	// Origin is the single origin an app that has not updated yet still sends.
	Origin    originsField `json:"origin"`
	Thumbnail string       `json:"thumbnail"` // base64 JPEG, as the scan returned it
}

// originsField tells origins left out of the JSON from origins sent as null:
// UnmarshalJSON only runs when the key is there. It reads a list, or one
// string (the old single "origin").
type originsField struct {
	Set    bool
	Values []string // nil for null
}

func (o *originsField) UnmarshalJSON(b []byte) error {
	o.Set = true
	switch {
	case string(b) == "null":
		return nil
	case len(b) > 0 && b[0] == '[':
		return json.Unmarshal(b, &o.Values)
	}
	var one string
	if err := json.Unmarshal(b, &one); err != nil {
		return err
	}
	if one != "" {
		o.Values = []string{one}
	}
	return nil
}

// originsOf picks what the request named: "origins", else the old "origin".
func (r addMealRequest) originsOf() originsField {
	if r.Origins.Set {
		return r.Origins
	}
	return r.Origin
}

// editMealRequest is the slot plus the items to change. Items are matched by
// id; items left out stay as they are. Without items, the name and numbers go
// to the meal's only item.
type editMealRequest struct {
	addMealRequest
	Items []editItem `json:"items"`
	// RemoveItems are deleted in the same transaction as the changes.
	RemoveItems []int64 `json:"remove_items"`
}

type editItem struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Kcal     int      `json:"kcal"`
	ProteinG float64  `json:"protein_g"`
	CarbsG   *float64 `json:"carbs_g"`
	FatG     *float64 `json:"fat_g"`
}

// itemResponse is one item of a meal.
type itemResponse struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Portion string `json:"portion"`
	nutritionResponse
	Uncertain bool `json:"uncertain"`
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
	// Origins lists home_cooked, restaurant and packaged: empty when unknown.
	Origins []string `json:"origins"`
	// Origin is the first of Origins (or null), for an app that has not updated yet.
	Origin *string        `json:"origin"`
	Items  []itemResponse `json:"items"`
}

func newMealResponse(m meals.Meal) mealResponse {
	items := make([]itemResponse, 0, len(m.Items))
	for _, it := range m.Items {
		items = append(items, itemResponse{
			ID: it.ID, Name: it.Name, Portion: it.Portion,
			nutritionResponse: newNutritionResponse(it.Nutrition), Uncertain: it.Uncertain,
		})
	}
	origins := m.Origins
	if origins == nil {
		origins = []string{}
	}
	var origin *string
	if len(origins) > 0 {
		origin = &origins[0]
	}
	return mealResponse{
		Origins: origins, Origin: origin, ID: m.ID, Slot: string(m.Slot), Name: m.Name,
		nutritionResponse: newNutritionResponse(m.Nutrition), EatenAt: m.EatenAt, HasThumbnail: m.HasThumbnail,
		Items: items,
	}
}

type todayResponse struct {
	Date   string            `json:"date"`
	Totals nutritionResponse `json:"totals"`
	Meals  []mealResponse    `json:"meals"`
	// Workouts and their kcal total are shown next to the meals but never added to Totals.
	Workouts     []workoutResponse `json:"workouts"`
	WorkoutsKcal int               `json:"workouts_kcal"`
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
			ID: req.ID, Name: req.Name, Slot: meals.Slot(req.Slot), Origins: req.originsOf().Values,
			Nutrition: meals.Nutrition{
				Kcal: req.Kcal, ProteinTenths: tenths(req.ProteinG),
				CarbsTenths: optionalTenths(req.CarbsG), FatTenths: optionalTenths(req.FatG),
			},
		}
		u := userFrom(r.Context())
		var saved meals.Meal
		var created bool
		var err error
		if len(req.Items) == 0 {
			saved, created, err = d.Meals.AddManual(r.Context(), u.ID, u.Timezone, req.Date, meal)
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
			saved, created, err = d.Meals.AddScanned(r.Context(), u.ID, u.Timezone, req.Date, meal)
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
		resp := newTodayResponse(day)
		done, err := d.Workouts.OnDay(r.Context(), u.ID, u.Timezone, day.Date)
		if err != nil {
			writeMealsInternal(d, w, "load today's workouts", err)
			return
		}
		resp.addWorkouts(done)
		writeJSON(w, http.StatusOK, resp)
	}
}

type dayTotalsResponse struct {
	Date   string            `json:"date"`
	Totals nutritionResponse `json:"totals"`
	Meals  int               `json:"meals"`
}

// mergeHistory lists the days with meals as they are and adds the days that
// have only workouts, with no meals and zero totals (the app says "no meals
// logged" and leaves them out of its averages). Newest first, at most
// workouts.HistoryDays.
func mergeHistory(mealDays []meals.Day, workoutDays []string) []dayTotalsResponse {
	byDate := make(map[string]dayTotalsResponse, len(mealDays)+len(workoutDays))
	dates := make([]string, 0, len(mealDays)+len(workoutDays))
	for _, day := range mealDays {
		byDate[day.Date] = dayTotalsResponse{Date: day.Date, Totals: newNutritionResponse(day.Totals), Meals: day.MealCount}
		dates = append(dates, day.Date)
	}
	for _, date := range workoutDays {
		if _, ok := byDate[date]; !ok {
			byDate[date] = dayTotalsResponse{Date: date}
			dates = append(dates, date)
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(dates)))
	dates = dates[:min(len(dates), workouts.HistoryDays)]
	resp := make([]dayTotalsResponse, 0, len(dates))
	for _, date := range dates {
		resp = append(resp, byDate[date])
	}
	return resp
}

// recentMealResponse is a meal eaten before: what the add form needs to fill itself.
type recentMealResponse struct {
	Name string `json:"name"`
	nutritionResponse
	Origins []string `json:"origins"`
}

func handleRecentMeals(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		list, err := d.Meals.Recent(r.Context(), userFrom(r.Context()).ID)
		if err != nil {
			writeMealsInternal(d, w, "load recent meals", err)
			return
		}
		resp := make([]recentMealResponse, 0, len(list))
		for _, m := range list {
			resp = append(resp, recentMealResponse{Name: m.Name, nutritionResponse: newNutritionResponse(m.Nutrition), Origins: m.Origins})
		}
		writeJSON(w, http.StatusOK, map[string]any{"meals": resp})
	}
}

// handleHistory lists the latest days, or with ?month=2026-12 that month's.
func handleHistory(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := userFrom(r.Context())
		month := r.URL.Query().Get("month")
		days, err := d.Meals.History(r.Context(), u.ID, u.Timezone, month)
		var invalid *meals.InvalidError
		if errors.As(err, &invalid) {
			writeError(w, http.StatusBadRequest, "invalid_month", invalid.Message)
			return
		}
		if err != nil {
			writeMealsInternal(d, w, "load history", err)
			return
		}
		workoutDays, err := d.Workouts.Days(r.Context(), u.ID, u.Timezone, month)
		if err != nil {
			writeMealsInternal(d, w, "load workout days", err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"days": mergeHistory(days, workoutDays)})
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
			resp := newTodayResponse(day)
			done, err := d.Workouts.OnDay(r.Context(), u.ID, u.Timezone, day.Date)
			if err != nil {
				writeMealsInternal(d, w, "load the day's workouts", err)
				return
			}
			resp.addWorkouts(done)
			writeJSON(w, http.StatusOK, resp)
		}
	}
}

func handleEditMeal(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req editMealRequest
		r.Body = http.MaxBytesReader(w, r.Body, maxMealBody)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with the meal")
			return
		}
		// The id in the path wins: an edit never changes it.
		meal := meals.Meal{
			ID: r.PathValue("id"), Name: req.Name, Slot: meals.Slot(req.Slot),
			Origins: req.originsOf().Values, SetOrigins: req.originsOf().Set,
			Nutrition: meals.Nutrition{
				Kcal: req.Kcal, ProteinTenths: tenths(req.ProteinG),
				CarbsTenths: optionalTenths(req.CarbsG), FatTenths: optionalTenths(req.FatG),
				KeepCarbs: req.CarbsG == nil, KeepFat: req.FatG == nil,
			},
		}
		meal.RemoveItems = req.RemoveItems
		for _, it := range req.Items {
			meal.Items = append(meal.Items, meals.Item{ID: it.ID, Name: it.Name, Nutrition: meals.Nutrition{
				Kcal: it.Kcal, ProteinTenths: tenths(it.ProteinG),
				CarbsTenths: optionalTenths(it.CarbsG), FatTenths: optionalTenths(it.FatG),
				KeepCarbs: it.CarbsG == nil, KeepFat: it.FatG == nil,
			}})
		}
		u := userFrom(r.Context())
		saved, err := d.Meals.Edit(r.Context(), u.ID, u.Timezone, req.Date, meal)
		var invalid *meals.InvalidError
		switch {
		case errors.As(err, &invalid):
			writeError(w, http.StatusBadRequest, "invalid_meal", invalid.Message)
		case errors.Is(err, meals.ErrNotFound):
			writeError(w, http.StatusNotFound, "meal_not_found", "that meal does not exist")
		case errors.Is(err, meals.ErrLastItem):
			writeError(w, http.StatusConflict, "last_item", "this would remove every item: delete the whole meal instead")
		case err != nil:
			writeMealsInternal(d, w, "edit meal", err)
		default:
			writeJSON(w, http.StatusOK, newMealResponse(saved))
		}
	}
}

func handleRemoveItem(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		itemID, perr := strconv.ParseInt(r.PathValue("itemID"), 10, 64)
		if perr != nil {
			writeError(w, http.StatusNotFound, "item_not_found", "that item does not exist")
			return
		}
		saved, err := d.Meals.RemoveItem(r.Context(), userFrom(r.Context()).ID, r.PathValue("id"), itemID)
		switch {
		case errors.Is(err, meals.ErrNotFound):
			writeError(w, http.StatusNotFound, "item_not_found", "that item does not exist")
		case errors.Is(err, meals.ErrLastItem):
			writeError(w, http.StatusConflict, "last_item", "this is the last item: delete the whole meal instead")
		case err != nil:
			writeMealsInternal(d, w, "remove item", err)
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
	clean, err := scan.Thumbnail(raw, scan.MaxThumbnailPixels)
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
