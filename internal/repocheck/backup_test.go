package repocheck

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// backup runs scripts/backup.sh with stand-ins for the Postgres tools.
func backup(t *testing.T, dir, dump, restore string, env ...string) (string, error) {
	t.Helper()
	bin := t.TempDir()
	for name, body := range map[string]string{"pg_dump": dump, "pg_restore": restore} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"+body+"\n"), 0o700); err != nil { //nolint:gosec // a script must be executable
			t.Fatal(err)
		}
	}
	cmd := exec.Command("bash", "../../scripts/backup.sh")
	cmd.Env = append(os.Environ(), append([]string{"PATH=" + bin + ":" + os.Getenv("PATH"), "BACKUP_DIR=" + dir, "DB_CONTAINER="}, env...)...)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

func files(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	return names
}

// oldFiles makes a dump past KEEP_DAYS, one that is not, and a stranger's file.
func oldFiles(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	for name, days := range map[string]int{"snapgizi-old.dump": 20, "snapgizi-recent.dump": 3, "holiday.jpg": 400} {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		at := time.Now().AddDate(0, 0, -days)
		if err := os.Chtimes(p, at, at); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

const goodRestore = `cat >/dev/null; echo "COPY public.meals (id) FROM stdin;"`

func TestBackup_SavesAPrivateDumpThenRemovesOldOnes(t *testing.T) {
	dir := oldFiles(t)
	if out, err := backup(t, dir, "echo data", goodRestore); err != nil {
		t.Fatalf("backup: %v\n%s", err, out)
	}
	got := files(t, dir)
	if len(got) != 3 || slices.Contains(got, "snapgizi-old.dump") || !slices.Contains(got, "snapgizi-recent.dump") || !slices.Contains(got, "holiday.jpg") {
		t.Errorf("files = %v, want the new and the recent dump and the other file", got)
	}
	for _, name := range got {
		if !strings.HasPrefix(name, "snapgizi-2") {
			continue
		}
		info, err := os.Stat(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != 0o600 {
			t.Errorf("%s has mode %v, want only the owner to read it", name, info.Mode().Perm())
		}
	}
}

func TestBackup_AFailureRemovesNothing(t *testing.T) {
	for name, tc := range map[string]struct{ dump, restore, keep string }{
		"the dump fails":        {"echo half; exit 1", goodRestore, "14"},
		"it cannot be read":     {"echo data", goodRestore + "; exit 1", "14"},
		"it has no meals":       {"echo data", "cat >/dev/null; echo nothing", "14"},
		"KEEP_DAYS is nonsense": {"echo data", goodRestore, "0"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := oldFiles(t)
			if out, err := backup(t, dir, tc.dump, tc.restore, "KEEP_DAYS="+tc.keep); err == nil {
				t.Errorf("no error: %s", out)
			}
			if got := files(t, dir); len(got) != 3 || !slices.Contains(got, "snapgizi-old.dump") {
				t.Errorf("files = %v, want the three from before and nothing else", got)
			}
		})
	}
}
