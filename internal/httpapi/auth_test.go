package httpapi_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/snapgizi/internal/auth"
	"github.com/tanialapalelo/snapgizi/internal/httpapi"
	"github.com/tanialapalelo/snapgizi/internal/meals"
	"github.com/tanialapalelo/snapgizi/internal/profile"
	"github.com/tanialapalelo/snapgizi/internal/scan"
	"github.com/tanialapalelo/snapgizi/internal/testdb"
	"github.com/tanialapalelo/snapgizi/internal/weight"
	"github.com/tanialapalelo/snapgizi/internal/workouts"
)

const (
	invited = "tester@example.com"
	// otherInvited is a second user, for ownership checks.
	otherInvited = "other@example.com"
	password     = "correct horse battery"
)

// clock is a settable test clock.
type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *clock) advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.t = c.t.Add(d)
}

type app struct {
	url  string
	pool *pgxpool.Pool
	clk  *clock
}

func newApp(t *testing.T) app {
	t.Helper()
	return newAppWith(t, scan.FixtureAnalyzer{Dir: "../../testdata/ai-fixtures"}, nil)
}

// newAppWith is newApp with a chosen Claude client and logger (nil keeps the default).
func newAppWith(t *testing.T, ai scan.Analyzer, logger *slog.Logger) app {
	t.Helper()
	const fixtures = "../../testdata/ai-fixtures"
	return newAppFull(t, ai, workouts.FixtureAnalyzer{Dir: fixtures}, workouts.FixtureLookup{Dir: fixtures}, logger)
}

// newAppFull is newAppWith with a chosen workout estimator and video lookup too.
func newAppFull(t *testing.T, ai scan.Analyzer, workoutAI workouts.Analyzer, titles workouts.Lookup, logger *slog.Logger) app {
	t.Helper()
	pool := testdb.New(t)
	clk := &clock{t: time.Date(2026, 12, 19, 8, 0, 0, 0, time.UTC)}
	svc, err := auth.New(pool, auth.Options{AllowedEmails: []string{"Tester@Example.com", otherInvited}, Now: clk.now})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: pool, Auth: svc, Profile: profile.New(pool), Weight: weight.New(pool, clk.now), Meals: meals.New(pool, clk.now), Scan: scan.New(pool, ai, clk.now), Workouts: workouts.New(pool, workoutAI, titles, clk.now), Static: webFiles(), Logger: logger}))
	t.Cleanup(srv.Close)
	return app{url: srv.URL, pool: pool, clk: clk}
}

// client is a minimal cookie-keeping HTTP client. The session cookie is
// Secure and httptest serves plain HTTP, so a cookie jar would never send it.
type client struct {
	t       *testing.T
	base    string
	session *http.Cookie
}

func (a app) client(t *testing.T) *client {
	return &client{t: t, base: a.url}
}

func (c *client) do(method, path string, body any, headers ...string) (*http.Response, string) {
	c.t.Helper()
	var rd *bytes.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			c.t.Fatal(err)
		}
		rd = bytes.NewReader(b)
	} else {
		rd = bytes.NewReader(nil)
	}
	req, err := http.NewRequestWithContext(context.Background(), method, c.base+path, rd)
	if err != nil {
		c.t.Fatal(err)
	}
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	if c.session != nil {
		req.AddCookie(c.session)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	for _, ck := range resp.Cookies() {
		if ck.Name == "session" {
			c.session = ck
			if ck.MaxAge < 0 {
				c.session = nil
			}
		}
	}
	return resp, readBody(c.t, resp)
}

func creds(email, pw string) map[string]string {
	return map[string]string{"email": email, "password": pw}
}

