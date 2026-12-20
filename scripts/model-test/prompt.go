package main

// The draft prompt and response schema from spec §5. Ticket 04 (the real scan
// endpoint) reuses these, so they stay free of anything specific to the test run.

const scanPrompt = `You are a nutrition estimator for a calorie and protein tracker used mostly in Indonesia.
Look at the meal photos (one to three photos of the same meal, for example the front of a pack, its nutrition label, or the plate) and estimate what was eaten.

Rules:
- List every distinct food or drink as an item. Use the name a local would use (Indonesian names are fine, e.g. "nasi putih", "ayam goreng").
- For each item give a short portion description, kcal (whole number) and protein, carbs and fat in grams.
- Set "uncertain" to true when you are guessing: hidden ingredients, unclear portion, unclear food.
- Ask at most 2 questions, and only about things that change the total a lot: cooking oil, santan (coconut milk), portion size, number of pieces, sauce or sambal. Ask nothing if the photo is clear enough.
- Every question has 2 to 4 options. Each option carries its own adjustments (changes to items), so the app can update the numbers without asking you again. The first option is your best guess and has no adjustments.
- If the photos are not food or are unreadable, return no items and explain in "note".
- If a nutrition facts label is readable in any photo, use its printed numbers (per serving or per 100 g) instead of estimating, and set "uncertain" to false for those items. Then ask about the amount eaten (for example 1 serving, half a pack, the whole pack), with options whose adjustments scale the numbers.`

// scanToolName is the forced tool call: tool input is how Claude returns structured JSON.
const scanToolName = "report_meal"

// scanSchema is the JSON schema of a scan response.
var scanSchema = map[string]any{
	"type":     "object",
	"required": []string{"items", "questions"},
	"properties": map[string]any{
		"items": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type":     "object",
				"required": []string{"name", "portion", "kcal", "protein_g", "carbs_g", "fat_g", "uncertain"},
				"properties": map[string]any{
					"name":      map[string]any{"type": "string"},
					"portion":   map[string]any{"type": "string"},
					"kcal":      map[string]any{"type": "integer"},
					"protein_g": map[string]any{"type": "number"},
					"carbs_g":   map[string]any{"type": "number"},
					"fat_g":     map[string]any{"type": "number"},
					"uncertain": map[string]any{"type": "boolean"},
				},
			},
		},
		"questions": map[string]any{
			"type":     "array",
			"maxItems": 2,
			"items": map[string]any{
				"type":     "object",
				"required": []string{"text", "options"},
				"properties": map[string]any{
					"text": map[string]any{"type": "string"},
					"options": map[string]any{
						"type":     "array",
						"minItems": 2,
						"maxItems": 4,
						"items": map[string]any{
							"type":     "object",
							"required": []string{"label", "adjustments"},
							"properties": map[string]any{
								"label": map[string]any{"type": "string"},
								"adjustments": map[string]any{
									"type": "array",
									"items": map[string]any{
										"type":     "object",
										"required": []string{"item_index", "kcal_delta", "protein_g_delta", "carbs_g_delta", "fat_g_delta"},
										"properties": map[string]any{
											"item_index":      map[string]any{"type": "integer", "description": "position in items, from 0"},
											"kcal_delta":      map[string]any{"type": "integer"},
											"protein_g_delta": map[string]any{"type": "number"},
											"carbs_g_delta":   map[string]any{"type": "number"},
											"fat_g_delta":     map[string]any{"type": "number"},
										},
									},
								},
							},
						},
					},
				},
			},
		},
		"note": map[string]any{"type": "string", "description": "only when the photo is not food or unreadable"},
	},
}

// scanResult is a parsed scan response.
type scanResult struct {
	Items     []scanItem     `json:"items"`
	Questions []scanQuestion `json:"questions"`
	Note      string         `json:"note"`
}

type scanItem struct {
	Name      string  `json:"name"`
	Portion   string  `json:"portion"`
	Kcal      int     `json:"kcal"`
	ProteinG  float64 `json:"protein_g"`
	CarbsG    float64 `json:"carbs_g"`
	FatG      float64 `json:"fat_g"`
	Uncertain bool    `json:"uncertain"`
}

type scanQuestion struct {
	Text    string       `json:"text"`
	Options []scanOption `json:"options"`
}

type scanOption struct {
	Label       string           `json:"label"`
	Adjustments []scanAdjustment `json:"adjustments"`
}

type scanAdjustment struct {
	ItemIndex     int     `json:"item_index"`
	KcalDelta     int     `json:"kcal_delta"`
	ProteinGDelta float64 `json:"protein_g_delta"`
	CarbsGDelta   float64 `json:"carbs_g_delta"`
	FatGDelta     float64 `json:"fat_g_delta"`
}

func (r scanResult) totalKcal() int {
	total := 0
	for _, it := range r.Items {
		total += it.Kcal
	}
	return total
}

func (r scanResult) totalProteinG() float64 {
	total := 0.0
	for _, it := range r.Items {
		total += it.ProteinG
	}
	return total
}
