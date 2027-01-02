package scan

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/tanialapalelo/snapgizi/internal/aiusage"
)

const anthropicVersion = "2023-06-01"

// Analyzer reads the photos of one meal. The Claude API implements it for
// real; FixtureAnalyzer replays recorded responses in tests and the QA stack.
type Analyzer interface {
	Analyze(ctx context.Context, photos [][]byte, prompt Prompt) (Result, error)
}

// Claude calls the Messages API. The key is only ever sent as a header.
type Claude struct {
	key     string
	model   string
	baseURL string
	http    *http.Client
	logger  *slog.Logger
}

// NewClaude returns a client for the given key and model. Each call's token
// counts go to logger.
func NewClaude(key, model string, client *http.Client, logger *slog.Logger) *Claude {
	if client == nil {
		client = http.DefaultClient
	}
	return &Claude{key: key, model: model, baseURL: "https://api.anthropic.com", http: client, logger: logger}
}

// Analyze sends all photos in one call and returns the parsed meal.
func (c *Claude) Analyze(ctx context.Context, photos [][]byte, prompt Prompt) (Result, error) {
	content := make([]any, 0, len(photos)+1)
	for _, p := range photos {
		content = append(content, map[string]any{"type": "image", "source": map[string]any{
			"type": "base64", "media_type": "image/jpeg",
			"data": base64.StdEncoding.EncodeToString(p),
		}})
	}
	content = append(content, map[string]any{"type": "text", "text": prompt.User})
	request := map[string]any{
		"model":      c.model,
		"max_tokens": 2048,
		"tools": []any{map[string]any{
			"name":         scanToolName,
			"description":  "Report the estimated items and questions for the meal photos.",
			"input_schema": scanSchema,
		}},
		// Not forced: Sonnet rejects tool_choice type "tool" and "any". The prompt asks for the tool.
		"tool_choice": map[string]any{"type": "auto"},
		"messages":    []any{map[string]any{"role": "user", "content": content}},
	}
	if prompt.System != "" {
		request["system"] = prompt.System
	}
	reqBody, err := json.Marshal(request)
	if err != nil {
		return Result{}, fmt.Errorf("encode request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/messages", bytes.NewReader(reqBody))
	if err != nil {
		return Result{}, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("x-api-key", c.key)
	req.Header.Set("anthropic-version", anthropicVersion)
	req.Header.Set("content-type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return Result{}, fmt.Errorf("call claude: %w", c.scrub(err))
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Result{}, fmt.Errorf("read response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		// The body is not logged: it can echo request details.
		return Result{}, fmt.Errorf("claude returned status %d", resp.StatusCode)
	}
	feature := "scan"
	if len(photos) == 0 {
		feature = "describe"
	}
	aiusage.Log(c.logger, feature, c.model, raw)
	return ParseResponse(raw)
}

// scrub makes sure an error never carries the key (net/http errors can echo URLs).
func (c *Claude) scrub(err error) error {
	if c.key == "" {
		return err
	}
	return errors.New(strings.ReplaceAll(err.Error(), c.key, "[key]"))
}

// ParseResponse pulls the meal out of a Messages API body: the input of the
// report_meal tool call, validated against the schema. A reply that does not
// match is an error.
func ParseResponse(raw []byte) (Result, error) {
	var body struct {
		Content []struct {
			Type  string          `json:"type"`
			Name  string          `json:"name"`
			Input json.RawMessage `json:"input"`
		} `json:"content"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		return Result{}, fmt.Errorf("parse response: %w", err)
	}
	var payload []byte
	for _, block := range body.Content {
		if block.Type == "tool_use" && block.Name == scanToolName {
			payload = block.Input
			break
		}
	}
	if payload == nil {
		return Result{}, errors.New("response has no meal tool call")
	}
	var generic any
	if err := json.Unmarshal(payload, &generic); err != nil {
		return Result{}, fmt.Errorf("parse meal: %w", err)
	}
	capQuestions(generic)
	if err := validateSchema(generic, scanSchema, "meal"); err != nil {
		return Result{}, fmt.Errorf("meal does not match the schema: %w", err)
	}
	var result Result
	if err := json.Unmarshal(payload, &result); err != nil {
		return Result{}, fmt.Errorf("parse meal: %w", err)
	}
	if len(result.Questions) > 2 {
		result.Questions = result.Questions[:2]
	}
	return result, nil
}

// capQuestions keeps the first 2 questions of a reply that has more: the model
// sometimes over-asks, and the user is better served by 2 than by a failure.
func capQuestions(decoded any) {
	obj, ok := decoded.(map[string]any)
	if !ok {
		return
	}
	if qs, ok := obj["questions"].([]any); ok && len(qs) > 2 {
		obj["questions"] = qs[:2]
	}
}
