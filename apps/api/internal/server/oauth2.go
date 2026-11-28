package server

import (
	"encoding/json"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"wave/internal/model"
)

func parseRedirectURIs(raw string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, line := range strings.Split(raw, "\n") {
		u := strings.TrimSpace(line)
		if u == "" || seen[u] {
			continue
		}
		if strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://") {
			seen[u] = true
			out = append(out, u)
			if len(out) >= 10 {
				break
			}
		}
	}
	return out
}

func joinRedirectURIs(uris []string) string {
	cleaned := parseRedirectURIs(strings.Join(uris, "\n"))
	return strings.Join(cleaned, "\n")
}

func serveOAuth2Page(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	absPublic, _ := filepath.Abs(webRootDir)
	http.ServeFile(w, r, filepath.Join(absPublic, "oauth2.html"))
}

func sanitizeOAuthScopes(raw string) []string {
	allowed := map[string]bool{"identify": true, "email": true}
	out := []string{}
	seen := map[string]bool{}
	for _, s := range strings.Fields(strings.ReplaceAll(raw, ",", " ")) {
		s = strings.ToLower(strings.TrimSpace(s))
		if allowed[s] && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	if len(out) == 0 {
		out = []string{"identify"}
	}
	return out
}

func isAllowedRedirectURI(bot model.BotApp, redirectURI string) bool {
	target := strings.TrimSpace(redirectURI)
	if target == "" {
		return false
	}
	for _, u := range bot.RedirectURIs {
		if u == target {
			return true
		}
	}
	return false
}

func handleOAuth2Info(w http.ResponseWriter, r *http.Request) {
	clientID := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("client_id")))
	redirectURI := strings.TrimSpace(r.URL.Query().Get("redirect_uri"))
	scopes := sanitizeOAuthScopes(r.URL.Query().Get("scope"))
	if clientID == "" {
		writeErr(w, http.StatusBadRequest, "client_id gerekli.")
		return
	}
	bot, err := fetchBotByPublicID(clientID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Uygulama bulunamadı.")
		return
	}
	if !isAllowedRedirectURI(bot, redirectURI) {
		writeErr(w, http.StatusBadRequest, "Geçersiz veya kayıtlı olmayan redirect_uri.")
		return
	}
	var mePtr *model.User
	if uname := currentUsername(r); uname != "" {
		if u, err := fetchUserByUsername(uname); err == nil {
			mePtr = &u
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"app": map[string]any{
			"public_id":         bot.PublicID,
			"display_name":      bot.DisplayName,
			"bot_tag":           bot.BotTag,
			"avatar_url":        bot.AvatarURL,
			"avatar_color":      bot.AvatarColor,
			"short_description": bot.ShortDescription,
			"owner_username":    bot.OwnerUsername,
		},
		"scopes":       scopes,
		"redirect_uri": redirectURI,
		"user":         mePtr,
	})
}

func handleOAuth2Authorize(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Yetkilendirme için önce ZAYNORA hesabınıza giriş yapın.")
		return
	}
	var req struct {
		ClientID    string `json:"client_id"`
		RedirectURI string `json:"redirect_uri"`
		Scope       string `json:"scope"`
		State       string `json:"state"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	bot, err := fetchBotByPublicID(strings.ToUpper(strings.TrimSpace(req.ClientID)))
	if err != nil {
		writeErr(w, http.StatusNotFound, "Uygulama bulunamadı.")
		return
	}
	if !isAllowedRedirectURI(bot, req.RedirectURI) {
		writeErr(w, http.StatusBadRequest, "Geçersiz redirect_uri.")
		return
	}
	scopes := sanitizeOAuthScopes(req.Scope)
	code := "snrc_" + generateToken()[:32]
	exp := time.Now().Add(5 * time.Minute)
	_, err = db.Exec("INSERT INTO oauth_codes (code, bot_public_id, username, scopes, redirect_uri, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
		code, bot.PublicID, me, strings.Join(scopes, " "), req.RedirectURI, exp)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Yetkilendirme kodu oluşturulamadı.")
		return
	}
	parsed, err := url.Parse(req.RedirectURI)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz yönlendirme URL'si.")
		return
	}
	q := parsed.Query()
	q.Set("code", code)
	if strings.TrimSpace(req.State) != "" {
		q.Set("state", strings.TrimSpace(req.State))
	}
	parsed.RawQuery = q.Encode()
	writeJSON(w, http.StatusOK, map[string]any{
		"code":         code,
		"redirect_url": parsed.String(),
	})
}

func handleOAuth2Token(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		ClientID    string `json:"client_id"`
		BotToken    string `json:"client_secret"`
		Code        string `json:"code"`
		RedirectURI string `json:"redirect_uri"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz token isteği.")
		return
	}
	clientID := strings.ToUpper(strings.TrimSpace(req.ClientID))
	code := strings.TrimSpace(req.Code)
	if clientID == "" || code == "" {
		writeErr(w, http.StatusBadRequest, "client_id ve code gereklidir.")
		return
	}
	var storedHash string
	if db.QueryRow("SELECT token_hash FROM bots WHERE public_id = ?", clientID).Scan(&storedHash) != nil {
		writeErr(w, http.StatusUnauthorized, "Geçersiz client_id.")
		return
	}
	if req.BotToken != "" && hashBotToken(strings.TrimSpace(req.BotToken)) != storedHash {
		writeErr(w, http.StatusUnauthorized, "Geçersiz client_secret (bot tokenı).")
		return
	}
	var botPub, uname, scopes, redir string
	var exp time.Time
	err := db.QueryRow("SELECT bot_public_id, username, scopes, redirect_uri, expires_at FROM oauth_codes WHERE code = ?", code).
		Scan(&botPub, &uname, &scopes, &redir, &exp)
	if err != nil || botPub != clientID || time.Now().After(exp) {
		writeErr(w, http.StatusBadRequest, "Yetkilendirme kodu geçersiz veya süresi dolmuş.")
		return
	}
	if req.RedirectURI != "" && req.RedirectURI != redir {
		writeErr(w, http.StatusBadRequest, "redirect_uri uyuşmuyor.")
		return
	}
	_, _ = db.Exec("DELETE FROM oauth_codes WHERE code = ?", code)
	accessTok := "snro_" + generateToken() + generateToken()[:16]
	tokExp := time.Now().Add(7 * 24 * time.Hour)
	_, err = db.Exec("INSERT INTO oauth_tokens (access_token, bot_public_id, username, scopes, expires_at) VALUES (?, ?, ?, ?, ?)",
		accessTok, botPub, uname, scopes, tokExp)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Erişim tokenı oluşturulamadı.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"access_token": accessTok,
		"token_type":   "Bearer",
		"expires_in":   7 * 24 * 3600,
		"scope":        scopes,
	})
}

