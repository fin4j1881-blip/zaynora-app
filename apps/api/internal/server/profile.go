package server

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"wave/internal/model"
)

func handleSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Ayarları kaydetmek için giriş yapmalısınız.")
		return
	}
	var req struct {
		DMPrivacy     string `json:"dm_privacy"`
		ShareActivity *bool  `json:"share_activity"`
		AutoOpenVideo *bool  `json:"auto_open_video"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz ayar verisi.")
		return
	}
	cur, err := fetchUserByUsername(uname)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	priv := cur.DMPrivacy
	if req.DMPrivacy != "" {
		if req.DMPrivacy != "everyone" && req.DMPrivacy != "friends" && req.DMPrivacy != "nobody" {
			writeErr(w, http.StatusBadRequest, "Geçersiz mesaj gizlilik seçeneği.")
			return
		}
		priv = req.DMPrivacy
	}
	shareAct := cur.ShareActivity
	if req.ShareActivity != nil {
		shareAct = *req.ShareActivity
	}
	autoVid := cur.AutoOpenVideo
	if req.AutoOpenVideo != nil {
		autoVid = *req.AutoOpenVideo
	}

	if !shareAct {
		_, _ = db.Exec(`UPDATE users SET dm_privacy=?, share_activity=?, auto_open_video=?,
			media_id='', media_title='', media_author='', media_thumb='', media_duration='',
			media_started_at=0, media_duration_sec=0, media_position_sec=0, media_is_paused=0, media_started_at_ms=0
			WHERE username=?`, priv, shareAct, autoVid, uname)
	} else {
		_, _ = db.Exec("UPDATE users SET dm_privacy=?, share_activity=?, auto_open_video=? WHERE username=?", priv, shareAct, autoVid, uname)
	}
	updated, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func handleProfileUpdate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		DisplayName          string `json:"display_name"`
		Bio                  string `json:"bio"`
		AvatarURL            string `json:"avatar_url"`
		AvatarColor          string `json:"avatar_color"`
		BannerURL            string `json:"banner_url"`
		AccentColor          string `json:"accent_color"`
		CardBgColor          string `json:"card_bg_color"`
		ActiveEffect         string `json:"active_effect"`
		ActiveAvatarDecor    string `json:"active_avatar_decor"`
		ActiveNameplate      string `json:"active_nameplate"`
		NameFont             string `json:"name_font"`
		NameGradient         string `json:"name_gradient"`
		ActiveGuildTagCommID *int   `json:"active_guild_tag_comm_id"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz profil verisi.")
		return
	}
	cur, err := fetchUserByUsername(uname)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	disp := strings.TrimSpace(req.DisplayName)
	if disp == "" {
		disp = cur.DisplayName
	}
	if len([]rune(disp)) > 24 {
		disp = string([]rune(disp)[:24])
	}
	bio := strings.TrimSpace(req.Bio)
	if len([]rune(bio)) > 180 {
		bio = string([]rune(bio)[:180])
	}
	avCol := strings.TrimSpace(req.AvatarColor)
	if avCol == "" {
		avCol = cur.AvatarColor
	}
	accCol := strings.TrimSpace(req.AccentColor)
	if accCol == "" {
		accCol = cur.AccentColor
	}
	activeEffect := strings.TrimSpace(req.ActiveEffect)
	if activeEffect == "" || activeEffect == "none" {
		activeEffect = "none"
	} else if ef, ok := model.FindEffect(activeEffect); !ok || ef.Category != "card" || !userCanUseEffect(cur, activeEffect) {
		writeErr(w, http.StatusForbidden, "Sahip olmadığınız bir kart efektini seçemezsiniz.")
		return
	}
	activeAvDecor := strings.TrimSpace(req.ActiveAvatarDecor)
	if activeAvDecor == "" || activeAvDecor == "none" {
		activeAvDecor = "none"
	} else if ef, ok := model.FindEffect(activeAvDecor); !ok || ef.Category != "avatar" || !userCanUseEffect(cur, activeAvDecor) {
		writeErr(w, http.StatusForbidden, "Sahip olmadığınız bir avatar süsünü seçemezsiniz.")
		return
	}
	activePlate := strings.TrimSpace(req.ActiveNameplate)
	if activePlate == "" {
		activePlate = cur.ActiveNameplate
	}
	if activePlate == "" || activePlate == "none" {
		activePlate = "none"
	} else if ef, ok := model.FindEffect(activePlate); !ok || ef.Category != "nameplate" || !userCanUseEffect(cur, activePlate) {
		writeErr(w, http.StatusForbidden, "Sahip olmadığınız bir isim plakasını seçemezsiniz.")
		return
	}
	nFont := strings.TrimSpace(req.NameFont)
	if nFont == "" {
		nFont = cur.NameFont
	}
	if !isValidNameFont(nFont) {
		nFont = "default"
	}
	nGrad := strings.TrimSpace(req.NameGradient)
	if nGrad == "" {
		nGrad = cur.NameGradient
	}
	if !isValidNameGradient(nGrad) {
		nGrad = "none"
	}
	isPrem := isUserActivePremium(uname)
	bannerURL := strings.TrimSpace(req.BannerURL)
	cardBg := strings.TrimSpace(req.CardBgColor)
	if !isValidCardBgColor(cardBg) {
		cardBg = cur.CardBgColor
	}
	if !isPrem {
		if activeEffect != "none" && activeEffect != cur.ActiveEffect {
			writeErr(w, http.StatusForbidden, "Kart efekti seçmek için ZAYNORA Premium gerekir.")
			return
		}
		if activeAvDecor != "none" && activeAvDecor != cur.ActiveAvatarDecor {
			writeErr(w, http.StatusForbidden, "Avatar süsü seçmek için ZAYNORA Premium gerekir.")
			return
		}
		if nFont != "default" && nFont != cur.NameFont {
			writeErr(w, http.StatusForbidden, "Özel isim fontu için ZAYNORA Premium gerekir.")
			return
		}
		if nGrad != "none" && nGrad != cur.NameGradient {
			writeErr(w, http.StatusForbidden, "İsim renk gradyanı için ZAYNORA Premium gerekir.")
			return
		}
		if strings.HasPrefix(bannerURL, "preset:") && bannerURL != cur.BannerURL {
			writeErr(w, http.StatusForbidden, "Hazır banner temaları için ZAYNORA Premium gerekir.")
			return
		}
		if cardBg != "" && cardBg != cur.CardBgColor {
			writeErr(w, http.StatusForbidden, "Özel profil kart rengi için ZAYNORA Premium gerekir.")
			return
		}
	}
	guildTagCID := cur.ActiveGuildTagCommID
	if req.ActiveGuildTagCommID != nil {
		guildTagCID = parseSafeGuildTagChoice(uname, *req.ActiveGuildTagCommID)
	}
	_, err = db.Exec(`UPDATE users SET display_name=?, bio=?, avatar_url=?, avatar_color=?, banner_url=?, accent_color=?, card_bg_color=?, active_effect=?, active_avatar_decor=?, active_nameplate=?, name_font=?, name_gradient=?, active_guild_tag_comm_id=? WHERE username=?`,
		disp, bio, strings.TrimSpace(req.AvatarURL), avCol, bannerURL, accCol, cardBg, activeEffect, activeAvDecor, activePlate, nFont, nGrad, guildTagCID, uname)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Profil güncellenemedi.")
		return
	}
	invalidateUsersCache()
	updated, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func handleRailLayout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		Layout json.RawMessage `json:"layout"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 16384)).Decode(&req) != nil || len(req.Layout) == 0 {
		writeErr(w, http.StatusBadRequest, "Geçersiz düzen verisi.")
		return
	}
	_, _ = db.Exec("UPDATE users SET rail_layout = ? WHERE username = ?", string(req.Layout), me)
	writeJSON(w, http.StatusOK, map[string]string{"status": "saved"})
}

var cardBgGradRe = regexp.MustCompile(`^grad:#[0-9a-fA-F]{6}:#[0-9a-fA-F]{6}$`)

