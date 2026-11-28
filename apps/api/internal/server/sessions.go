package server

import (
	"net/http"
	"strings"
	"time"
)

func extractToken(r *http.Request) string {
	if c, err := r.Cookie("zaynora_token"); err == nil && c.Value != "" {
		return strings.TrimSpace(c.Value)
	}
	auth := r.Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
	}
	if q := r.URL.Query().Get("token"); q != "" {
		return strings.TrimSpace(q)
	}
	return ""
}

func currentUsername(r *http.Request) string {
	tok := extractToken(r)
	if tok == "" {
		return ""
	}
	now := time.Now()
	perfMu.RLock()
	if entry, ok := sessionTokCache[tok]; ok && now.Before(entry.expires) {
		perfMu.RUnlock()
		return entry.username
	}
	perfMu.RUnlock()

	var uname string
	if db.QueryRow("SELECT username FROM sessions WHERE token = ?", tok).Scan(&uname) != nil {
		return ""
	}
	perfMu.Lock()
	if len(sessionTokCache) > 5000 {
		sessionTokCache = make(map[string]cachedSessionEntry)
	}
	sessionTokCache[tok] = cachedSessionEntry{username: uname, expires: now.Add(30 * time.Second)}
	perfMu.Unlock()
	return uname
}

func isHTTPSRequest(r *http.Request) bool {
	if r == nil {
		return false
	}
	if r.TLS != nil || strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") {
		return true
	}
	return strings.Contains(strings.ToLower(r.Header.Get("CF-Visitor")), "\"https\"")
}

func createSession(w http.ResponseWriter, r *http.Request, username string) string {
	tok := generateToken()
	_, _ = db.Exec("INSERT INTO sessions (token, username) VALUES (?, ?)", tok, username)
	http.SetCookie(w, &http.Cookie{
		Name:     "zaynora_token",
		Value:    tok,
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   30 * 24 * 3600,
	})
	return tok
}
