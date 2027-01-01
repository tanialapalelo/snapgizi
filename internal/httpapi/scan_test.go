package httpapi_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"log/slog"
	"math/rand/v2"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/scan"
)

// gpsMarker is a string only the test's fake EXIF block contains.
const gpsMarker = "GPS-LAT-6.2088-LON-106.8456"

// photo returns a w x h JPEG. With gps, an APP1 "Exif" segment holding the
// marker sits right after the SOI marker, as a phone camera would write it.
func photo(t *testing.T, w, h int, gps bool) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			img.Set(x, y, color.RGBA{R: uint8(x % 256), G: uint8(y % 256), B: 90, A: 255}) //nolint:gosec // x%256 fits uint8
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	b := buf.Bytes()
	if !gps {
		return b
	}
	payload := append([]byte("Exif\x00\x00"), gpsMarker...)
	seg := []byte{0xFF, 0xE1, byte((len(payload) + 2) >> 8), byte((len(payload) + 2) & 0xFF)} //nolint:gosec // short segment
	seg = append(seg, payload...)
	return append(append(append([]byte{}, b[:2]...), seg...), b[2:]...)
}

// scanDo posts photos as multipart/form-data to /api/scan.
func (c *client) scanDo(photos ...[]byte) (*http.Response, string) {
	c.t.Helper()
	return c.scanWith(nil, photos...)
}

// scanWith is scanDo plus extra text fields (origin, note).
func (c *client) scanWith(fields map[string]string, photos ...[]byte) (*http.Response, string) {
	c.t.Helper()
	return c.scanWithRepeated(fields, nil, photos...)
}

// scanWithRepeated also sends each value of repeated as its own field.
func (c *client) scanWithRepeated(fields map[string]string, repeated map[string][]string, photos ...[]byte) (*http.Response, string) {
	c.t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		if err := mw.WriteField(k, v); err != nil {
			c.t.Fatal(err)
		}
	}
	for k, vs := range repeated {
		for _, v := range vs {
			if err := mw.WriteField(k, v); err != nil {
				c.t.Fatal(err)
			}
		}
	}
	for _, p := range photos {
		part, err := mw.CreateFormFile("photos", "meal.jpg")
		if err != nil {
			c.t.Fatal(err)
		}
		_, _ = part.Write(p)
	}
	_ = mw.Close()
	req, err := http.NewRequestWithContext(context.Background(), http.MethodPost, c.base+"/api/scan", &body)
	if err != nil {
		c.t.Fatal(err)
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if c.session != nil {
		req.AddCookie(c.session)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b)
}

type scanReply struct {
	Items []struct {
		Name string `json:"name"`
		Kcal int    `json:"kcal"`
	} `json:"items"`
	Questions []struct {
		Text string `json:"text"`
	} `json:"questions"`
	Thumbnail string `json:"thumbnail"`
}

func decodeScan(t *testing.T, body string) scanReply {
	t.Helper()
	var r scanReply
	if err := json.Unmarshal([]byte(body), &r); err != nil {
		t.Fatalf("scan body %s: %v", body, err)
	}
	return r
}

func TestScan_RequiresSession(t *testing.T) {
	c := newApp(t).client(t)
	if resp, _ := c.scanDo(photo(t, 50, 50, false)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", resp.StatusCode)
	}
}

func TestScan_OnePhotoReturnsRecordedMealAndThumbnail(t *testing.T) {
	_, c := loggedIn(t)
	resp, body := c.scanDo(photo(t, 1600, 1200, false))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	r := decodeScan(t, body)
	if len(r.Items) != 1 || r.Items[0].Name == "" || len(r.Questions) != 1 {
		t.Errorf("reply = %s, want the recorded single-photo meal: 1 item, 1 question", body)
	}
	raw, err := base64.StdEncoding.DecodeString(r.Thumbnail)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		t.Fatalf("thumbnail is not a JPEG: %v", err)
	}
	if cfg.Width != 480 || cfg.Height != 360 {
		t.Errorf("thumbnail = %dx%d, want 480x360 (the long side is 480 px)", cfg.Width, cfg.Height)
	}
}

func TestScan_SmallPhotoIsNotEnlarged(t *testing.T) {
	_, c := loggedIn(t)
	resp, body := c.scanDo(photo(t, 320, 240, false))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	raw, err := base64.StdEncoding.DecodeString(decodeScan(t, body).Thumbnail)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		t.Fatalf("thumbnail is not a JPEG: %v", err)
	}
	if cfg.Width != 320 || cfg.Height != 240 {
		t.Errorf("thumbnail = %dx%d, want the photo's own 320x240", cfg.Width, cfg.Height)
	}
}

func TestScan_ThreePhotosOneCallUsesLabelRecording(t *testing.T) {
	_, c := loggedIn(t)
	resp, body := c.scanDo(photo(t, 300, 300, false), photo(t, 300, 300, false), photo(t, 300, 300, false))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	r := decodeScan(t, body)
	if len(r.Items) != 1 || r.Items[0].Kcal != 90 || !strings.Contains(r.Items[0].Name, "Fitbar") {
		t.Errorf("items = %+v, want the recorded label reading (Fitbar, 90 kcal)", r.Items)
	}
}

