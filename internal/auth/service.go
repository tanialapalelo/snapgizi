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

// SessionLifetime is how long a login lasts.
const SessionLifetime = 30 * 24 * time.Hour

const (
	minPasswordLen = 8
	maxPasswordLen = 128

	loginWindow      = 10 * time.Minute
	loginLimitPerIP  = 20
	loginLimitPerKey = 8 // per email
)

// Domain errors; handlers map them to status codes.
var (
	ErrInvalidEmail       = errors.New("invalid email")
	ErrWeakPassword       = errors.New("password must be 8 to 128 characters")
	ErrNotAllowed         = errors.New("email is not on the invite list")
	ErrEmailTaken         = errors.New("email already has an account")
	ErrInvalidCredentials = errors.New("wrong email or password")
	ErrRateLimited        = errors.New("too many login attempts")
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
	byIP    *limiter
	byEmail *limiter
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
		byIP:      newLimiter(loginLimitPerIP, loginWindow),
		byEmail:   newLimiter(loginLimitPerKey, loginWindow),
		dummyHash: dummy,
	}, nil
}

// Session is a freshly created login: the raw token goes in the cookie.
type Session struct {
	User    User
	Token   string
	Expires time.Time
}

// SignUp creates an account for an allow-listed email and logs it in.
func (s *Service) SignUp(ctx context.Context, email, password string) (Session, error) {
	email = normalizeEmail(email)
	if _, err := mail.ParseAddress(email); err != nil || strings.ContainsAny(email, " <>") {
		return Session{}, ErrInvalidEmail
	}
	if n := utf8.RuneCountInString(password); n < minPasswordLen || n > maxPasswordLen {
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
	// Evaluate both so each limiter counts the attempt.
	okIP := s.byIP.allow(ip, now)
	okEmail := s.byEmail.allow(email, now)
	if !okIP || !okEmail {
		return Session{}, ErrRateLimited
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
func (s *Service) UserForToken(ctx context.Context, token string) (User, error) {
	return s.repo.userBySession(ctx, hashToken(token), s.now())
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

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}
