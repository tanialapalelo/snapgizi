package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"
)

// SessionLifetime is how long a login lasts after it was last used.
const SessionLifetime = 30 * 24 * time.Hour

// renewAfter keeps a session in use from being written on every request.
const renewAfter = 24 * time.Hour

const (
	minPasswordLen = 8
	maxPasswordLen = 128
	maxEmailLen    = 254 // the longest address mail servers accept

	limitWindow      = 10 * time.Minute
	loginLimitPerIP  = 20
	loginLimitPerKey = 8 // per email from one address
	// loginLimitPerEmail counts one email from every address together. It is
	// higher, so guessing from one address does not lock the owner out. Someone
	// with five or more addresses still can: that is the price of stopping them
	// from guessing without limit. Devices already logged in keep working.
	loginLimitPerEmail = 40
	signUpLimitPerIP   = 10
)

// Domain errors; handlers map them to status codes.
var (
	ErrInvalidEmail       = errors.New("invalid email")
	ErrWeakPassword       = errors.New("password must be 8 to 128 characters")
	ErrNotAllowed         = errors.New("email is not on the invite list")
	ErrEmailTaken         = errors.New("email already has an account")
	ErrInvalidCredentials = errors.New("wrong email or password")
	ErrRateLimited        = errors.New("too many attempts")
	ErrNoSession          = errors.New("no valid session")
	ErrInvalidTimezone    = errors.New("unknown timezone")

	errNoUser = errors.New("no such user")
)

// Options configure a Service.
type Options struct {
	// AllowedEmails are the only emails that may sign up (any case).
	AllowedEmails []string
	// Now is the clock; nil means time.Now. Tests pin it.
	Now func() time.Time
}

// Service holds the account rules.
type Service struct {
	repo    repository
	allowed map[string]bool
	now     func() time.Time
	// Attempts per address, per email from one address, and per email overall.
	byIP, byIPEmail, byEmail *limiter
	signUps                  *limiter
	// dummyHash is checked when the email is unknown, so a login takes about
	// as long whether or not the account exists.
	dummyHash string
}

// New builds the service on a Postgres pool.
func New(db *pgxpool.Pool, opts Options) (*Service, error) {
	now := opts.Now
	if now == nil {
		now = time.Now
	}
	allowed := make(map[string]bool, len(opts.AllowedEmails))
	for _, e := range opts.AllowedEmails {
		if e = normalizeEmail(e); e != "" {
			allowed[e] = true
		}
	}
	dummy, err := hashPassword("not-a-real-password")
	if err != nil {
		return nil, err
	}
	return &Service{
		repo:      repository{db: db},
		allowed:   allowed,
		now:       now,
		byIP:      newLimiter(loginLimitPerIP, limitWindow),
		byIPEmail: newLimiter(loginLimitPerKey, limitWindow),
		byEmail:   newLimiter(loginLimitPerEmail, limitWindow),
		signUps:   newLimiter(signUpLimitPerIP, limitWindow),
		dummyHash: dummy,
	}, nil
}

// Session is a freshly created login: the raw token goes in the cookie.
type Session struct {
	User    User
	Token   string
	Expires time.Time
}

// SignUp creates an account for an allow-listed email and logs it in. ip is the
// client address, used only for rate limiting.
func (s *Service) SignUp(ctx context.Context, email, password, ip string) (Session, error) {
	if !s.signUps.allow(ip, s.now()) {
		return Session{}, ErrRateLimited
	}
	email = normalizeEmail(email)
	if _, err := mail.ParseAddress(email); err != nil || strings.ContainsAny(email, " <>") || !storable(email) {
		return Session{}, ErrInvalidEmail
	}
	if !validPassword(password) {
		return Session{}, ErrWeakPassword
	}
	if !s.allowed[email] {
		return Session{}, ErrNotAllowed
	}
	hash, err := hashPassword(password)
	if err != nil {
		return Session{}, err
	}
	user, err := s.repo.createUser(ctx, email, hash)
	if err != nil {
		return Session{}, err
	}
	return s.startSession(ctx, user)
}

