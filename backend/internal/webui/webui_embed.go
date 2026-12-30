//go:build embed_web

package webui

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var embeddedFiles embed.FS

func Enabled() bool {
	return true
}

func FS() fs.FS {
	sub, err := fs.Sub(embeddedFiles, "dist")
	if err != nil {
		panic("failed to load embedded web ui: " + err.Error())
	}
	return sub
}
