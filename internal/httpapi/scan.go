package httpapi

import (
	"encoding/base64"
	"errors"
	"io"
	"net/http"

	"github.com/tanialapalelo/snapgizi/internal/scan"
)

// maxScanBody covers three browser-resized photos (a few hundred KB each) with room to spare.
const maxScanBody = 12 << 20

type scanResponse struct {
	Items     []scan.Item     `json:"items"`
	Questions []scan.Question `json:"questions"`
	Note      string          `json:"note"`
	// Thumbnail is the base64 JPEG of the first photo; the app sends it back when saving.
	Thumbnail string `json:"thumbnail"`
}

// handleScan reads 1 to 3 photos (multipart field "photos") in one AI call.
// The photos live in memory for this request only.
func handleScan(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if d.Scan == nil {
			writeError(w, http.StatusServiceUnavailable, "scan_unavailable", "scanning is not set up, add the meal manually")
			return
		}
		photos, hints, ok := readScanForm(w, r)
		if !ok {
			return
		}
		u := userFrom(r.Context())
		out, err := d.Scan.Scan(r.Context(), u.ID, u.Timezone, photos, hints)
		switch {
		case errors.Is(err, scan.ErrTooManyPhotos):
			writeError(w, http.StatusBadRequest, "photo_count", "send 1 to 3 photos")
		case errors.Is(err, scan.ErrInvalidOrigin):
			writeError(w, http.StatusBadRequest, "invalid_origin", "origins must be home_cooked, restaurant or packaged")
		case errors.Is(err, scan.ErrNoteTooLong):
			writeError(w, http.StatusBadRequest, "note_too_long", "the note must be at most 200 characters")
		case errors.Is(err, scan.ErrNotJPEG):
			writeError(w, http.StatusBadRequest, "invalid_photo", "photos must be JPEG images")
		case errors.Is(err, scan.ErrCapReached):
			writeError(w, http.StatusTooManyRequests, "scan_limit", "You have used today's scans. Add the meal manually.")
		case errors.Is(err, scan.ErrUnavailable):
			writeError(w, http.StatusServiceUnavailable, "scan_unavailable", "scanning is not set up, add the meal manually")
		case errors.Is(err, scan.ErrAnalysis):
			d.Logger.Error("scan failed", "err", err) // never the photos or the AI request
			writeError(w, http.StatusBadGateway, "scan_failed", "The photos could not be read. Add the meal manually.")
		case err != nil:
			writeMealsInternal(d, w, "scan", err)
		default:
			writeJSON(w, http.StatusOK, scanResponse{
				Items: nonNil(out.Result.Items), Questions: nonNil(out.Result.Questions), Note: out.Result.Note,
				Thumbnail: base64.StdEncoding.EncodeToString(out.Thumbnail),
			})
		}
	}
}

type estimateMealRequest struct {
	Text    string   `json:"text"`
	Origins []string `json:"origins"`
}

type estimatedItem struct {
	Name    string `json:"name"`
	Portion string `json:"portion"`
	Kcal    int    `json:"kcal"`
}

type estimateMealResponse struct {
	Name     string  `json:"name"`
	Kcal     int     `json:"kcal"`
	ProteinG float64 `json:"protein_g"`
	CarbsG   float64 `json:"carbs_g"`
	FatG     float64 `json:"fat_g"`
	// Items are what the AI assumed, for the user to check.
	Items []estimatedItem `json:"items"`
}

// handleEstimateMeal reads a meal described in words. It saves nothing: the
// numbers fill the form, where the user can change them.
func handleEstimateMeal(d Deps) http.HandlerFunc {
	unavailable := func(w http.ResponseWriter) {
		writeError(w, http.StatusServiceUnavailable, "estimate_unavailable", "Estimates are not set up here. Type the numbers yourself.")
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if d.Scan == nil {
			unavailable(w)
			return
		}
		var req estimateMealRequest
		if !decodeWorkoutBody(w, r, &req) {
			return
		}
		u := userFrom(r.Context())
		est, err := d.Scan.EstimateText(r.Context(), u.ID, u.Timezone, req.Text, req.Origins)
		switch {
		case errors.Is(err, scan.ErrInvalidText):
			writeError(w, http.StatusBadRequest, "invalid_text", "Describe the meal in 1 to 300 characters")
		case errors.Is(err, scan.ErrInvalidOrigin):
			writeError(w, http.StatusBadRequest, "invalid_origin", "origins must be home_cooked, restaurant or packaged")
		case errors.Is(err, scan.ErrCapReached):
			writeError(w, http.StatusTooManyRequests, "estimate_limit", "You have used today's scans and estimates. Type the numbers yourself.")
		case errors.Is(err, scan.ErrUnavailable):
			unavailable(w)
		case errors.Is(err, scan.ErrNotFood):
			writeError(w, http.StatusUnprocessableEntity, "not_food", "No food found in that. Name the food and how much, or type the numbers yourself.")
		case errors.Is(err, scan.ErrAnalysis):
			d.Logger.Error("meal estimate failed", "err", err) // never the typed text
			writeError(w, http.StatusBadGateway, "estimate_failed", "The estimate did not work. Try again, or type the numbers yourself.")
		case err != nil:
			writeMealsInternal(d, w, "estimate meal", err)
		default:
			resp := estimateMealResponse{Name: est.Name, Kcal: est.Kcal, ProteinG: est.ProteinG, CarbsG: est.CarbsG, FatG: est.FatG}
			for _, it := range est.Items {
				resp.Items = append(resp.Items, estimatedItem{Name: it.Name, Portion: it.Portion, Kcal: it.Kcal})
			}
			writeJSON(w, http.StatusOK, resp)
		}
	}
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// maxFieldBytes bounds the text fields: 200 characters are at most 800 bytes,
// so anything larger is refused as too long without reading the rest.
const maxFieldBytes = 1024

// readScanForm reads the "photos" parts of a multipart body into memory, plus
// the optional "origins" (one field per origin, or the old "origin") and "note" text fields. A 4th photo is refused here,
// before it is read.
func readScanForm(w http.ResponseWriter, r *http.Request) ([][]byte, scan.Hints, bool) {
	var hints scan.Hints
	r.Body = http.MaxBytesReader(w, r.Body, maxScanBody)
	mr, err := r.MultipartReader()
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "send the photos as multipart/form-data")
		return nil, hints, false
	}
	var photos [][]byte
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			return photos, hints, true
		}
		if err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "the photos could not be read")
			return nil, hints, false
		}
		switch part.FormName() {
		case "origin", "origins", "note":
			b, err := io.ReadAll(io.LimitReader(part, maxFieldBytes+1))
			if err != nil {
				writeError(w, http.StatusBadRequest, "bad_request", "the photos could not be read")
				return nil, hints, false
			}
			if len(b) > maxFieldBytes {
				writeError(w, http.StatusBadRequest, "note_too_long", "the note must be at most 200 characters")
				return nil, hints, false
			}
			if name := part.FormName(); name == "origin" || name == "origins" {
				// One field per origin; "origin" is what an app that has not updated sends.
				if v := string(b); v != "" {
					hints.Origins = append(hints.Origins, v)
				}
			} else {
				hints.Note = string(b)
			}
		case "photos":
			if len(photos) == scan.MaxPhotos {
				writeError(w, http.StatusBadRequest, "photo_count", "send 1 to 3 photos")
				return nil, hints, false
			}
			b, err := io.ReadAll(part)
			if err != nil {
				writeError(w, http.StatusBadRequest, "bad_request", "the photos could not be read")
				return nil, hints, false
			}
			photos = append(photos, b)
		}
	}
}
