package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// User is an account.
type User struct {
	ID       int64
	Email    string
	Timezone string
}

type userRow struct {
	User
	passwordHash string
}

// repository is SQL only: it makes no decisions.
type repository struct {
	db *pgxpool.Pool
}

const uniqueViolation = "23505"

func (r repository) createUser(ctx context.Context, email, passwordHash string) (User, error) {
	var u User
	err := r.db.QueryRow(ctx,
		`INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, timezone`,
		email, passwordHash).Scan(&u.ID, &u.Email, &u.Timezone)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
		return User{}, ErrEmailTaken
	}
	if err != nil {
		return User{}, fmt.Errorf("insert user: %w", err)
	}
	return u, nil
}

// userByEmail returns errNoUser when there is no such account.
func (r repository) userByEmail(ctx context.Context, email string) (userRow, error) {
	var u userRow
	err := r.db.QueryRow(ctx,
		`SELECT id, email, timezone, password_hash FROM users WHERE email = $1`, email).
		Scan(&u.ID, &u.Email, &u.Timezone, &u.passwordHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return userRow{}, errNoUser
	}
	if err != nil {
		return userRow{}, fmt.Errorf("select user: %w", err)
	}
	return u, nil
}

func (r repository) createSession(ctx context.Context, tokenHash []byte, userID int64, expires time.Time) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		tokenHash, userID, expires)
	if err != nil {
		return fmt.Errorf("insert session: %w", err)
	}
	return nil
}

func (r repository) userBySession(ctx context.Context, tokenHash []byte, now time.Time) (User, error) {
	var u User
	err := r.db.QueryRow(ctx,
		`SELECT u.id, u.email, u.timezone
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.token_hash = $1 AND s.expires_at > $2`, tokenHash, now).
		Scan(&u.ID, &u.Email, &u.Timezone)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNoSession
	}
	if err != nil {
		return User{}, fmt.Errorf("select session: %w", err)
	}
	return u, nil
}

func (r repository) deleteSession(ctx context.Context, tokenHash []byte) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, tokenHash); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

// deleteExpiredSessions keeps the table from growing forever.
func (r repository) deleteExpiredSessions(ctx context.Context, now time.Time) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM sessions WHERE expires_at <= $1`, now); err != nil {
		return fmt.Errorf("delete expired sessions: %w", err)
	}
	return nil
}

func (r repository) setTimezone(ctx context.Context, userID int64, timezone string) error {
	if _, err := r.db.Exec(ctx, `UPDATE users SET timezone = $2 WHERE id = $1`, userID, timezone); err != nil {
		return fmt.Errorf("update timezone: %w", err)
	}
	return nil
}
