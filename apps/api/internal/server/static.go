package server

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func serveLegalPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	http.ServeFile(w, r, webPath("legal.html"))
}

func spaHandler(publicDir string) http.HandlerFunc {
	absPublic, _ := filepath.Abs(publicDir)
	return func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if p == "/api" || p == "/api/" || p == "/api/docs" || p == "/api/docs/" || p == "/developer" || p == "/developer/" {
			w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
			http.ServeFile(w, r, filepath.Join(absPublic, "developer.html"))
			return
		}
		if p == "/admin" || p == "/admin/" {
			w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
			http.ServeFile(w, r, filepath.Join(absPublic, "admin.html"))
			return
		}
		if strings.HasPrefix(p, "/api/") || strings.HasPrefix(p, "/uploads/") {
			http.NotFound(w, r)
			return
		}
		clean := filepath.Clean(strings.TrimPrefix(p, "/"))
		if clean == "." || clean == "" {
			w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
			http.ServeFile(w, r, filepath.Join(absPublic, "index.html"))
			return
		}
		target := filepath.Join(absPublic, clean)
		if info, err := os.Stat(target); err == nil && !info.IsDir() {
			if p == "/sw.js" {
				w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
				w.Header().Set("Service-Worker-Allowed", "/")
				w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
			} else if p == "/manifest.json" {
				w.Header().Set("Content-Type", "application/manifest+json; charset=utf-8")
				w.Header().Set("Cache-Control", "no-cache")
			} else if r.URL.RawQuery != "" && (strings.HasPrefix(p, "/js/") || strings.HasPrefix(p, "/css/")) {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else if strings.HasPrefix(p, "/img/") || strings.HasPrefix(p, "/icons/") {
				w.Header().Set("Cache-Control", "public, max-age=86400")
			} else {
				w.Header().Set("Cache-Control", "no-cache")
			}
			http.ServeFile(w, r, target)
			return
		}
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
		http.ServeFile(w, r, filepath.Join(absPublic, "index.html"))
	}
}
