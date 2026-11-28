package server

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

func serveSDKScript(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, webPath("sdk", "zaynora.js"))
}

func handleSDKMeta(w http.ResponseWriter, r *http.Request) {
	scheme := "https"
	if strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost") {
		scheme = "http"
	}
	if xp := strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")); xp != "" {
		scheme = xp
	}
	origin := fmt.Sprintf("%s://%s", scheme, r.Host)
	writeJSON(w, http.StatusOK, map[string]any{
		"name":        "zaynora-sdk",
		"version":     zaynoraSDKVersion,
		"npm_install": "npm install " + origin + "/sdk/zaynora-sdk.tgz",
		"tarball_url": origin + "/sdk/zaynora-sdk.tgz",
		"direct_js":   origin + "/sdk/zaynora.js",
	})
}

func handleSDKTarball(w http.ResponseWriter, r *http.Request) {
	jsBytes, err := os.ReadFile(webPath("sdk", "zaynora.js"))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "SDK dosyası okunamadı.")
		return
	}
	pkgJSON := fmt.Sprintf(`{
  "name": "zaynora-sdk",
  "version": "%s",
  "description": "Official Discord.js-style Bot SDK for ZAYNORA Platform (API v2)",
  "main": "index.js",
  "license": "MIT",
  "engines": { "node": ">=18.0.0" },
  "dependencies": { "ws": "^8.18.0" }
}
`, zaynoraSDKVersion)
	readme := "# zaynora-sdk\n\nOfficial Node.js SDK for ZAYNORA Bot API v2.\n\nUpdate anytime with:\n```bash\nnpm install https://zaynora.example.com/sdk/zaynora-sdk.tgz\n```\n"

	var buf bytes.Buffer
	gzw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gzw)
	addFile := func(name string, data []byte) {
		hdr := &tar.Header{
			Name:    "package/" + name,
			Mode:    0644,
			Size:    int64(len(data)),
			ModTime: time.Now(),
		}
		_ = tw.WriteHeader(hdr)
		_, _ = tw.Write(data)
	}
	addFile("package.json", []byte(pkgJSON))
	addFile("index.js", jsBytes)
	addFile("README.md", []byte(readme))
	_ = tw.Close()
	_ = gzw.Close()

	w.Header().Set("Content-Type", "application/gzip")
	w.Header().Set("Content-Disposition", `attachment; filename="zaynora-sdk-`+zaynoraSDKVersion+`.tgz"`)
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(buf.Bytes())
}
