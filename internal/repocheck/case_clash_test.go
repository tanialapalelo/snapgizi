// Package repocheck holds checks on the repository itself that must run in CI.
package repocheck

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func runScript(t *testing.T, dir string) error {
	t.Helper()
	script, err := filepath.Abs("../../scripts/check-case-clash.sh")
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("bash", script)
	cmd.Dir = dir
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Logf("script output: %s", out)
	}
	return err
}

func git(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := exec.Command("git", append([]string{"-C", dir}, args...)...).CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

// The repository itself must not track two files that differ only in case.
func TestRepoHasNoCaseClashes(t *testing.T) {
	if err := runScript(t, "../.."); err != nil {
		t.Fatalf("case clash in tracked files: %v", err)
	}
}

// The script must actually fail on a clash.
func TestCaseClashScriptFailsOnClash(t *testing.T) {
	dir := t.TempDir()
	git(t, dir, "init", "-q")
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	blob := git(t, dir, "hash-object", "-w", "a.txt")
	// Register both names in the index directly: on a case-insensitive file
	// system a working-tree write would collapse them into one file.
	for _, name := range []string{"Thumb.ts", "thumb.ts"} {
		git(t, dir, "update-index", "--add", "--cacheinfo", "100644,"+blob+","+name)
	}
	if err := runScript(t, dir); err == nil {
		t.Fatal("expected the script to fail on a case clash")
	}
}

func trackNames(t *testing.T, names ...string) string {
	t.Helper()
	dir := t.TempDir()
	git(t, dir, "init", "-q")
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	blob := git(t, dir, "hash-object", "-w", "a.txt")
	for _, name := range names {
		git(t, dir, "update-index", "--add", "--cacheinfo", "100644,"+blob+","+name)
	}
	return dir
}

// Imports leave out the extension, so Workouts.tsx next to workouts.ts clashes.
func TestCaseClashScriptFailsOnClashIgnoringExtension(t *testing.T) {
	dir := trackNames(t, "web/src/Workouts.tsx", "web/src/workouts.ts")
	if err := runScript(t, dir); err == nil {
		t.Fatal("expected the script to fail for Workouts.tsx next to workouts.ts")
	}
}

// Test files, and a component next to a differently named module, are fine.
func TestCaseClashScriptAllowsTestFilesAndDistinctNames(t *testing.T) {
	dir := trackNames(t,
		"web/src/Workouts.tsx", "web/src/Workouts.test.tsx",
		"web/src/workoutMath.ts", "web/src/workoutMath.test.ts",
		"other/workouts.ts")
	if err := runScript(t, dir); err != nil {
		t.Fatalf("expected the script to pass: %v", err)
	}
}
