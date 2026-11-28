package httpx

import (
	"bufio"
	"compress/gzip"
	"net"
	"net/http"
	"strings"
)

type gzipResponseWriter struct {
	http.ResponseWriter
	gz *gzip.Writer
}

func (w *gzipResponseWriter) Write(b []byte) (int, error) {
	return w.gz.Write(b)
}

func (w *gzipResponseWriter) Flush() {
	_ = w.gz.Flush()
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (w *gzipResponseWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	if h, ok := w.ResponseWriter.(http.Hijacker); ok {
		return h.Hijack()
	}
	return nil, nil, http.ErrNotSupported
}

func Gzip(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		// Never wrap SSE streams, WebSocket upgrades, or already-compressed media uploads
		if p == "/api/events" || p == "/api/admin/stream" || p == "/api/ping" || p == "/api/ws/ping" || strings.HasPrefix(p, "/api/bot/v1/gateway") || strings.HasPrefix(p, "/api/bot/v2/gateway") ||
			strings.HasPrefix(p, "/api/voice/bot-stream/") ||
			strings.HasPrefix(p, "/uploads/") ||
			strings.EqualFold(r.Header.Get("Upgrade"), "websocket") ||
			!strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			next.ServeHTTP(w, r)
			return
		}
		ext := strings.ToLower(p)
		if strings.HasSuffix(ext, ".png") || strings.HasSuffix(ext, ".jpg") || strings.HasSuffix(ext, ".jpeg") ||
			strings.HasSuffix(ext, ".webp") || strings.HasSuffix(ext, ".gif") || strings.HasSuffix(ext, ".mp3") ||
			strings.HasSuffix(ext, ".mp4") || strings.HasSuffix(ext, ".woff2") {
			next.ServeHTTP(w, r)
			return
		}
		gz, err := gzip.NewWriterLevel(w, gzip.BestSpeed)
		if err != nil {
			next.ServeHTTP(w, r)
			return
		}
		defer gz.Close()
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Add("Vary", "Accept-Encoding")
		w.Header().Del("Content-Length")
		next.ServeHTTP(&gzipResponseWriter{ResponseWriter: w, gz: gz}, r)
	})
}