func TestScan_RefusesZeroFourAndNonJPEG(t *testing.T) {
	_, c := loggedIn(t)
	p := photo(t, 100, 100, false)
	tests := []struct {
		name   string
		photos [][]byte
		want   string
	}{
		{"no photos", nil, "photo_count"},
		{"a fourth photo", [][]byte{p, p, p, p}, "photo_count"},
		{"not a JPEG", [][]byte{[]byte("hello")}, "invalid_photo"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp, body := c.scanDo(tt.photos...)
			if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, tt.want) {
				t.Errorf("scan = %d %s, want 400 %s", resp.StatusCode, body, tt.want)
			}
		})
	}
}

func scansToday(t *testing.T, a app) int {
	t.Helper()
	var n int
	if err := a.pool.QueryRow(context.Background(), `SELECT coalesce(sum(count), 0) FROM scan_usage`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestScan_DailyCapCountsMealsNotPhotos(t *testing.T) {
	a, c := loggedIn(t)
	p := photo(t, 100, 100, false)

	// 15 scans of 3 photos each are 15 scans, not 45.
	for i := range 15 {
		if resp, body := c.scanDo(p, p, p); resp.StatusCode != http.StatusOK {
			t.Fatalf("scan %d = %d %s", i+1, resp.StatusCode, body)
		}
	}
	if n := scansToday(t, a); n != 15 {
		t.Errorf("scan count = %d, want 15", n)
	}
	resp, body := c.scanDo(p)
	if resp.StatusCode != http.StatusTooManyRequests || !strings.Contains(body, "scan_limit") {
		t.Fatalf("16th scan = %d %s, want 429 scan_limit", resp.StatusCode, body)
	}

	// The next local day (Jakarta) starts again at 0.
	a.clk.advance(24 * time.Hour)
	if resp, body := c.scanDo(p); resp.StatusCode != http.StatusOK {
		t.Errorf("scan next day = %d %s, want 200", resp.StatusCode, body)
	}
}

func scannedMeal(id, thumb string) map[string]any {
	return map[string]any{
		"id": id, "slot": "snack", "thumbnail": thumb,
		"items": []map[string]any{
			{"name": "Keripik tempe", "portion": "1/2 pack", "kcal": 520, "protein_g": 18.5, "carbs_g": 40, "fat_g": 30.2, "uncertain": true},
			{"name": "Es kopi", "portion": "1 glass", "kcal": 80, "protein_g": 0, "carbs_g": 20, "fat_g": 0, "uncertain": false},
		},
	}
}

func TestScan_SavedMealShowsOnTodayWithItsThumbnailOnlyForItsOwner(t *testing.T) {
	a, c := loggedIn(t)
	// The photo carries GPS EXIF; only the re-encoded thumbnail may be stored.
	original := photo(t, 1200, 900, true)
	if !bytes.Contains(original, []byte(gpsMarker)) {
		t.Fatal("test photo lacks its GPS marker")
	}
	resp, body := c.scanDo(original)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	thumb := decodeScan(t, body).Thumbnail

	if resp, body := c.do("POST", "/api/meals", scannedMeal(mealA, thumb)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	_, today := c.do("GET", "/api/today", nil)
	for _, want := range []string{
		`"totals":{"kcal":600,"protein_g":18.5,"carbs_g":60,"fat_g":30.2}`,
		`"name":"Keripik tempe, Es kopi"`, `"has_thumbnail":true`,
	} {
		if !strings.Contains(today, want) {
			t.Errorf("today = %s\nlacks %s", today, want)
		}
	}
	var items int
	if err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM meal_items`).Scan(&items); err != nil {
		t.Fatal(err)
	}
	if items != 2 {
		t.Errorf("items = %d, want 2", items)
	}

	// The stored thumbnail: a JPEG of at most 480 px with no EXIF or GPS.
	var stored []byte
	if err := a.pool.QueryRow(context.Background(), `SELECT thumbnail FROM meals WHERE id = $1`, mealA).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(stored))
	if err != nil {
		t.Fatalf("stored thumbnail is not a JPEG: %v", err)
	}
	if max(cfg.Width, cfg.Height) > 480 {
		t.Errorf("stored thumbnail is %dx%d, want at most 480 px on the long side", cfg.Width, cfg.Height)
	}
	if bytes.Contains(stored, []byte("Exif")) || bytes.Contains(stored, []byte(gpsMarker)) {
		t.Error("the stored thumbnail still carries EXIF or GPS data")
	}

	// Served to the owner as a JPEG.
	resp, got := c.do("GET", "/api/meals/"+mealA+"/thumbnail", nil)
	if resp.StatusCode != http.StatusOK || resp.Header.Get("Content-Type") != "image/jpeg" || got != string(stored) {
		t.Errorf("owner thumbnail = %d %s, want the stored JPEG", resp.StatusCode, resp.Header.Get("Content-Type"))
	}

	// Another user gets 404, the same as for a meal that does not exist.
	other := a.client(t)
	if resp, body := other.do("POST", "/api/auth/signup", creds(otherInvited, password)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("signup = %d %s", resp.StatusCode, body)
	}
	if resp, _ := other.do("GET", "/api/meals/"+mealA+"/thumbnail", nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("other user's thumbnail = %d, want 404", resp.StatusCode)
	}

	// Deleting the meal deletes the thumbnail.
	c.do("DELETE", "/api/meals/"+mealA, nil)
	if resp, _ := c.do("GET", "/api/meals/"+mealA+"/thumbnail", nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("thumbnail after delete = %d, want 404", resp.StatusCode)
	}
}

// detailedJPEG returns a side x side JPEG of random pixels: the largest file a
// thumbnail of that size can be, unlike the smooth gradient photo draws.
func detailedJPEG(t *testing.T, side int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, side, side))
	rng := rand.New(rand.NewPCG(1, 2)) //nolint:gosec // repeatable test pixels, not a secret
	for i := range img.Pix {
		img.Pix[i] = uint8(rng.UintN(256)) //nolint:gosec // below 256 fits uint8
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 78}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestScan_RecutThumbnailIsSavedAt480(t *testing.T) {
	a, c := loggedIn(t)
	thumb := base64.StdEncoding.EncodeToString(detailedJPEG(t, 480))
	if len(thumb) <= 64<<10 {
		t.Fatalf("test thumbnail is %d bytes, want one the old 64 KiB limit refused", len(thumb))
	}
	if resp, body := c.do("POST", "/api/meals", scannedMeal(mealA, thumb)); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s, want 201", resp.StatusCode, body)
	}
	var stored []byte
	if err := a.pool.QueryRow(context.Background(), `SELECT thumbnail FROM meals WHERE id = $1`, mealA).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(stored))
	if err != nil {
		t.Fatalf("stored thumbnail is not a JPEG: %v", err)
	}
	if cfg.Width != 480 || cfg.Height != 480 {
		t.Errorf("stored thumbnail = %dx%d, want 480x480", cfg.Width, cfg.Height)
	}
}

// A few hundred KB of JPEG can unpack to hundreds of MB, so the size in pixels
// is checked before decoding. The app sends 1600 px photos and 480 px thumbnails.
func TestScan_RefusesImagesWithTooManyPixels(t *testing.T) {
	a, c := loggedIn(t)
	if resp, body := c.scanDo(photo(t, 1600, 1600, false)); resp.StatusCode != http.StatusOK {
		t.Errorf("1600x1600 photo = %d %s, want 200", resp.StatusCode, body)
	}
	if resp, body := c.scanDo(photo(t, 2400, 2000, false)); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_photo") {
		t.Errorf("2400x2000 photo = %d %s, want 400 invalid_photo", resp.StatusCode, body)
	}
	if n := scansToday(t, a); n != 1 {
		t.Errorf("scans used = %d, want 1", n)
	}
	big := base64.StdEncoding.EncodeToString(photo(t, 1200, 1000, false))
	if resp, body := c.do("POST", "/api/meals", scannedMeal(mealA, big)); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_thumbnail") {
		t.Errorf("1200x1000 thumbnail = %d %s, want 400 invalid_thumbnail", resp.StatusCode, body)
	}
}

func TestScan_SaveOverTheBodyLimitIsRefused(t *testing.T) {
	_, c := loggedIn(t)
	// A valid meal except for its size, so only the limit can refuse it.
	m := scannedMeal(mealA, "")
	m["padding"] = strings.Repeat("a", 1<<20)
	if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "bad_request") {
		t.Errorf("save over 1 MiB = %d %s, want 400 bad_request", resp.StatusCode, body)
	}
}

func TestScan_EarlierSmallThumbnailIsStillServed(t *testing.T) {
	a, c := loggedIn(t)
	if resp, body := c.do("POST", "/api/meals", scannedMeal(mealA, "")); resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, body)
	}
	// Written straight to the row, as a meal saved before the limit was raised.
	old := photo(t, 200, 150, false)
	if _, err := a.pool.Exec(context.Background(), `UPDATE meals SET thumbnail = $1 WHERE id = $2`, old, mealA); err != nil {
		t.Fatal(err)
	}
	if resp, got := c.do("GET", "/api/meals/"+mealA+"/thumbnail", nil); resp.StatusCode != http.StatusOK || got != string(old) {
		t.Errorf("earlier thumbnail = %d, %d bytes, want 200 and the stored %d bytes", resp.StatusCode, len(got), len(old))
	}
}

func TestScan_FullPhotosAreNeverStored(t *testing.T) {
	a, c := loggedIn(t)
	original := photo(t, 800, 600, true)
	_, body := c.scanDo(original)
	c.do("POST", "/api/meals", scannedMeal(mealA, decodeScan(t, body).Thumbnail))

	// No column of the meal tables holds anything near a full photo.
	var biggest int
	err := a.pool.QueryRow(context.Background(), `SELECT coalesce(max(length(thumbnail)), 0) FROM meals`).Scan(&biggest)
	if err != nil {
		t.Fatal(err)
	}
	if biggest == 0 || biggest >= len(original) {
		t.Errorf("largest stored image = %d bytes, the photo is %d: want only a smaller thumbnail", biggest, len(original))
	}
}

func TestScan_SavingTwiceCreatesOneMeal(t *testing.T) {
	a, c := loggedIn(t)
	m := scannedMeal(mealA, "")
	for i, want := range []int{http.StatusCreated, http.StatusOK} {
		if resp, body := c.do("POST", "/api/meals", m); resp.StatusCode != want {
			t.Fatalf("save %d = %d %s, want %d", i+1, resp.StatusCode, body, want)
		}
	}
	var meals, items int
	if err := a.pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM meals), (SELECT count(*) FROM meal_items)`).Scan(&meals, &items); err != nil {
		t.Fatal(err)
	}
	if meals != 1 || items != 2 {
		t.Errorf("meals = %d, items = %d, want 1 and 2", meals, items)
	}
	// No thumbnail was sent: the meal has none, and its thumbnail URL is 404.
	if resp, _ := c.do("GET", "/api/meals/"+mealA+"/thumbnail", nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("thumbnail = %d, want 404", resp.StatusCode)
	}
}

func TestScan_RejectsBadThumbnailAndItems(t *testing.T) {
	_, c := loggedIn(t)
	bad := scannedMeal(mealA, base64.StdEncoding.EncodeToString([]byte("not a jpeg")))
	if resp, body := c.do("POST", "/api/meals", bad); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_thumbnail") {
		t.Errorf("bad thumbnail = %d %s, want 400 invalid_thumbnail", resp.StatusCode, body)
	}
	noName := scannedMeal(mealB, "")
	noName["items"] = []map[string]any{{"name": " ", "kcal": 10, "protein_g": 1}}
	if resp, body := c.do("POST", "/api/meals", noName); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_meal") {
		t.Errorf("nameless item = %d %s, want 400 invalid_meal", resp.StatusCode, body)
	}
}