func handleOAuth2Me(w http.ResponseWriter, r *http.Request) {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(auth, "Bearer ") {
		writeErr(w, http.StatusUnauthorized, "Bearer access_token gerekli.")
		return
	}
	tok := strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
	var uname, scopes string
	var exp time.Time
	if db.QueryRow("SELECT username, scopes, expires_at FROM oauth_tokens WHERE access_token = ?", tok).Scan(&uname, &scopes, &exp) != nil || time.Now().After(exp) {
		writeErr(w, http.StatusUnauthorized, "Erişim tokenı geçersiz veya süresi dolmuş.")
		return
	}
	u, err := fetchUserByUsername(uname)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	resp := map[string]any{
		"id":           u.PublicID,
		"username":     u.Username,
		"display_name": u.DisplayName,
		"avatar_url":   u.AvatarURL,
		"avatar_color": u.AvatarColor,
		"banner_url":   u.BannerURL,
		"bio":          u.Bio,
		"badges":       u.Badges,
	}
	for _, sc := range strings.Fields(scopes) {
		if sc == "email" {
			resp["email"] = u.Email
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

func handleMyOAuth2Apps(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/me/oauth2-apps"), "/")
	if r.Method == http.MethodGet && sub == "" {
		rows, err := db.Query(`SELECT b.public_id, COALESCE(u.display_name, b.bot_username), COALESCE(u.avatar_url, ''),
			COALESCE(u.avatar_color, '#5B76E8'), COALESCE(CONCAT(NULLIF(b.bot_slug, ''), '#', b.discriminator), ''),
			COALESCE(b.is_verified, 0), GROUP_CONCAT(DISTINCT t.scopes SEPARATOR ' '),
			DATE_FORMAT(MAX(t.created_at), '%d.%m.%Y %H:%i')
			FROM oauth_tokens t
			JOIN bots b ON b.public_id = t.bot_public_id
			LEFT JOIN users u ON u.username = b.bot_username
			WHERE t.username = ?
			GROUP BY b.public_id, u.display_name, u.avatar_url, u.avatar_color, b.bot_slug, b.discriminator, b.is_verified
			ORDER BY MAX(t.created_at) DESC`, me)
		if err != nil {
			writeJSON(w, http.StatusOK, []map[string]any{})
			return
		}
		defer rows.Close()
		out := []map[string]any{}
		for rows.Next() {
			var pub, name, av, col, tag, rawScopes, authAt string
			var ver bool
			if rows.Scan(&pub, &name, &av, &col, &tag, &ver, &rawScopes, &authAt) == nil {
				out = append(out, map[string]any{
					"bot_public_id": pub,
					"name":          name,
					"avatar_url":    av,
					"avatar_color":  col,
					"bot_tag":       tag,
					"is_verified":   ver,
					"scopes":        sanitizeOAuthScopes(rawScopes),
					"authorized_at": authAt,
				})
			}
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if r.Method == http.MethodDelete && sub != "" {
		pub := strings.ToUpper(strings.TrimSpace(sub))
		_, _ = db.Exec("DELETE FROM oauth_tokens WHERE username = ? AND bot_public_id = ?", me, pub)
		_, _ = db.Exec("DELETE FROM oauth_codes WHERE username = ? AND bot_public_id = ?", me, pub)
		writeJSON(w, http.StatusOK, map[string]string{"status": "revoked", "bot_public_id": pub})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}
