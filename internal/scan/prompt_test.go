package scan

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestPromptAsksForEnglishQuestionsAndKeepsFoodNames(t *testing.T) {
	for _, want := range []string{
		"in English",
		"question text and option labels",
		"names of the items stay in the language of the food",
	} {
		if !strings.Contains(scanPrompt, want) {
			t.Errorf("prompt lacks %q", want)
		}
	}
}

func question(text string) map[string]any {
	opt := func(label string) map[string]any {
		return map[string]any{"label": label, "adjustments": []any{}}
	}
	return map[string]any{"text": text, "options": []any{opt("A"), opt("B")}}
}

func reply(t *testing.T, questions ...map[string]any) []byte {
	t.Helper()
	input := map[string]any{
		"items": []any{map[string]any{
			"name": "nasi putih", "portion": "1 bowl", "kcal": 200,
			"protein_g": 4, "carbs_g": 44, "fat_g": 0.5, "uncertain": false,
		}},
		"questions": questions,
	}
	body, err := json.Marshal(map[string]any{"content": []any{
		map[string]any{"type": "tool_use", "name": scanToolName, "input": input},
	}})
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func TestParseResponseKeepsTheFirstTwoOfThreeQuestions(t *testing.T) {
	res, err := ParseResponse(reply(t, question("one?"), question("two?"), question("three?")))
	if err != nil {
		t.Fatalf("a reply with 3 questions was refused: %v", err)
	}
	if len(res.Questions) != 2 || res.Questions[0].Text != "one?" || res.Questions[1].Text != "two?" {
		t.Errorf("questions = %+v, want the first two", res.Questions)
	}
	if len(res.Items) != 1 {
		t.Errorf("items = %d, want 1", len(res.Items))
	}
}

func TestParseResponseStillRefusesABadQuestion(t *testing.T) {
	bad := map[string]any{"text": "one?", "options": []any{}}
	if _, err := ParseResponse(reply(t, bad)); err == nil {
		t.Error("a question without options was accepted")
	}
}
