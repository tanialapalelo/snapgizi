// Package config reads the server's settings from the environment.
// Secrets only ever arrive this way: never from a file in the repo.
package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
)

// Config holds every setting the server needs to start.
type Config struct {
	// Addr is the address the HTTP server listens on, e.g. ":8080".
	Addr string
	// DatabaseURL is a Postgres connection string.
	DatabaseURL string
	// AllowedEmails are the only emails that may sign up (invite-only).
	AllowedEmails []string
	// TrustProxy means the server sits behind nginx, so the client address
	// comes from the X-Forwarded-For header instead of the socket.
	TrustProxy bool
	// AnthropicKey and AIModel call the Claude API for scans. With neither this
	// nor AIFixturesDir set, scanning is off and the app offers manual entry.
	AnthropicKey string
	AIModel      string
	// AIFixturesDir, set when AI_MODE=fixtures, replays recorded responses
	// instead of calling the API (QA stack).
	AIFixturesDir string
}

// FromEnv builds a Config from environment variables.
//
//	PORT          port to listen on (default 8080)
//	DATABASE_URL  Postgres connection string (required)
//	ALLOWED_EMAILS  comma-separated emails that may sign up (default: nobody)
//	TRUST_PROXY   "true" when behind nginx (default false)
//	ANTHROPIC_API_KEY  key for the Claude API (default: scanning off)
//	AI_MODEL      Claude model for scans (default claude-sonnet-5-5)
//	AI_MODE       "fixtures" replays recorded responses from AI_FIXTURES_DIR
func FromEnv() (Config, error) {
	port := getenv("PORT", "8080")
	if _, err := strconv.Atoi(port); err != nil {
		return Config{}, errors.New("PORT must be a number")
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}

	var allowed []string
	for _, e := range strings.Split(os.Getenv("ALLOWED_EMAILS"), ",") {
		if e = strings.ToLower(strings.TrimSpace(e)); e != "" {
			allowed = append(allowed, e)
		}
	}

	var fixturesDir string
	if mode := os.Getenv("AI_MODE"); mode == "fixtures" {
		fixturesDir = os.Getenv("AI_FIXTURES_DIR")
		if fixturesDir == "" {
			return Config{}, errors.New("AI_FIXTURES_DIR is required when AI_MODE=fixtures")
		}
	} else if mode != "" {
		return Config{}, errors.New(`AI_MODE must be "fixtures" or unset`)
	}

	return Config{
		AnthropicKey:  os.Getenv("ANTHROPIC_API_KEY"),
		AIModel:       getenv("AI_MODEL", "claude-sonnet-5-5"),
		AIFixturesDir: fixturesDir,
		Addr:          ":" + port,
		DatabaseURL:   dbURL,
		AllowedEmails: allowed,
		TrustProxy:    os.Getenv("TRUST_PROXY") == "true",
	}, nil
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
