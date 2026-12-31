package httpapi_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/tanialapalelo/snapgizi/internal/httpapi"
	"github.com/tanialapalelo/snapgizi/internal/testdb"
)

func TestHealth_OKWithRealDatabase(t *testing.T) {
	pool := testdb.New(t)
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: pool}))
	t.Cleanup(srv.Close)

	resp := get(t, srv.URL+"/api/health")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}

	var body map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body["status"] != "ok" || body["database"] != "up" {
		t.Errorf("body = %v, want status ok and database up", body)
	}
}

func TestHealth_ReportsVersion(t *testing.T) {
	pool := testdb.New(t)
	tests := []struct {
		name, version, want string
	}{
		{"unset is dev", "", "dev"},
		{"build version is reported", "1.2.3-abc1234", "1.2.3-abc1234"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: pool, Version: tc.version}))
			t.Cleanup(srv.Close)

			resp := get(t, srv.URL+"/api/health")
			var body map[string]any
			if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if body["version"] != tc.want {
				t.Errorf("version = %v, want %q", body["version"], tc.want)
			}
		})
	}
}

type downDB struct{}

func (downDB) Ping(context.Context) error { return errors.New("connection refused") }

func TestHealth_503WhenDatabaseIsDown(t *testing.T) {
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: downDB{}}))
	t.Cleanup(srv.Close)

	resp := get(t, srv.URL+"/api/health")
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", resp.StatusCode)
	}
}

func TestUnknownAPIRoute_JSON404(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))

	resp, _ := c.do("GET", "/api/nope", nil)
	if resp.StatusCode != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type = %q, want application/json (not the web app)", ct)
	}
}

func TestWebApp(t *testing.T) {
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: downDB{}, Static: webFiles()}))
	t.Cleanup(srv.Close)

	tests := []struct {
		name     string
		path     string
		wantBody string
		wantCC   string
	}{
		{"root serves index", "/", "<div id=root>", "no-cache"},
		{"client route falls back to index", "/history/2026-12-19", "<div id=root>", "no-cache"},
		{"hashed asset is cached forever", "/assets/app-abc123.js", "console.log", "public, max-age=31536000, immutable"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := get(t, srv.URL+tt.path)
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, want 200", resp.StatusCode)
			}
			if got := readBody(t, resp); !strings.Contains(got, tt.wantBody) {
				t.Errorf("body = %q, want it to contain %q", got, tt.wantBody)
			}
			if got := resp.Header.Get("Cache-Control"); got != tt.wantCC {
				t.Errorf("Cache-Control = %q, want %q", got, tt.wantCC)
			}
		})
	}
}

func TestWebApp_PWAFiles(t *testing.T) {
	static := webFiles()
	static["manifest.webmanifest"] = &fstest.MapFile{Data: []byte(`{"name":"Snapgizi"}`)}
	static["sw.js"] = &fstest.MapFile{Data: []byte("self.skipWaiting()")}
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: downDB{}, Static: static}))
	t.Cleanup(srv.Close)

	tests := []struct {
		path     string
		wantType string
	}{
		{"/manifest.webmanifest", "application/manifest+json"},
		{"/sw.js", "text/javascript"},
	}
	for _, tt := range tests {
		t.Run(tt.path, func(t *testing.T) {
			resp := get(t, srv.URL+tt.path)
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, want 200", resp.StatusCode)
			}
			if got := resp.Header.Get("Content-Type"); !strings.HasPrefix(got, tt.wantType) {
				t.Errorf("Content-Type = %q, want %q", got, tt.wantType)
			}
			// A cached service worker or manifest would pin phones to an old app.
			if got := resp.Header.Get("Cache-Control"); got != "no-cache" {
				t.Errorf("Cache-Control = %q, want no-cache", got)
			}
		})
	}
}

func TestWebApp_PlaceholderWhenNotBuilt(t *testing.T) {
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: downDB{}, Static: fstest.MapFS{}}))
	t.Cleanup(srv.Close)

	resp := get(t, srv.URL+"/")
	if got := readBody(t, resp); !strings.Contains(got, "not built") {
		t.Errorf("body = %q, want the placeholder page", got)
	}
}

func TestSecurityHeaders(t *testing.T) {
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: downDB{}}))
	t.Cleanup(srv.Close)

	resp := get(t, srv.URL+"/api/health")
	if got := resp.Header.Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q, want nosniff", got)
	}
	if got := resp.Header.Get("Strict-Transport-Security"); !strings.HasPrefix(got, "max-age=") {
		t.Errorf("Strict-Transport-Security = %q, want a max-age", got)
	}
	csp := resp.Header.Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self' https://stats.madebytl.com;", "connect-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("Content-Security-Policy = %q, want it to have %q", csp, want)
		}
	}
	if strings.Contains(csp, "unsafe") {
		t.Errorf("Content-Security-Policy = %q allows inline or eval code", csp)
	}
	if got := resp.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control of the API = %q, want no-store", got)
	}
}

// Another site, or another app on the same domain, cannot write with (or
// change) this browser's session.
func TestWritesFromOtherOriginsAreRefused(t *testing.T) {
	_, c := loggedIn(t)
	for _, site := range []string{"cross-site", "same-site"} {
		for path, body := range map[string]any{
			"/api/meals":      manualMeal(mealA, "Soto", "lunch", 300, 12),
			"/api/auth/login": creds(invited, password),
		} {
			resp, got := c.do("POST", path, body, "Sec-Fetch-Site", site)
			if resp.StatusCode != http.StatusForbidden || !strings.Contains(got, "cross_origin") {
				t.Errorf("%s from %s = %d %s, want 403 cross_origin", path, site, resp.StatusCode, got)
			}
		}
	}
	if resp, body := c.do("POST", "/api/meals", manualMeal(mealA, "Soto", "lunch", 300, 12), "Sec-Fetch-Site", "same-origin"); resp.StatusCode != http.StatusCreated {
		t.Errorf("from the app itself = %d %s, want 201", resp.StatusCode, body)
	}
}

func webFiles() fstest.MapFS {
	return fstest.MapFS{
		"index.html":           {Data: []byte("<!doctype html><div id=root></div>")},
		"assets/app-abc123.js": {Data: []byte("console.log('hi')")},
	}
}

func get(t *testing.T, url string) *http.Response {
	t.Helper()
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func readBody(t *testing.T, resp *http.Response) string {
	t.Helper()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
