// Package aiusage logs what a Claude call used, so its cost can be followed.
package aiusage

import (
	"encoding/json"
	"log/slog"
)

// Log writes one line with the tokens of a Messages API reply. It logs numbers,
// the feature and the model only: never the question, the photos or the answer.
// A nil logger logs nothing.
func Log(logger *slog.Logger, feature, model string, reply []byte) {
	if logger == nil {
		return
	}
	var body struct {
		Usage struct {
			Input      int `json:"input_tokens"`
			CacheWrite int `json:"cache_creation_input_tokens"`
			CacheRead  int `json:"cache_read_input_tokens"`
			Output     int `json:"output_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(reply, &body); err != nil {
		return // the caller reports a reply it cannot read
	}
	u := body.Usage
	logger.Info("ai call", "feature", feature, "model", model,
		"input_tokens", u.Input+u.CacheWrite+u.CacheRead, "output_tokens", u.Output)
}