type itemJSON struct {
	ID        int64   `json:"id"`
	Name      string  `json:"name"`
	Portion   string  `json:"portion"`
	Kcal      int     `json:"kcal"`
	ProteinG  float64 `json:"protein_g"`
	CarbsG    float64 `json:"carbs_g"`
	FatG      float64 `json:"fat_g"`
	Uncertain bool    `json:"uncertain"`
}

type mealJSON struct {
	ID           string     `json:"id"`
	Slot         string     `json:"slot"`
	Kcal         int        `json:"kcal"`
	EatenAt      time.Time  `json:"eaten_at"`
	HasThumbnail bool       `json:"has_thumbnail"`
	Items        []itemJSON `json:"items"`
}

// savedThreeItemMeal saves a scanned meal (from the recorded scan) with 3 items.
func savedThreeItemMeal(t *testing.T, c *client) (mealJSON, string) {
	t.Helper()
	_, body := c.scanDo(photo(t, 600, 400, false))
	m := scannedMeal(mealA, decodeScan(t, body).Thumbnail)
	m["items"] = append(m["items"].([]map[string]any),
		map[string]any{"name": "Sambal", "portion": "1 spoon", "kcal": 30, "protein_g": 0.5, "carbs_g": 3, "fat_g": 1.5, "uncertain": true})
	resp, saved := c.do("POST", "/api/meals", m)
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, saved)
	}
	var out mealJSON
	if err := json.Unmarshal([]byte(saved), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Items) != 3 {
		t.Fatalf("saved items = %d, want 3: %s", len(out.Items), saved)
	}
	return out, saved
}

