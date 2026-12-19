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
}

// FromEnv builds a Config from environment variables.
//
//	PORT          port to listen on (default 8080)
//	DATABASE_URL  Postgres connection string (required)
//	ALLOWED_EMAILS  comma-separated emails that may sign up (default: nobody)
//	TRUST_PROXY   "true" when behind nginx (default false)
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

	return Config{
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