// Login checks the password and starts a session. ip is the client address,
// used only for rate limiting.
func (s *Service) Login(ctx context.Context, email, password, ip string) (Session, error) {
	email = normalizeEmail(email)
	now := s.now()
	// In this order, so an address over its own limit does not use up the
	// email's budget as well.
	if !s.byIP.allow(ip, now) || (storable(email) && (!s.byIPEmail.allow(ip+" "+email, now) || !s.byEmail.allow(email, now))) {
		return Session{}, ErrRateLimited
	}
	if !storable(email) {
		return Session{}, ErrInvalidCredentials // no account can have it
	}

	row, err := s.repo.userByEmail(ctx, email)
	if errors.Is(err, errNoUser) {
		_, _ = verifyPassword(password, s.dummyHash)
		return Session{}, ErrInvalidCredentials
	}
	if err != nil {
		return Session{}, err
	}
	ok, err := verifyPassword(password, row.passwordHash)
	if err != nil {
		return Session{}, fmt.Errorf("verify password: %w", err)
	}
	if !ok {
		return Session{}, ErrInvalidCredentials
	}
	return s.startSession(ctx, row.User)
}

// Logout ends the session behind token. An unknown token is not an error.
func (s *Service) Logout(ctx context.Context, token string) error {
	return s.repo.deleteSession(ctx, hashToken(token))
}

// SetTimezone changes the user's timezone, which moves their day boundaries.
// It takes an IANA name such as Asia/Jakarta.
func (s *Service) SetTimezone(ctx context.Context, userID int64, timezone string) error {
	// "Local" and "" load fine but mean the server's zone, not a user's choice.
	if timezone == "" || timezone == "Local" {
		return ErrInvalidTimezone
	}
	if _, err := time.LoadLocation(timezone); err != nil {
		return ErrInvalidTimezone
	}
	return s.repo.setTimezone(ctx, userID, timezone)
}

// UserForToken returns the user a session cookie belongs to, or ErrNoSession.
// A login in use does not end: about once a day its 30 days start again, and
// renewed tells the caller to send the cookie again.
func (s *Service) UserForToken(ctx context.Context, token string) (user User, renewed bool, err error) {
	now := s.now()
	user, expires, err := s.repo.userBySession(ctx, hashToken(token), now)
	if err != nil {
		return User{}, false, err
	}
	if expires.Sub(now) > SessionLifetime-renewAfter {
		return user, false, nil
	}
	if err := s.repo.renewSession(ctx, hashToken(token), now.Add(SessionLifetime)); err != nil {
		return User{}, false, err
	}
	return user, true, nil
}

// ChangePassword replaces the user's password after checking the current one,
// and ends every session but the one behind token. ip is used only for rate
// limiting, shared with login: a stolen session is no way to guess faster.
func (s *Service) ChangePassword(ctx context.Context, user User, token, current, next, ip string) error {
	now := s.now()
	if !s.byIP.allow(ip, now) || !s.byIPEmail.allow(ip+" "+user.Email, now) || !s.byEmail.allow(user.Email, now) {
		return ErrRateLimited
	}
	if !validPassword(next) {
		return ErrWeakPassword
	}
	row, err := s.repo.userByEmail(ctx, user.Email)
	if err != nil {
		return err
	}
	ok, err := verifyPassword(current, row.passwordHash)
	if err != nil {
		return fmt.Errorf("verify password: %w", err)
	}
	if !ok {
		return ErrInvalidCredentials
	}
	hash, err := hashPassword(next)
	if err != nil {
		return err
	}
	return s.repo.changePassword(ctx, user.ID, hash, hashToken(token))
}

func validPassword(password string) bool {
	n := utf8.RuneCountInString(password)
	return n >= minPasswordLen && n <= maxPasswordLen
}

func (s *Service) startSession(ctx context.Context, user User) (Session, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return Session{}, fmt.Errorf("generate session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	now := s.now()
	expires := now.Add(SessionLifetime)
	if err := s.repo.createSession(ctx, hashToken(token), user.ID, expires); err != nil {
		return Session{}, err
	}
	// Best effort: a failed cleanup must not fail the login.
	_ = s.repo.deleteExpiredSessions(ctx, now)
	return Session{User: user, Token: token, Expires: expires}, nil
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// storable reports whether an account could have this email: Postgres text
// cannot hold a NUL, and sign-up refuses longer addresses.
func storable(email string) bool {
	return len(email) <= maxEmailLen && !strings.ContainsRune(email, 0)
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}
