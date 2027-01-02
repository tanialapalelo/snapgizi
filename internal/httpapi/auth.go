package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"strings"

	"github.com/tanialapalelo/snapgizi/internal/auth"
)

const (
	sessionCookie = "session"
	maxAuthBody   = 4 << 10
)

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type userResponse struct {
	Email    string `json:"email"`
	Timezone string `json:"timezone"`
	// Targets is null until onboarding is done; the web app uses that to decide
	// between the onboarding screen and Today.
	Targets *targetsResponse `json:"targets"`
}

func toUserResponse(u auth.User) userResponse {
	return userResponse{Email: u.Email, Timezone: u.Timezone}
}

// userWithTargets is the shape shared by login and /api/me: the user plus their
// targets, which stay null until onboarding is done.
func userWithTargets(ctx context.Context, d Deps, u auth.User) (userResponse, error) {
	resp := toUserResponse(u)
	t, err := d.Profile.TargetsFor(ctx, u.ID)
	if err != nil {
		return userResponse{}, err
	}
	if t != nil {
		tr := newTargetsResponse(*t)
		resp.Targets = &tr
	}
	return resp, nil
}

func readCredentials(w http.ResponseWriter, r *http.Request) (credentials, bool) {
	var c credentials
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBody)
	if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with email and password")
		return credentials{}, false
	}
	return c, true
}

func handleSignUp(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, ok := readCredentials(w, r)
		if !ok {
			return
		}
		sess, err := d.Auth.SignUp(r.Context(), c.Email, c.Password, clientIP(r, d.TrustProxy))
		switch {
		case errors.Is(err, auth.ErrRateLimited):
			writeRateLimited(w)
		case errors.Is(err, auth.ErrInvalidEmail):
			writeError(w, http.StatusBadRequest, "invalid_email", "that does not look like an email address")
		case errors.Is(err, auth.ErrWeakPassword):
			writeError(w, http.StatusBadRequest, "weak_password", "the password must be 8 to 128 characters")
		case errors.Is(err, auth.ErrNotAllowed):
			writeError(w, http.StatusForbidden, "not_invited", "this email is not on the invite list")
		case errors.Is(err, auth.ErrEmailTaken):
			writeError(w, http.StatusConflict, "email_taken", "this email already has an account, log in instead")
		case err != nil:
			d.Logger.Error("sign up failed", "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
		default:
			setSessionCookie(w, sess.Token)
			writeJSON(w, http.StatusCreated, toUserResponse(sess.User))
		}
	}
}

func writeRateLimited(w http.ResponseWriter) {
	w.Header().Set("Retry-After", "600")
	writeError(w, http.StatusTooManyRequests, "rate_limited", "too many attempts, try again in a few minutes")
}

func handleLogin(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, ok := readCredentials(w, r)
		if !ok {
			return
		}
		sess, err := d.Auth.Login(r.Context(), c.Email, c.Password, clientIP(r, d.TrustProxy))
		switch {
		case errors.Is(err, auth.ErrRateLimited):
			writeRateLimited(w)
		case errors.Is(err, auth.ErrInvalidCredentials):
			writeError(w, http.StatusUnauthorized, "invalid_credentials", "wrong email or password")
		case err != nil:
			d.Logger.Error("login failed", "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
		default:
			resp, err := userWithTargets(r.Context(), d, sess.User)
			if err != nil {
				d.Logger.Error("load targets failed", "err", err)
				writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
				return
			}
			setSessionCookie(w, sess.Token)
			writeJSON(w, http.StatusOK, resp)
		}
	}
}

func handleLogout(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(sessionCookie); err == nil {
			if err := d.Auth.Logout(r.Context(), c.Value); err != nil {
				d.Logger.Error("logout failed", "err", err)
				writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
				return
			}
		}
		http.SetCookie(w, newCookie("", -1))
		// Meal thumbnails are cached for a day; the next user of this browser must not find them.
		w.Header().Set("Clear-Site-Data", `"cache"`)
		w.WriteHeader(http.StatusNoContent)
	}
}

