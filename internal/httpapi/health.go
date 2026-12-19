package httpapi

import (
	"context"
	"net/http"
	"time"
)

type healthResponse struct {
	Status   string `json:"status"`
	Database string `json:"database"`
	Version  string `json:"version"`
}

// handleHealth answers GET /api/health. It returns 200 when the database
// answers and 503 when it does not, so a deploy's health check catches a
// broken database connection.
func handleHealth(d Deps) http.HandlerFunc {
	version := d.Version
	if version == "" {
		version = "dev"
	}
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		if err := d.DB.Ping(ctx); err != nil {
			d.Logger.Warn("health: database ping failed", "err", err)
			writeJSON(w, http.StatusServiceUnavailable, healthResponse{Status: "degraded", Database: "down", Version: version})
			return
		}
		writeJSON(w, http.StatusOK, healthResponse{Status: "ok", Database: "up", Version: version})
	}
}
