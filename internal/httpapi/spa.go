package httpapi

import (
	"errors"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

const placeholderPage = `<!doctype html><meta charset="utf-8"><title>Snapgizi</title>
<p>The web app is not built. Run <code>make web</code>, then rebuild the server.</p>`

// spaHandler serves the built web app. Real files (JS, CSS, icons) are served
// as they are; any other path gets index.html so client-side routes work on
// a reload.
func spaHandler(static fs.FS) http.Handler {
	if static == nil || !hasIndex(static) {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(placeholderPage))
		})
	}

	files := http.FileServerFS(static)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}

		if _, err := fs.Stat(static, name); errors.Is(err, fs.ErrNotExist) {
			serveIndex(w, r, static)
			return
		}

		switch name {
		case "manifest.webmanifest":
			w.Header().Set("Content-Type", "application/manifest+json")
		case "sw.js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		}

		if strings.HasPrefix(name, "assets/") {
			// Vite puts a content hash in every asset name, so they never change.
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

func serveIndex(w http.ResponseWriter, r *http.Request, static fs.FS) {
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFileFS(w, r, static, "index.html")
}

func hasIndex(static fs.FS) bool {
	_, err := fs.Stat(static, "index.html")
	return err == nil
}