func handleMe(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		resp, err := userWithTargets(r.Context(), d, userFrom(r.Context()))
		if err != nil {
			d.Logger.Error("load targets failed", "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
			return
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

// handleSession says who is logged in, or {"user": null}, always with 200:
// the page asks on every load, and a 401 there shows up as a console error.
// It sits under /api/auth/, so requireSession lets it through and it reads the
// cookie itself.
func handleSession(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(sessionCookie)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{"user": nil})
			return
		}
		user, renewed, err := d.Auth.UserForToken(r.Context(), c.Value)
		if errors.Is(err, auth.ErrNoSession) {
			writeJSON(w, http.StatusOK, map[string]any{"user": nil})
			return
		}
		if err == nil {
			if renewed {
				setSessionCookie(w, c.Value)
			}
			if resp, rerr := userWithTargets(r.Context(), d, user); rerr == nil {
				writeJSON(w, http.StatusOK, map[string]any{"user": resp})
				return
			} else {
				err = rerr
			}
		}
		d.Logger.Error("session lookup failed", "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
	}
}

// handleChangePassword sits outside /api/auth/, so it needs a session.
func handleChangePassword(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Current string `json:"current_password"`
			New     string `json:"new_password"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxAuthBody)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", "send a JSON body with the current and the new password")
			return
		}
		c, err := r.Cookie(sessionCookie)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized", "log in first")
			return
		}
		err = d.Auth.ChangePassword(r.Context(), userFrom(r.Context()), c.Value, req.Current, req.New, clientIP(r, d.TrustProxy))
		switch {
		case errors.Is(err, auth.ErrRateLimited):
			writeRateLimited(w)
		case errors.Is(err, auth.ErrWeakPassword):
			writeError(w, http.StatusBadRequest, "weak_password", "the password must be 8 to 128 characters")
		case errors.Is(err, auth.ErrInvalidCredentials):
			writeError(w, http.StatusForbidden, "wrong_password", "the current password is not right")
		case err != nil:
			d.Logger.Error("change password failed", "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	}
}

type userKey struct{}

func userFrom(ctx context.Context) auth.User {
	u, _ := ctx.Value(userKey{}).(auth.User)
	return u
}

// requireSession answers 401 to every /api request without a valid session,
// except health and /api/auth/*. Doing it here, for the whole /api tree, means
// a route added later is protected by default.
func requireSession(d Deps, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if !strings.HasPrefix(p, "/api/") || p == "/api/health" || strings.HasPrefix(p, "/api/auth/") {
			next.ServeHTTP(w, r)
			return
		}
		c, err := r.Cookie(sessionCookie)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized", "log in first")
			return
		}
		user, renewed, err := d.Auth.UserForToken(r.Context(), c.Value)
		if errors.Is(err, auth.ErrNoSession) {
			writeError(w, http.StatusUnauthorized, "unauthorized", "log in first")
			return
		}
		if err != nil {
			d.Logger.Error("session lookup failed", "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
			return
		}
		if renewed {
			setSessionCookie(w, c.Value)
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey{}, user)))
	})
}

func setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, newCookie(token, int(auth.SessionLifetime.Seconds())))
}

func newCookie(value string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     sessionCookie,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	}
}

// clientIP is the caller's address for rate limiting. Behind nginx the last
// X-Forwarded-For entry is the one nginx itself appended. An IPv6 address
// counts as its /64 network, because one home or server gets that whole range.
func clientIP(r *http.Request, trustProxy bool) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if trustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			host = strings.TrimSpace(parts[len(parts)-1])
		}
	}
	if addr, err := netip.ParseAddr(host); err == nil && addr.Is6() && !addr.Is4In6() {
		if network, err := addr.WithZone("").Prefix(64); err == nil {
			return network.String()
		}
	}
	return host
}
