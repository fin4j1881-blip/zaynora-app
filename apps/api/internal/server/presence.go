package server

import (
	"encoding/json"
	"net/http"

	"wave/internal/model"
)

func restoreActiveStatus(u *model.User) {
	if u == nil || u.Status != "offline" || u.PreferredStatus == "offline" {
		return
	}
	next := "online"
	if u.PreferredStatus == "dnd" {
		next = "dnd"
	}
	_, _ = db.Exec("UPDATE users SET status = ? WHERE username = ?", next, u.Username)
	u.Status = next
	hub.Broadcast("users_changed", map[string]string{"username": u.Username})
}

func handlePresenceStatus(w http.ResponseWriter, r *http.Request) {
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
		Status string `json:"status"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || !model.IsValidStatus(req.Status) {
		writeErr(w, http.StatusBadRequest, "Geçersiz durum modu.")
		return
	}
	if req.Status == "offline" {
		_, _ = db.Exec(`UPDATE users SET status='offline', preferred_status='offline',
			media_id='', media_title='', media_author='', media_thumb='', media_duration='',
			media_started_at=0, media_duration_sec=0, media_position_sec=0, media_is_paused=0, media_started_at_ms=0
			WHERE username=?`, uname)
	} else {
		_, _ = db.Exec("UPDATE users SET status = ?, preferred_status = ? WHERE username = ?", req.Status, req.Status, uname)
	}
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	u, _ := fetchUserByUsername(uname)
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}

func handlePresenceOffline(w http.ResponseWriter, r *http.Request) {
	uname := currentUsername(r)
	if uname == "" {
		var req struct {
			Token string `json:"token"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if req.Token != "" {
			_ = db.QueryRow("SELECT username FROM sessions WHERE token = ?", req.Token).Scan(&uname)
		}
	}
	if uname != "" {
		hub.ForceOffline(uname)
	}
	w.WriteHeader(http.StatusOK)
}
