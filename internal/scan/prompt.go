// Package scan turns 1 to 3 meal photos into items and questions with one Claude
// call, makes the meal thumbnail, and enforces the daily scan cap. Photos stay
// in memory and are dropped after the call.
package scan

import (
	"fmt"
	"math"
)

// The prompt and response schema from spec §5, copied from scripts/model-test
// (the model comparison keeps its own copy so that script stays standalone).

const scanPrompt = `You are a nutrition estimator for a calorie and protein tracker used mostly in Indonesia.
Look at the meal photos (one to three photos of the same meal, for example the front of a pack, its nutrition label, or the plate) and estimate what was eaten.

Rules:
- List every distinct food or drink as an item. Use the name a local would use (Indonesian names are fine, e.g. "nasi putih", "ayam goreng").
- For each item give a short portion description, kcal (whole number) and protein, carbs and fat in grams.
- Set "uncertain" to true when you are guessing: hidden ingredients, unclear portion, unclear food.
- Ask at most 2 questions, and only about things that change the total a lot: cooking oil, santan (coconut milk), portion size, number of pieces, sauce or sambal. Ask nothing if the photo is clear enough.
- Write the question text and option labels in English, even when the food is Indonesian. The names of the items stay in the language of the food.
- Every question has 2 to 4 options. Each option carries its own adjustments (changes to items), so the app can update the numbers without asking you again. The first option is your best guess and has no adjustments.
- If the photos are not food or are unreadable, return no items and explain in "note".
- If a nutrition facts label is readable in any photo, use its printed numbers (per serving or per 100 g) instead of estimating, and set "uncertain" to false for those items. Then ask about the amount eaten (for example 1 serving, half a pack, the whole pack), with options whose adjustments scale the numbers.`

// scanToolInstruction is appended to the prompt: the tool call is not forced
// (Sonnet rejects a forced tool_choice), so the prompt asks for it.
const scanToolInstruction = "\n\nReport your answer by calling the report_meal tool. Do not answer in plain text."

// scanToolName is the tool that carries the structured answer: its input is the JSON.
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

// Result is a parsed scan response.
type Result struct {
	Items     []Item     `json:"items"`
	Questions []Question `json:"questions"`
	Note      string     `json:"note"`
}

type Item struct {
	Name      string  `json:"name"`
	Portion   string  `json:"portion"`
	Kcal      int     `json:"kcal"`
	ProteinG  float64 `json:"protein_g"`
	CarbsG    float64 `json:"carbs_g"`
	FatG      float64 `json:"fat_g"`
	Uncertain bool    `json:"uncertain"`
}

type Question struct {
	Text    string   `json:"text"`
	Options []Option `json:"options"`
}

type Option struct {
	Label       string       `json:"label"`
	Adjustments []Adjustment `json:"adjustments"`
}

type Adjustment struct {
	ItemIndex     int     `json:"item_index"`
	KcalDelta     int     `json:"kcal_delta"`
	ProteinGDelta float64 `json:"protein_g_delta"`
	CarbsGDelta   float64 `json:"carbs_g_delta"`
	FatGDelta     float64 `json:"fat_g_delta"`
}

// validateSchema checks a decoded JSON value against the subset of JSON schema
// that scanSchema uses: type, required, properties, items, minItems, maxItems.
func validateSchema(v any, schema map[string]any, path string) error {
	switch schema["type"] {
	case "object":
		obj, ok := v.(map[string]any)
		if !ok {
			return fmt.Errorf("%s: want an object", path)
		}
		if req, ok := schema["required"].([]string); ok {
			for _, k := range req {
				if _, found := obj[k]; !found {
					return fmt.Errorf("%s: missing %q", path, k)
				}
			}
		}
		props, _ := schema["properties"].(map[string]any)
		for k, sub := range props {
			if val, found := obj[k]; found {
				if err := validateSchema(val, sub.(map[string]any), path+"."+k); err != nil {
					return err
				}
			}
		}
	case "array":
		arr, ok := v.([]any)
		if !ok {
			return fmt.Errorf("%s: want an array", path)
		}
		if n, ok := schema["minItems"].(int); ok && len(arr) < n {
			return fmt.Errorf("%s: at least %d items", path, n)
		}
		if n, ok := schema["maxItems"].(int); ok && len(arr) > n {
			return fmt.Errorf("%s: at most %d items", path, n)
		}
		for i, el := range arr {
			if err := validateSchema(el, schema["items"].(map[string]any), fmt.Sprintf("%s[%d]", path, i)); err != nil {
				return err
			}
		}
	case "string":
		if _, ok := v.(string); !ok {
			return fmt.Errorf("%s: want a string", path)
		}
	case "boolean":
		if _, ok := v.(bool); !ok {
			return fmt.Errorf("%s: want a boolean", path)
		}
	case "number":
		if _, ok := v.(float64); !ok {
			return fmt.Errorf("%s: want a number", path)
		}
	case "integer":
		f, ok := v.(float64)
		if !ok || f != math.Trunc(f) {
			return fmt.Errorf("%s: want an integer", path)
		}
	}
	return nil
}
