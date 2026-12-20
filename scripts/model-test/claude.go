package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

const anthropicVersion = "2023-06-01"

// client calls the Claude Messages API. The key is only ever sent as a header.
type client struct {
	baseURL string
	key     string
	http    *http.Client
}

// usage is the token count the API reports for one call.
type usage struct {
	InputTokens  int `json:"input_tokens"`
	OutputTokens int `json:"output_tokens"`
}

// response is one scan call: the parsed result, token usage and the raw body.
type response struct {
	Result scanResult
	Usage  usage
	Raw    []byte
}

func (c *client) scan(ctx context.Context, model string, photos [][]byte) (response, error) {
	content := make([]any, 0, len(photos)+1)
	for _, p := range photos {
		content = append(content, map[string]any{"type": "image", "source": map[string]any{
			"type": "base64", "media_type": "image/jpeg",
			"data": base64.StdEncoding.EncodeToString(p),
		}})
	}
	content = append(content, map[string]any{"type": "text", "text": scanPrompt + scanToolInstruction})
	reqBody, err := json.Marshal(map[string]any{
		"model":      model,
		"max_tokens": 2048,
		"tools": []any{map[string]any{
			"name":         scanToolName,
			"description":  "Report the estimated items and questions for the meal photos.",
			"input_schema": scanSchema,
		}},
		// Not forced: Sonnet rejects tool_choice type "tool" and "any". The prompt asks for the tool.
		"tool_choice": map[string]any{"type": "auto"},
		"messages": []any{map[string]any{
			"role":    "user",
			"content": content,
		}},
	})
	if err != nil {
		return response{}, fmt.Errorf("encode request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/messages", bytes.NewReader(reqBody))
	if err != nil {
		return response{}, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("x-api-key", c.key)
	req.Header.Set("anthropic-version", anthropicVersion)
	req.Header.Set("content-type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return response{}, fmt.Errorf("call claude: %w", scrub(err, c.key))
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return response{}, fmt.Errorf("read response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return response{Raw: raw}, fmt.Errorf("claude returned status %d: %s", resp.StatusCode, truncate(string(raw), 300))
	}
	out, err := parseResponse(raw)
	if err != nil {
		return response{Raw: raw}, err
	}
	return out, nil
}

// parseResponse pulls the meal and token usage out of a Messages API body. The
// meal is the input of the report_meal tool call; if the model answered in text
// instead, a JSON object in that text is used. Either way it is validated
// against scanSchema, and a reply that does not match is an error (a failed run).
func parseResponse(raw []byte) (response, error) {
	var body struct {
		Content []struct {
			Type  string          `json:"type"`
			Name  string          `json:"name"`
			Text  string          `json:"text"`
			Input json.RawMessage `json:"input"`
		} `json:"content"`
		Usage usage `json:"usage"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		return response{}, fmt.Errorf("parse response: %w", err)
	}
	var payload []byte
	for _, block := range body.Content {
		if block.Type == "tool_use" && block.Name == scanToolName {
			payload = block.Input
			break
		}
	}
	if payload == nil {
		for _, block := range body.Content {
			if block.Type == "text" {
				if obj, ok := extractJSONObject(block.Text); ok {
					payload = obj
					break
				}
			}
		}
	}
	if payload == nil {
		return response{}, errors.New("response has no meal tool call or JSON answer")
	}
	var generic any
	if err := json.Unmarshal(payload, &generic); err != nil {
		return response{}, fmt.Errorf("parse meal: %w", err)
	}
	if err := validateSchema(generic, scanSchema, "meal"); err != nil {
		return response{}, fmt.Errorf("meal does not match the schema: %w", err)
	}
	var result scanResult
	if err := json.Unmarshal(payload, &result); err != nil {
		return response{}, fmt.Errorf("parse meal: %w", err)
	}
	return response{Result: result, Usage: body.Usage, Raw: raw}, nil
}

// extractJSONObject returns the outermost {...} in text (models sometimes wrap
// JSON in prose or a code fence).
func extractJSONObject(text string) ([]byte, bool) {
	start, end := strings.Index(text, "{"), strings.LastIndex(text, "}")
	if start < 0 || end < start {
		return nil, false
	}
	return []byte(text[start : end+1]), true
}

// scrub makes sure an error never carries the key (net/http errors can echo URLs and headers).
func scrub(err error, key string) error {
	if key == "" {
		return err
	}
	return errors.New(string(bytes.ReplaceAll([]byte(err.Error()), []byte(key), []byte("[key]"))))
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "..."
}
