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
	content = append(content, map[string]any{"type": "text", "text": scanPrompt})
	reqBody, err := json.Marshal(map[string]any{
		"model":      model,
		"max_tokens": 2048,
		"tools": []any{map[string]any{
			"name":         scanToolName,
			"description":  "Report the estimated items and questions for the meal photos.",
			"input_schema": scanSchema,
		}},
		"tool_choice": map[string]any{"type": "tool", "name": scanToolName},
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

// parseResponse pulls the tool input and token usage out of a Messages API body.
func parseResponse(raw []byte) (response, error) {
	var body struct {
		Content []struct {
			Type  string          `json:"type"`
			Name  string          `json:"name"`
			Input json.RawMessage `json:"input"`
		} `json:"content"`
		Usage usage `json:"usage"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		return response{}, fmt.Errorf("parse response: %w", err)
	}
	for _, block := range body.Content {
		if block.Type != "tool_use" || block.Name != scanToolName {
			continue
		}
		var result scanResult
		if err := json.Unmarshal(block.Input, &result); err != nil {
			return response{}, fmt.Errorf("parse meal: %w", err)
		}
		return response{Result: result, Usage: body.Usage, Raw: raw}, nil
	}
	return response{}, errors.New("response has no meal tool call")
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