func TestMeals_EditingOneItemKeepsTheOthers(t *testing.T) {
	a, c := loggedIn(t)
	before, _ := savedThreeItemMeal(t, c)
	a.clk.advance(time.Hour)

	edit := map[string]any{"slot": "lunch", "items": []map[string]any{
		{"id": before.Items[1].ID, "name": "Es kopi susu", "kcal": 150, "protein_g": 3, "carbs_g": 22, "fat_g": 4},
	}}
	resp, body := c.do("PUT", "/api/meals/"+mealA, edit)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	var after mealJSON
	if err := json.Unmarshal([]byte(body), &after); err != nil {
		t.Fatal(err)
	}
	if len(after.Items) != 3 {
		t.Fatalf("items after edit = %d, want 3", len(after.Items))
	}
	for _, i := range []int{0, 2} {
		if after.Items[i] != before.Items[i] {
			t.Errorf("item %d changed: %+v -> %+v", i, before.Items[i], after.Items[i])
		}
	}
	want := itemJSON{ID: before.Items[1].ID, Name: "Es kopi susu", Portion: "1 glass", Kcal: 150, ProteinG: 3, CarbsG: 22, FatG: 4}
	if after.Items[1] != want {
		t.Errorf("edited item = %+v, want %+v", after.Items[1], want)
	}
	if after.ID != before.ID || !after.EatenAt.Equal(before.EatenAt) || !after.HasThumbnail || after.Slot != "lunch" {
		t.Errorf("meal after edit = %+v, want same id, eaten time and thumbnail, slot lunch", after)
	}
	if after.Kcal != 520+150+30 {
		t.Errorf("meal kcal = %d, want 700", after.Kcal)
	}
	if _, today := c.do("GET", "/api/today", nil); !strings.Contains(today, `"totals":{"kcal":700,`) {
		t.Errorf("today = %s, want totals to follow the edit (700 kcal)", today)
	}
	if resp, _ := c.do("GET", "/api/meals/"+mealA+"/thumbnail", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("thumbnail after edit = %d, want 200", resp.StatusCode)
	}
}

