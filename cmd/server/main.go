// Command server runs Snapgizi: the JSON API under /api and the embedded web
// app everywhere else.
//
// `server -healthcheck` asks a running server for /api/health and exits 0 or
// 1. The container image has no curl, so Docker's health check uses this.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/tanialapalelo/snapgizi/internal/auth"
	"github.com/tanialapalelo/snapgizi/internal/config"
	"github.com/tanialapalelo/snapgizi/internal/database"
	"github.com/tanialapalelo/snapgizi/internal/httpapi"
	"github.com/tanialapalelo/snapgizi/internal/meals"
	"github.com/tanialapalelo/snapgizi/internal/profile"
	"github.com/tanialapalelo/snapgizi/internal/scan"
	"github.com/tanialapalelo/snapgizi/internal/weight"
	"github.com/tanialapalelo/snapgizi/internal/workouts"
	"github.com/tanialapalelo/snapgizi/web"
)

// version is the running build. The Docker build sets it with
// -ldflags "-X main.version=..."; it stays "dev" for go run and tests.
var version = "dev"

func main() {
	healthcheck := flag.Bool("healthcheck", false, "check a running server's /api/health and exit")
	flag.Parse()

	if *healthcheck {
		os.Exit(runHealthcheck())
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := config.FromEnv()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := database.Migrate(ctx, pool); err != nil {
		return err
	}

	accounts, err := auth.New(pool, auth.Options{AllowedEmails: cfg.AllowedEmails})
	if err != nil {
		return err
	}

	var ai scan.Analyzer
	var workoutAI workouts.Analyzer
	var titles workouts.Lookup
	switch {
	case cfg.AIFixturesDir != "":
		ai = scan.FixtureAnalyzer{Dir: cfg.AIFixturesDir}
		workoutAI = workouts.FixtureAnalyzer{Dir: cfg.AIFixturesDir}
		titles = workouts.FixtureLookup{Dir: cfg.AIFixturesDir}
	case cfg.AnthropicKey != "":
		ai = scan.NewClaude(cfg.AnthropicKey, cfg.AIModel, &http.Client{Timeout: 45 * time.Second}, logger)
		workoutAI = workouts.NewClaude(cfg.AnthropicKey, cfg.AIModel, &http.Client{Timeout: 45 * time.Second}, logger)
		titles = workouts.NewOEmbed(&http.Client{Timeout: 10 * time.Second})
	}

	srv := &http.Server{
		Addr: cfg.Addr,
		Handler: httpapi.New(httpapi.Deps{
			DB: pool, Auth: accounts, Profile: profile.New(pool), Weight: weight.New(pool, time.Now), Meals: meals.New(pool, time.Now), Scan: scan.New(pool, ai, time.Now), Workouts: workouts.New(pool, workoutAI, titles, time.Now),
			TrustProxy: cfg.TrustProxy,
			Static:     web.Dist(), Logger: logger, Version: version,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("listening", "addr", cfg.Addr)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}

func runHealthcheck() int {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if _, err := strconv.Atoi(port); err != nil {
		fmt.Fprintln(os.Stderr, "PORT must be a number")
		return 1
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	url := "http://127.0.0.1:" + port + "/api/health"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil) //nolint:gosec // G704: fixed loopback host, numeric port
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	resp, err := http.DefaultClient.Do(req) //nolint:gosec // G704: same request as above
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "health:", resp.Status)
		return 1
	}
	return 0
}