func TestSignUp_RefusedWhenNotInvited(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	resp, body := c.do("POST", "/api/auth/signup", creds("stranger@example.com", password))
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want 403 (%s)", resp.StatusCode, body)
	}
	if !strings.Contains(body, `"not_invited"`) {
		t.Errorf("body = %s, want error not_invited", body)
	}
	var n int
	if err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM users`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Errorf("users = %d, want 0", n)
	}
}

func TestSignUp_ValidatesInput(t *testing.T) {
	a := newApp(t)
	tests := []struct {
		name string
		body any
		want int
		code string
	}{
		{"bad email", creds("not-an-email", password), 400, "invalid_email"},
		{"short password", creds(invited, "short"), 400, "weak_password"},
		{"not json", "just a string", 400, "bad_request"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			resp, body := a.client(t).do("POST", "/api/auth/signup", tc.body)
			if resp.StatusCode != tc.want || !strings.Contains(body, tc.code) {
				t.Errorf("got %d %s, want %d %s", resp.StatusCode, body, tc.want, tc.code)
			}
		})
	}
}

func TestSignUp_ThenMeLogoutLogin(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	// Sign-up accepts the invited email in any case and logs the user in.
	resp, body := c.do("POST", "/api/auth/signup", creds(" TESTER@example.com ", password))
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("signup status = %d (%s)", resp.StatusCode, body)
	}
	resp, body = c.do("GET", "/api/me", nil)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, invited) {
		t.Fatalf("me = %d %s, want 200 with the email", resp.StatusCode, body)
	}

	// Signing up twice is a conflict.
	resp, _ = a.client(t).do("POST", "/api/auth/signup", creds(invited, password))
	if resp.StatusCode != http.StatusConflict {
		t.Errorf("second signup status = %d, want 409", resp.StatusCode)
	}

	// Logout ends the session on the server, not just in the browser.
	old := c.session
	resp, _ = c.do("POST", "/api/auth/logout", nil)
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("logout status = %d, want 204", resp.StatusCode)
	}
	c.session = old
	if resp, _ = c.do("GET", "/api/me", nil); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("me with the old cookie = %d, want 401", resp.StatusCode)
	}
	c.session = nil

	// Wrong password and unknown email look the same.
	for _, cr := range []map[string]string{creds(invited, "wrong password"), creds("nobody@example.com", password)} {
		resp, body = c.do("POST", "/api/auth/login", cr)
		if resp.StatusCode != http.StatusUnauthorized || !strings.Contains(body, "invalid_credentials") {
			t.Errorf("bad login = %d %s, want 401 invalid_credentials", resp.StatusCode, body)
		}
	}

	resp, body = c.do("POST", "/api/auth/login", creds(invited, password))
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("login status = %d (%s)", resp.StatusCode, body)
	}
	if resp, _ = c.do("GET", "/api/me", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("me after login = %d, want 200", resp.StatusCode)
	}
}

func TestSessionCookieAndStorage(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	resp, _ := c.do("POST", "/api/auth/signup", creds(invited, password))
	var ck *http.Cookie
	for _, x := range resp.Cookies() {
		if x.Name == "session" {
			ck = x
		}
	}
	if ck == nil {
		t.Fatal("no session cookie")
	}
	if !ck.HttpOnly || !ck.Secure || ck.SameSite != http.SameSiteLaxMode {
		t.Errorf("cookie flags HttpOnly=%v Secure=%v SameSite=%v, want all set and Lax", ck.HttpOnly, ck.Secure, ck.SameSite)
	}
	if ck.MaxAge != 30*24*60*60 {
		t.Errorf("MaxAge = %d, want 2592000 (30 days)", ck.MaxAge)
	}

	// Only the token's SHA-256 is stored, and the password is not plain text.
	sum := sha256.Sum256([]byte(ck.Value))
	var n int
	err := a.pool.QueryRow(context.Background(), `SELECT count(*) FROM sessions WHERE token_hash = $1`, sum[:]).Scan(&n)
	if err != nil || n != 1 {
		t.Errorf("hashed session rows = %d (err %v), want 1", n, err)
	}
	err = a.pool.QueryRow(context.Background(), `SELECT count(*) FROM sessions WHERE token_hash = $1`, []byte(ck.Value)).Scan(&n)
	if err != nil || n != 0 {
		t.Errorf("raw token rows = %d (err %v), want 0", n, err)
	}
	var hash string
	if err := a.pool.QueryRow(context.Background(), `SELECT password_hash FROM users`).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "argon2id$") || strings.Contains(hash, password) {
		t.Errorf("password_hash = %q, want an argon2id hash", hash)
	}
}

func TestSession_ExpiresAfter30Days(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))

	a.clk.advance(30*24*time.Hour + time.Minute)
	if resp, _ := c.do("GET", "/api/me", nil); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("unused for 30 days = %d, want 401", resp.StatusCode)
	}
}

func TestSession_InUseDoesNotEnd(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))

	if resp, _ := c.do("GET", "/api/me", nil); len(resp.Cookies()) != 0 {
		t.Error("a fresh session was renewed, want that at most once a day")
	}
	for _, path := range []string{"/api/me", "/api/auth/session", "/api/me"} {
		a.clk.advance(29 * 24 * time.Hour)
		resp, body := c.do("GET", path, nil)
		if resp.StatusCode != http.StatusOK || strings.Contains(body, `"user":null`) {
			t.Fatalf("%s after 29 more days = %d %s, want still logged in", path, resp.StatusCode, body)
		}
		if cs := resp.Cookies(); len(cs) != 1 || cs[0].MaxAge != 30*24*60*60 || !cs[0].HttpOnly || !cs[0].Secure {
			t.Errorf("%s cookies = %v, want the session cookie for 30 days again", path, cs)
		}
	}
}

func TestChangePassword(t *testing.T) {
	a := newApp(t)
	c, other := a.client(t), a.client(t)
	change := func(current, next string) (*http.Response, string) {
		return c.do("PUT", "/api/password", map[string]string{"current_password": current, "new_password": next})
	}
	if resp, _ := change(password, "a-new-password"); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("without a session = %d, want 401", resp.StatusCode)
	}
	c.do("POST", "/api/auth/signup", creds(invited, password))
	other.do("POST", "/api/auth/login", creds(invited, password))

	if resp, body := change("not-my-password", "a-new-password"); resp.StatusCode != http.StatusForbidden || !strings.Contains(body, "wrong_password") {
		t.Errorf("wrong current = %d %s, want 403 wrong_password", resp.StatusCode, body)
	}
	if resp, body := change(password, "short"); resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "weak_password") {
		t.Errorf("short = %d %s, want 400 weak_password", resp.StatusCode, body)
	}
	if resp, body := change(password, "a-new-password"); resp.StatusCode != http.StatusNoContent {
		t.Fatalf("change = %d %s, want 204", resp.StatusCode, body)
	}
	if resp, _ := c.do("GET", "/api/me", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("this device = %d, want still logged in", resp.StatusCode)
	}
	if resp, _ := other.do("GET", "/api/me", nil); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("the other device = %d, want logged out", resp.StatusCode)
	}
	if resp, _ := other.do("POST", "/api/auth/login", creds(invited, password)); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("old password = %d, want 401", resp.StatusCode)
	}
	if resp, _ := other.do("POST", "/api/auth/login", creds(invited, "a-new-password")); resp.StatusCode != http.StatusOK {
		t.Errorf("new password = %d, want 200", resp.StatusCode)
	}
}

func TestChangePassword_GuessesAreLimited(t *testing.T) {
	_, c := loggedIn(t)
	for range 8 {
		c.do("PUT", "/api/password", map[string]string{"current_password": "guess-guess", "new_password": "a-new-password"})
	}
	if resp, body := c.do("PUT", "/api/password", map[string]string{"current_password": password, "new_password": "a-new-password"}); resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("9th try = %d %s, want 429", resp.StatusCode, body)
	}
}

func TestAPIRequiresSession(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	for _, path := range []string{"/api/me", "/api/nope", "/api/meals"} {
		resp, body := c.do("GET", path, nil)
		if resp.StatusCode != http.StatusUnauthorized || !strings.Contains(body, `"unauthorized"`) {
			t.Errorf("GET %s = %d %s, want 401", path, resp.StatusCode, body)
		}
	}
	c.session = &http.Cookie{Name: "session", Value: "forged"}
	if resp, _ := c.do("GET", "/api/me", nil); resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("forged cookie = %d, want 401", resp.StatusCode)
	}
	c.session = nil

	// Health and the web app stay open.
	if resp, _ := c.do("GET", "/api/health", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("health = %d, want 200", resp.StatusCode)
	}
	if resp, _ := c.do("GET", "/", nil); resp.StatusCode != http.StatusOK {
		t.Errorf("web app = %d, want 200", resp.StatusCode)
	}

	// With a session, an unknown route is a JSON 404.
	c.do("POST", "/api/auth/signup", creds(invited, password))
	resp, _ := c.do("GET", "/api/nope", nil)
	if resp.StatusCode != http.StatusNotFound {
		t.Errorf("unknown route with session = %d, want 404", resp.StatusCode)
	}
}

func TestLogin_RateLimitedPerEmail(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	c.session = nil

	// 8 attempts per email in 10 minutes, whatever the password.
	for i := 1; i <= 8; i++ {
		resp, _ := c.do("POST", "/api/auth/login", creds(invited, "wrong password"))
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("attempt %d = %d, want 401", i, resp.StatusCode)
		}
	}
	resp, body := c.do("POST", "/api/auth/login", creds(invited, password))
	if resp.StatusCode != http.StatusTooManyRequests || !strings.Contains(body, "rate_limited") {
		t.Fatalf("attempt 9 = %d %s, want 429", resp.StatusCode, body)
	}
	if resp.Header.Get("Retry-After") == "" {
		t.Error("missing Retry-After")
	}

	// The window passes and the right password works again.
	a.clk.advance(10 * time.Minute)
	if resp, _ = c.do("POST", "/api/auth/login", creds(invited, password)); resp.StatusCode != http.StatusOK {
		t.Errorf("after the window = %d, want 200", resp.StatusCode)
	}
}

func TestLogin_RateLimitedPerIP(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	// 20 attempts per IP, spread over different emails so no email limit hits.
	for i := 1; i <= 20; i++ {
		email := strings.Repeat("a", i) + "@example.com"
		if resp, _ := c.do("POST", "/api/auth/login", creds(email, password)); resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("attempt %d = %d, want 401", i, resp.StatusCode)
		}
	}
	resp, _ := c.do("POST", "/api/auth/login", creds("another@example.com", password))
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("attempt 21 = %d, want 429", resp.StatusCode)
	}
}

func TestClientIP_BehindProxy(t *testing.T) {
	pool := testdb.New(t)
	svc, err := auth.New(pool, auth.Options{})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: pool, Auth: svc, TrustProxy: true}))
	t.Cleanup(srv.Close)
	c := &client{t: t, base: srv.URL}

	// Different forwarded addresses have separate budgets; a client-supplied
	// first entry cannot dodge the limit because only the last entry counts.
	for i := 1; i <= 20; i++ {
		email := strings.Repeat("b", i) + "@example.com"
		c.do("POST", "/api/auth/login", creds(email, password), "X-Forwarded-For", "6.6.6.6"+string(rune('a'+i))+", 10.0.0.1")
	}
	resp, _ := c.do("POST", "/api/auth/login", creds("c@example.com", password), "X-Forwarded-For", "9.9.9.9, 10.0.0.1")
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429 (same proxy-appended address)", resp.StatusCode)
	}
	resp, _ = c.do("POST", "/api/auth/login", creds("d@example.com", password), "X-Forwarded-For", "9.9.9.9, 10.0.0.2")
	if resp.StatusCode != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401 (different address)", resp.StatusCode)
	}
}

// proxied is an app behind the proxy, so a test can come from several addresses.
func proxied(t *testing.T) *client {
	t.Helper()
	pool := testdb.New(t)
	svc, err := auth.New(pool, auth.Options{AllowedEmails: []string{invited}})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{DB: pool, Auth: svc, Profile: profile.New(pool), TrustProxy: true}))
	t.Cleanup(srv.Close)
	return &client{t: t, base: srv.URL}
}

func TestLogin_AStrangerCannotLockTheOwnerOut(t *testing.T) {
	c := proxied(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	for range 15 {
		c.do("POST", "/api/auth/login", creds(invited, "wrong password"), "X-Forwarded-For", "10.0.0.1")
	}
	if resp, body := c.do("POST", "/api/auth/login", creds(invited, password), "X-Forwarded-For", "10.0.0.2"); resp.StatusCode != http.StatusOK {
		t.Errorf("the owner from another address = %d %s, want 200", resp.StatusCode, body)
	}
}

func TestLogin_GuessesFromManyAddressesAreLimited(t *testing.T) {
	c := proxied(t)
	c.do("POST", "/api/auth/signup", creds(invited, password))
	for i := range 40 {
		c.do("POST", "/api/auth/login", creds(invited, "wrong password"), "X-Forwarded-For", fmt.Sprintf("10.0.1.%d", i))
	}
	if resp, _ := c.do("POST", "/api/auth/login", creds(invited, "wrong password"), "X-Forwarded-For", "10.0.2.1"); resp.StatusCode != http.StatusTooManyRequests {
		t.Errorf("guess 41 from a new address = %d, want 429", resp.StatusCode)
	}
}

func TestLogin_UnusableEmailIsAWrongLoginNotAnError(t *testing.T) {
	c := newApp(t).client(t)
	for name, email := range map[string]string{"NUL": "a\x00@example.com", "too long": strings.Repeat("a", 300) + "@example.com"} {
		if resp, body := c.do("POST", "/api/auth/login", creds(email, password)); resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s = %d %s, want 401", name, resp.StatusCode, body)
		}
		if resp, body := c.do("POST", "/api/auth/signup", creds(email, password)); resp.StatusCode != http.StatusBadRequest {
			t.Errorf("sign up, %s = %d %s, want 400", name, resp.StatusCode, body)
		}
	}
}

// Guessing which emails are invited is slowed down like guessing passwords.
func TestSignUp_RateLimitedPerIP(t *testing.T) {
	a := newApp(t)
	c := a.client(t)
	for i := 1; i <= 10; i++ {
		if resp, _ := c.do("POST", "/api/auth/signup", creds(fmt.Sprintf("guess%d@example.com", i), password)); resp.StatusCode != http.StatusForbidden {
			t.Fatalf("attempt %d = %d, want 403", i, resp.StatusCode)
		}
	}
	resp, body := c.do("POST", "/api/auth/signup", creds(invited, password))
	if resp.StatusCode != http.StatusTooManyRequests || !strings.Contains(body, "rate_limited") {
		t.Fatalf("attempt 11 = %d %s, want 429", resp.StatusCode, body)
	}
	a.clk.advance(10 * time.Minute)
	if resp, body = c.do("POST", "/api/auth/signup", creds(invited, password)); resp.StatusCode != http.StatusCreated {
		t.Errorf("after the window = %d %s, want 201", resp.StatusCode, body)
	}
}

func TestLogout_ClearsTheBrowserCache(t *testing.T) {
	_, c := loggedIn(t)
	resp, _ := c.do("POST", "/api/auth/logout", nil)
	if got := resp.Header.Get("Clear-Site-Data"); got != `"cache"` {
		t.Errorf("Clear-Site-Data = %q, want \"cache\"", got)
	}
}

// The page asks who is logged in on every load. Without a session that must
// be a 200, because the browser prints every 4xx to the console as an error.
func TestSession_AnswersWithoutAnErrorStatus(t *testing.T) {
	a := newApp(t)
	c := a.client(t)

	resp, body := c.do("GET", "/api/auth/session", nil)
	if resp.StatusCode != http.StatusOK || strings.TrimSpace(body) != `{"user":null}` {
		t.Fatalf("session without a cookie = %d %s, want 200 {\"user\":null}", resp.StatusCode, body)
	}

	c.session = &http.Cookie{Name: "session", Value: "not-a-real-token"}
	if resp, body = c.do("GET", "/api/auth/session", nil); resp.StatusCode != http.StatusOK || strings.TrimSpace(body) != `{"user":null}` {
		t.Errorf("session with a stale cookie = %d %s, want 200 {\"user\":null}", resp.StatusCode, body)
	}

	c.session = nil
	c.do("POST", "/api/auth/signup", creds(invited, password))
	resp, body = c.do("GET", "/api/auth/session", nil)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"user":{`) || !strings.Contains(body, invited) {
		t.Errorf("session after sign-up = %d %s, want the user", resp.StatusCode, body)
	}
}