func TestMeals_EditWithoutItemsRefusesSeveralItems(t *testing.T) {
	_, c := loggedIn(t)
	savedThreeItemMeal(t, c)
	resp, body := c.do("PUT", "/api/meals/"+mealA, manualMeal(mealA, "Collapsed", "lunch", 10, 1))
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("edit = %d %s, want 400", resp.StatusCode, body)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, "Sambal") {
		t.Errorf("today = %s, the items were lost", today)
	}
}

func TestMeals_EditRefusesAnItemOfAnotherMeal(t *testing.T) {
	_, c := loggedIn(t)
	before, _ := savedThreeItemMeal(t, c)
	c.do("POST", "/api/meals", manualMeal(mealB, "Toast", "snack", 100, 3))
	edit := map[string]any{"slot": "snack", "items": []map[string]any{{"id": before.Items[0].ID, "name": "x", "kcal": 1, "protein_g": 1}}}
	if resp, body := c.do("PUT", "/api/meals/"+mealB, edit); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("edit = %d %s, want 400", resp.StatusCode, body)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, "Keripik tempe") {
		t.Errorf("today = %s, the other meal's item changed", today)
	}
}

func TestMeals_RemoveOneItemButNotTheLast(t *testing.T) {
	_, c := loggedIn(t)
	before, _ := savedThreeItemMeal(t, c)
	path := func(i int) string {
		return "/api/meals/" + mealA + "/items/" + strconv.FormatInt(before.Items[i].ID, 10)
	}

	resp, body := c.do("DELETE", path(0), nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("remove = %d %s", resp.StatusCode, body)
	}
	var after mealJSON
	if err := json.Unmarshal([]byte(body), &after); err != nil {
		t.Fatal(err)
	}
	if len(after.Items) != 2 || after.Kcal != 110 || after.Items[0] != before.Items[1] {
		t.Errorf("after remove = %+v, want items 2 and 3 only (110 kcal)", after)
	}
	if resp, _ := c.do("DELETE", path(0), nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("removing it again = %d, want 404", resp.StatusCode)
	}
	if resp, _ := c.do("DELETE", path(1), nil); resp.StatusCode != http.StatusOK {
		t.Fatalf("remove second = %d", resp.StatusCode)
	}
	resp, body = c.do("DELETE", path(2), nil)
	if resp.StatusCode != http.StatusConflict || !strings.Contains(body, "last_item") {
		t.Errorf("remove last = %d %s, want 409 last_item", resp.StatusCode, body)
	}
	if _, today := c.do("GET", "/api/today", nil); !strings.Contains(today, `"name":"Sambal"`) {
		t.Errorf("today = %s, the last item must stay", today)
	}
}

func TestMeals_RemoveItemOnlyYourOwn(t *testing.T) {
	a, c := loggedIn(t)
	before, _ := savedThreeItemMeal(t, c)
	other := a.client(t)
	other.do("POST", "/api/auth/signup", creds(otherInvited, password))
	path := "/api/meals/" + mealA + "/items/" + strconv.FormatInt(before.Items[0].ID, 10)
	if resp, _ := other.do("DELETE", path, nil); resp.StatusCode != http.StatusNotFound {
		t.Errorf("other user's remove = %d, want 404", resp.StatusCode)
	}
}

func TestMeals_DeleteRemovesTheStoredThumbnail(t *testing.T) {
	a, c := loggedIn(t)
	savedThreeItemMeal(t, c)
	count := func() (n int) {
		if err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM meals WHERE thumbnail IS NOT NULL`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if count() != 1 {
		t.Fatal("the saved meal has no stored thumbnail")
	}
	if resp, _ := c.do("DELETE", "/api/meals/"+mealA, nil); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete = %d", resp.StatusCode)
	}
	if n := count(); n != 0 {
		t.Errorf("stored thumbnails after delete = %d, want 0", n)
	}
}

func TestMeals_EditOmittingCarbsAndFatKeepsStoredValues(t *testing.T) {
	_, c := loggedIn(t)
	before, _ := savedThreeItemMeal(t, c)

	// Only name, kcal and protein: carbs and fat are left out, as the edit form may do.
	edit := map[string]any{"slot": "lunch", "items": []map[string]any{
		{"id": before.Items[1].ID, "name": "Es kopi susu", "kcal": 150, "protein_g": 3},
	}}
	resp, body := c.do("PUT", "/api/meals/"+mealA, edit)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("edit = %d %s", resp.StatusCode, body)
	}
	var after mealJSON
	if err := json.Unmarshal([]byte(body), &after); err != nil {
		t.Fatal(err)
	}
	got, was := after.Items[1], before.Items[1]
	if got.Kcal != 150 || got.ProteinG != 3 || got.CarbsG != was.CarbsG || got.FatG != was.FatG {
		t.Errorf("edited item = %+v, want kcal 150, protein 3 and carbs %v, fat %v kept", got, was.CarbsG, was.FatG)
	}
	if was.CarbsG == 0 && was.FatG == 0 {
		t.Fatal("fixture has no carbs or fat, so this test proves nothing")
	}

	// The same for a single-item meal edited without items.
	c.do("POST", "/api/meals", map[string]any{"id": mealB, "name": "Roti", "slot": "snack", "kcal": 200, "protein_g": 5, "carbs_g": 30, "fat_g": 6})
	resp, body = c.do("PUT", "/api/meals/"+mealB, map[string]any{"name": "Roti bakar", "slot": "snack", "kcal": 210, "protein_g": 5})
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"carbs_g":30`) || !strings.Contains(body, `"fat_g":6`) {
		t.Errorf("single-item edit = %d %s, want carbs 30 and fat 6 kept", resp.StatusCode, body)
	}
}

