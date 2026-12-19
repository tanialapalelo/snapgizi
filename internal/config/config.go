// Package config reads the server's settings from the environment.
// Secrets only ever arrive this way: never from a file in the repo.
package config

import (
	"errors"
	"os"
	"strconv"
)

// Config holds every setting the server needs to start.
type Config struct {
	// Addr is the address the HTTP server listens on, e.g. ":8080".
	Addr string
	// DatabaseURL is a Postgres connection string.
	DatabaseURL string
}

// FromEnv builds a Config from environment variables.
//
//	PORT          port to listen on (default 8080)
//	DATABASE_URL  Postgres connection string (required)
func FromEnv() (Config, error) {
	port := getenv("PORT", "8080")
	if _, err := strconv.Atoi(port); err != nil {
		return Config{}, errors.New("PORT must be a number")
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}

	return Config{
		Addr:        ":" + port,
		DatabaseURL: dbURL,
	}, nil
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
