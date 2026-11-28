package server

import (
	"os"
	"path/filepath"
	"strings"
)

var (
	webRootDir     = resolveWebRootDir()
	uploadsRootDir = resolveUploadsRootDir()
)

// resolveWebRootDir locates the frontend static directory across dev/prod layouts.
func resolveWebRootDir() string {
	if env := strings.TrimSpace(os.Getenv("ZAYNORA_WEB_DIR")); env != "" {
		return env
	}
	candidates := []string{"../web", "./apps/web", "./web", "./public"}
	for _, c := range candidates {
		if info, err := os.Stat(filepath.Join(c, "index.html")); err == nil && !info.IsDir() {
			return c
		}
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return "../web"
}

// resolveUploadsRootDir locates the runtime uploads directory.
func resolveUploadsRootDir() string {
	if env := strings.TrimSpace(os.Getenv("ZAYNORA_UPLOADS_DIR")); env != "" {
		return env
	}
	candidates := []string{"./uploads", "./apps/api/uploads"}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return "./uploads"
}

func webPath(parts ...string) string {
	all := append([]string{webRootDir}, parts...)
	return filepath.Join(all...)
}

func uploadsPath(parts ...string) string {
	all := append([]string{uploadsRootDir}, parts...)
	return filepath.Join(all...)
}