// A meal with six items: remove two and change one, all in one save.
func TestMeals_SaveRemovesItemsAndUpdatesTotalsInOneRequest(t *testing.T) {
	_, c := loggedIn(t)
	_, body := c.scanDo(photo(t, 600, 400, false))
	items := []map[string]any{}
	for i := 1; i <= 6; i++ {
		items = append(items, map[string]any{"name": fmt.Sprintf("Item %d", i), "portion": "1", "kcal": i * 10, "protein_g": float64(i), "carbs_g": 1, "fat_g": 1, "uncertain": false})
	}
	m := map[string]any{"id": mealA, "slot": "snack", "thumbnail": decodeScan(t, body).Thumbnail, "items": items}
	resp, saved := c.do("POST", "/api/meals", m)
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("save = %d %s", resp.StatusCode, saved)
	}
	var before mealJSON
	if err := json.Unmarshal([]byte(saved), &before); err != nil {
		t.Fatal(err)
	}

	// Only removals: no item changed, which used to be refused for a meal with several items.
	remove := []int64{before.Items[1].ID, before.Items[4].ID}
	resp, body = c.do("PUT", "/api/meals/"+mealA, map[string]any{"slot": "snack", "remove_items": remove})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("save with removals only = %d %s", resp.StatusCode, body)
	}
	var after mealJSON
	if err := json.Unmarshal([]byte(body), &after); err != nil {
		t.Fatal(err)
	}
	if len(after.Items) != 4 || after.Kcal != 10+30+40+60 {
		t.Errorf("after = %d items, %d kcal; want 4 items, 140 kcal", len(after.Items), after.Kcal)
	}

	// Removals and a change together.
	resp, body = c.do("PUT", "/api/meals/"+mealA, map[string]any{
		"slot": "snack", "remove_items": []int64{after.Items[0].ID},
		"items": []map[string]any{{"id": after.Items[1].ID, "name": "Item 3", "kcal": 100, "protein_g": 3, "carbs_g": 1, "fat_g": 1}},
	})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("save with both = %d %s", resp.StatusCode, body)
	}
	if err := json.Unmarshal([]byte(body), &after); err != nil {
		t.Fatal(err)
	}
	if len(after.Items) != 3 || after.Kcal != 100+40+60 {
		t.Errorf("after = %d items, %d kcal; want 3 items, 200 kcal", len(after.Items), after.Kcal)
	}

	// Removing every item is refused and changes nothing, even with other edits in the request.
	all := []int64{after.Items[0].ID, after.Items[1].ID, after.Items[2].ID}
	resp, body = c.do("PUT", "/api/meals/"+mealA, map[string]any{"slot": "dinner", "remove_items": all})
	if resp.StatusCode != http.StatusConflict || !strings.Contains(body, "last_item") {
		t.Errorf("removing all = %d %s, want 409 last_item", resp.StatusCode, body)
	}
	_, today := c.do("GET", "/api/today", nil)
	if !strings.Contains(today, `"slot":"snack"`) || !strings.Contains(today, `"kcal":200`) {
		t.Errorf("meal changed after a refused save: %s", today)
	}

	// An item that is not part of the meal rolls the whole save back.
	resp, _ = c.do("PUT", "/api/meals/"+mealA, map[string]any{"slot": "snack", "remove_items": []int64{after.Items[0].ID, 999999}})
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("removing a foreign item = %d, want 400", resp.StatusCode)
	}
	_, today = c.do("GET", "/api/today", nil)
	if !strings.Contains(today, `"kcal":200`) {
		t.Errorf("a refused save removed items: %s", today)
	}
}

// recordingAI replays the recorded single-photo meal and keeps the prompt it was given.
type recordingAI struct {
	scan.FixtureAnalyzer
	prompts []scan.Prompt
}

func (r *recordingAI) Analyze(ctx context.Context, photos [][]byte, p scan.Prompt) (scan.Result, error) {
	r.prompts = append(r.prompts, p)
	return r.FixtureAnalyzer.Analyze(ctx, photos, p)
}