var customGradRe = regexp.MustCompile(`^custom:#[0-9a-fA-F]{6}:#[0-9a-fA-F]{6}$`)

func isValidCardBgColor(val string) bool {
	if val == "" {
		return true
	}
	return hexColorRe.MatchString(val) || cardBgGradRe.MatchString(val)
}

func isValidNameFont(f string) bool {
	switch f {
	case "", "default", "jakarta", "bricolage", "mono", "serif", "orbitron", "script":
		return true
	}
	return false
}

func isValidNameGradient(g string) bool {
	if customGradRe.MatchString(g) {
		return true
	}
	switch g {
	case "", "none", "aurora", "sunset", "cyber", "crimson", "gold", "ocean", "sakura":
		return true
	}
	return false
}

func handleCustomStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		Text     string `json:"text"`
		Duration string `json:"duration"` // "never" | "24h" | "4h" | "1h"
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz durum verisi.")
		return
	}
	clean := sanitizeTextInput(strings.ReplaceAll(req.Text, "\n", " "), 90)
	if clean == "" {
		_, _ = db.Exec("UPDATE users SET custom_status = '', custom_status_expires_at = NULL WHERE username = ?", me)
	} else {
		var exp any = nil
		switch strings.ToLower(strings.TrimSpace(req.Duration)) {
		case "1h":
			exp = time.Now().Add(1 * time.Hour)
		case "4h":
			exp = time.Now().Add(4 * time.Hour)
		case "24h":
			exp = time.Now().Add(24 * time.Hour)
		default:
			exp = nil
		}
		_, _ = db.Exec("UPDATE users SET custom_status = ?, custom_status_expires_at = ? WHERE username = ?", clean, exp, me)
	}
	hub.Broadcast("users_changed", map[string]string{"username": me})
	u, _ := fetchUserByUsername(me)
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}
