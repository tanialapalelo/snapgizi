package config

import (
	"strings"
	"testing"
)

func TestFromEnv(t *testing.T) {
	tests := []struct {
		name     string
		port     string
		dbURL    string
		wantAddr string
		wantErr  bool
	}{
		{"defaults to port 8080", "", "postgres://x", ":8080", false},
		{"uses PORT", "9000", "postgres://x", ":9000", false},
		{"rejects a non-numeric PORT", "abc", "postgres://x", "", true},
		{"requires DATABASE_URL", "8080", "", "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("PORT", tt.port)
			t.Setenv("DATABASE_URL", tt.dbURL)

			cfg, err := FromEnv()
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if !tt.wantErr && cfg.Addr != tt.wantAddr {
				t.Errorf("Addr = %q, want %q", cfg.Addr, tt.wantAddr)
			}
		})
	}
}

func TestFromEnv_AllowedEmailsAndProxy(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("ALLOWED_EMAILS", " A@Example.com, ,b@example.com ")
	t.Setenv("TRUST_PROXY", "true")

	cfg, err := FromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(cfg.AllowedEmails, "|"); got != "a@example.com|b@example.com" {
		t.Errorf("AllowedEmails = %q", got)
	}
	if !cfg.TrustProxy {
		t.Error("TrustProxy = false, want true")
	}
}

func TestFromEnv_AIMode(t *testing.T) {
	tests := []struct {
		name, mode, dir string
		wantDir         string
		wantErr         bool
	}{
		{"off by default", "", "", "", false},
		{"fixtures with a directory", "fixtures", "/fixtures", "/fixtures", false},
		{"fixtures need a directory", "fixtures", "", "", true},
		{"unknown mode is refused", "live", "", "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("DATABASE_URL", "postgres://x")
			t.Setenv("AI_MODE", tt.mode)
			t.Setenv("AI_FIXTURES_DIR", tt.dir)

			cfg, err := FromEnv()
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if cfg.AIFixturesDir != tt.wantDir {
				t.Errorf("AIFixturesDir = %q, want %q", cfg.AIFixturesDir, tt.wantDir)
			}
		})
	}
}