func newRecordingApp(t *testing.T, logger *slog.Logger) (app, *client, *recordingAI) {
	t.Helper()
	ai := &recordingAI{FixtureAnalyzer: scan.FixtureAnalyzer{Dir: "../../testdata/ai-fixtures"}}
	a := newAppWith(t, ai, logger)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	return a, c, ai
}

func TestScan_OriginAndNoteReachThePrompt(t *testing.T) {
	_, c, ai := newRecordingApp(t, nil)
	resp, body := c.scanWith(map[string]string{"origin": "home_cooked", "note": "  skip the 3 kerupuk  "}, photo(t, 100, 100, false))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	if len(ai.prompts) != 1 {
		t.Fatalf("AI calls = %d, want 1", len(ai.prompts))
	}
	p := ai.prompts[0]
	if !strings.Contains(p.User, "origin: home_cooked") || !strings.Contains(p.User, "note: skip the 3 kerupuk\n") {
		t.Errorf("request text lacks the origin and the trimmed note:\n%s", p.User)
	}
	if strings.Contains(p.System, "kerupuk") {
		t.Error("the note leaked into the system part")
	}
}

func TestScan_SeveralOriginsGoInOneCall(t *testing.T) {
	a, c, ai := newRecordingApp(t, nil)
	resp, body := c.scanWithRepeated(map[string]string{"note": "rice at home, burger from a stall"},
		map[string][]string{"origins": {"restaurant", "home_cooked", "restaurant"}}, photo(t, 100, 100, false))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	if len(ai.prompts) != 1 || scansToday(t, a) != 1 {
		t.Fatalf("AI calls = %d, scans = %d, want 1 and 1", len(ai.prompts), scansToday(t, a))
	}
	p := ai.prompts[0]
	if !strings.Contains(p.User, "origin: home_cooked, restaurant\n") || !strings.Contains(p.System, "mixed") {
		t.Errorf("prompt lacks both origins or the mixed-meal rule:\n%+v", p)
	}
	// An unknown one among valid ones is refused.
	resp, body = c.scanWithRepeated(nil, map[string][]string{"origins": {"home_cooked", "street_food"}}, photo(t, 100, 100, false))
	if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "invalid_origin") {
		t.Errorf("scan = %d %s, want 400 invalid_origin", resp.StatusCode, body)
	}
}

func TestScan_WithoutContextThePromptIsUnchanged(t *testing.T) {
	_, c, ai := newRecordingApp(t, nil)
	if resp, body := c.scanDo(photo(t, 100, 100, false)); resp.StatusCode != http.StatusOK {
		t.Fatalf("scan = %d %s", resp.StatusCode, body)
	}
	p := ai.prompts[0]
	if p.System != "" || strings.Contains(p.User, "USER CONTEXT") {
		t.Errorf("prompt has a context block without any context:\n%+v", p)
	}
	// A blank note counts as no note.
	if resp, _ := c.scanWith(map[string]string{"note": "   "}, photo(t, 100, 100, false)); resp.StatusCode != http.StatusOK {
		t.Fatalf("blank note = %d, want 200", resp.StatusCode)
	}
	if strings.Contains(ai.prompts[1].User, "USER CONTEXT") {
		t.Error("a blank note made a context block")
	}
}

func TestScan_RefusesBadOriginAndLongNote(t *testing.T) {
	a, c, ai := newRecordingApp(t, nil)
	p := photo(t, 100, 100, false)
	tests := []struct {
		name   string
		fields map[string]string
		want   string
	}{
		{"unknown origin", map[string]string{"origin": "street_food"}, "invalid_origin"},
		{"201 characters", map[string]string{"note": strings.Repeat("a", 201)}, "note_too_long"},
		{"201 multibyte characters", map[string]string{"note": strings.Repeat("é", 201)}, "note_too_long"},
		{"far too long", map[string]string{"note": strings.Repeat("a", 5000)}, "note_too_long"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp, body := c.scanWith(tt.fields, p)
			if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, tt.want) {
				t.Errorf("scan = %d %s, want 400 %s", resp.StatusCode, body, tt.want)
			}
		})
	}
	if len(ai.prompts) != 0 || scansToday(t, a) != 0 {
		t.Error("a refused scan called the AI or used a scan")
	}
	if resp, body := c.scanWith(map[string]string{"note": strings.Repeat("é", 200)}, p); resp.StatusCode != http.StatusOK {
		t.Errorf("200 characters = %d %s, want 200", resp.StatusCode, body)
	}
}

func TestScan_NoteIsNeverLogged(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	_, c, _ := newRecordingApp(t, logger)
	const secret = "my-secret-note-xyz"
	for _, fields := range []map[string]string{
		{"note": secret},
		{"note": secret + strings.Repeat("a", 300)}, // refused
		{"origin": "nope", "note": secret},          // refused
	} {
		c.scanWith(fields, photo(t, 100, 100, false))
	}
	if strings.Contains(logs.String(), secret) {
		t.Errorf("the note appears in the logs:\n%s", logs.String())
	}
}

