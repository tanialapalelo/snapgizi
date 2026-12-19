package database

import (
	"strings"
	"testing"
	"testing/fstest"
)

func TestLoadMigrations_OrdersByNumber(t *testing.T) {
	fsys := fstest.MapFS{
		"migrations/0010_later.sql": {Data: []byte("SELECT 10;")},
		"migrations/0002_users.sql": {Data: []byte("SELECT 2;")},
		"migrations/README.md":      {Data: []byte("ignored")},
	}
	got, err := loadMigrations(fsys)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].version != 2 || got[1].version != 10 || got[0].name != "users" {
		t.Fatalf("got %+v, want versions [2 10] with name users first", got)
	}
}

func TestLoadMigrations_RejectsBadFiles(t *testing.T) {
	tests := []struct {
		name    string
		fsys    fstest.MapFS
		wantErr string
	}{
		{"no number", fstest.MapFS{"migrations/users.sql": {}}, "must be named"},
		{"zero", fstest.MapFS{"migrations/0000_x.sql": {}}, "must be named"},
		{"duplicate version", fstest.MapFS{
			"migrations/0002_a.sql": {},
			"migrations/0002_b.sql": {},
		}, "share version 2"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := loadMigrations(tt.fsys)
			if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
				t.Fatalf("err = %v, want it to contain %q", err, tt.wantErr)
			}
		})
	}
}

func TestEmbeddedMigrationsAreValid(t *testing.T) {
	if _, err := loadMigrations(migrationFiles); err != nil {
		t.Fatal(err)
	}
}
