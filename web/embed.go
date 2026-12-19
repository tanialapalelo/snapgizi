// Package web holds the built Vite app so the Go binary can serve it.
//
// `make web` (or `pnpm build` in this folder) fills dist/. Without a build,
// dist/ only has .gitkeep and the server shows a placeholder page.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Dist returns the built app, rooted at dist/.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // dist/ is embedded at compile time, so this cannot fail
	}
	return sub
}
