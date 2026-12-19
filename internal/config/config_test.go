package config

import "testing"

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