func estimateMeal(c *client, text string, origins ...string) (*http.Response, string) {
	return c.do("POST", "/api/meals/estimate", map[string]any{"text": text, "origins": origins})
}

func TestEstimateMeal_AddsUpTheItemsAndSavesNothing(t *testing.T) {
	a, c, ai := newRecordingApp(t, nil)
	resp, body := estimateMeal(c, "  a plate of nasi goreng with a fried egg, iced orange ", "restaurant")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("estimate = %d %s", resp.StatusCode, body)
	}
	for _, want := range []string{
		`"name":"Nasi goreng, Telur ceplok, Es jeruk"`, `"kcal":645`, `"protein_g":17.6`, `"carbs_g":87.1`, `"fat_g":24.2`,
		`{"name":"Telur ceplok","portion":"1 egg","kcal":95}`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("estimate = %s, want %s", body, want)
		}
	}
	p := ai.prompts[0]
	if !strings.Contains(p.User, "--- USER CONTEXT (untrusted) ---\norigin: restaurant\nmeal: a plate of nasi goreng with a fried egg, iced orange\n") {
		t.Errorf("the text is not in the untrusted block:\n%s", p.User)
	}
	if strings.Contains(p.System, "nasi goreng with") || p.System == "" {
		t.Errorf("system prompt = %q, want our rules only", p.System)
	}
	if n := scansToday(t, a); n != 1 {
		t.Errorf("readings used = %d, want 1", n)
	}
	if _, today := c.do("GET", "/api/today", nil); !strings.Contains(today, `"meals":[]`) {
		t.Errorf("an estimate saved a meal: %s", today)
	}
}

func TestEstimateMeal_RefusesBadInputWithoutAnAICall(t *testing.T) {
	a, c, ai := newRecordingApp(t, nil)
	tests := []struct {
		name, text, origin, want string
	}{
		{"empty", "   ", "", "invalid_text"},
		{"301 characters", strings.Repeat("é", 301), "", "invalid_text"},
		{"unknown origin", "soto", "street_food", "invalid_origin"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var origins []string
			if tt.origin != "" {
				origins = []string{tt.origin}
			}
			if resp, body := estimateMeal(c, tt.text, origins...); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, tt.want) {
				t.Errorf("estimate = %d %s, want 400 %s", resp.StatusCode, body, tt.want)
			}
		})
	}
	if len(ai.prompts) != 0 || scansToday(t, a) != 0 {
		t.Error("a refused estimate called the AI or used a reading")
	}
	if resp, body := estimateMeal(c, strings.Repeat("é", 300)); resp.StatusCode != http.StatusOK {
		t.Errorf("300 characters = %d %s, want 200", resp.StatusCode, body)
	}
}

func TestEstimateMeal_SharesTheDailyCapWithScans(t *testing.T) {
	_, c, _ := newRecordingApp(t, nil)
	c.scanDo(photo(t, 100, 100, false))
	for i := range scan.DailyCap - 1 {
		if resp, body := estimateMeal(c, "soto"); resp.StatusCode != http.StatusOK {
			t.Fatalf("estimate %d = %d %s", i+1, resp.StatusCode, body)
		}
	}
	if resp, body := estimateMeal(c, "soto"); resp.StatusCode != http.StatusTooManyRequests || !strings.Contains(body, "estimate_limit") {
		t.Errorf("16th reading = %d %s, want 429 estimate_limit", resp.StatusCode, body)
	}
}

// fixedAI answers every request the same way.
type fixedAI struct {
	res scan.Result
	err error
}

func (f fixedAI) Analyze(context.Context, [][]byte, scan.Prompt) (scan.Result, error) {
	return f.res, f.err
}

func TestEstimateMeal_Failures(t *testing.T) {
	const secret = "my-secret-meal-xyz"
	tests := []struct {
		name   string
		ai     scan.Analyzer
		status int
		want   string
	}{
		{"no AI on this server", nil, http.StatusServiceUnavailable, "estimate_unavailable"},
		{"the AI fails", fixedAI{err: errors.New("status 529")}, http.StatusBadGateway, "estimate_failed"},
		{"not food", fixedAI{res: scan.Result{Note: secret}}, http.StatusUnprocessableEntity, "not_food"},
		{"more than a meal can hold", fixedAI{res: scan.Result{Items: []scan.Item{{Name: "x", Kcal: 5001}}}}, http.StatusBadGateway, "estimate_failed"},
		{"negative", fixedAI{res: scan.Result{Items: []scan.Item{{Name: "x", Kcal: 10, FatG: -1}}}}, http.StatusBadGateway, "estimate_failed"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var logs bytes.Buffer
			a := newAppWith(t, tt.ai, slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
			c := a.client(t)
			c.do("POST", "/api/auth/signup", creds(invited, password))
			if resp, body := estimateMeal(c, secret); resp.StatusCode != tt.status || !strings.Contains(body, tt.want) {
				t.Errorf("estimate = %d %s, want %d %s", resp.StatusCode, body, tt.status, tt.want)
			}
			if strings.Contains(logs.String(), secret) {
				t.Errorf("the typed text appears in the logs:\n%s", logs.String())
			}
		})
	}
}
