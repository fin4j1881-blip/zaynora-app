package server

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"wave/internal/database"
	"wave/internal/model"
)

var (
	mediaRewardMu sync.Mutex
	mediaRewardAt = make(map[string]time.Time)
)

func userOwnsEffect(u model.User, id string) bool {
	for _, oe := range u.OwnedEffects {
		if oe == id {
			return true
		}
	}
	return false
}

func handleStoreBuy(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Profil süsü almak için giriş yapmalısınız.")
		return
	}
	var req struct {
		EffectID string `json:"effect_id"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	ef, ok := model.FindEffect(req.EffectID)
	if !ok {
		writeErr(w, http.StatusNotFound, "Profil süsü bulunamadı.")
		return
	}
	u, err := fetchUserByUsername(uname)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	col := "active_effect"
	if ef.Category == "avatar" {
		col = "active_avatar_decor"
	} else if ef.Category == "nameplate" {
		col = "active_nameplate"
	}
	if userOwnsEffect(u, ef.ID) {
		_, _ = db.Exec("UPDATE users SET "+col+" = ? WHERE username = ?", ef.ID, uname)
		updated, _ := fetchUserByUsername(uname)
		hub.Broadcast("users_changed", map[string]string{"username": uname})
		writeJSON(w, http.StatusOK, map[string]any{"status": "equipped", "user": updated})
		return
	}
	ps := getPaymentSettings()
	if !ps.CreditsEnabled {
		writeErr(w, http.StatusBadRequest, "Kredi ile ödeme bu sunucuda kapalı.")
		return
	}
	item, found := getStoreItemByID(ef.ID)
	if !found || !item.IsActive {
		writeErr(w, http.StatusNotFound, "Profil süsü satışta değil.")
		return
	}
	cost := creditPriceFor(item.PriceTL, ps)
	newOwned := append(u.OwnedEffects, ef.ID)
	res, err := db.Exec("UPDATE users SET credits = credits - ?, owned_effects = ?, "+col+" = ? WHERE username = ? AND credits >= ?",
		cost, strings.Join(newOwned, ","), ef.ID, uname, cost)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Satın alma tamamlanamadı.")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeErr(w, http.StatusPaymentRequired, fmt.Sprintf("Yetersiz kredi (%d kredi gerekiyor).", cost))
		return
	}
	database.LogCredit(db, uname, -cost, "Profil Süsü: "+ef.Name)
	updated, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"status": "bought", "user": updated})
}

func handleStoreEquip(w http.ResponseWriter, r *http.Request) {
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
		EffectID string `json:"effect_id"`
		Category string `json:"category"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	efID := strings.TrimSpace(req.EffectID)
	if efID == "" || efID == "none" {
		if req.Category == "avatar" {
			_, _ = db.Exec("UPDATE users SET active_avatar_decor = 'none' WHERE username = ?", uname)
		} else if req.Category == "card" {
			_, _ = db.Exec("UPDATE users SET active_effect = 'none' WHERE username = ?", uname)
		} else if req.Category == "nameplate" {
			_, _ = db.Exec("UPDATE users SET active_nameplate = 'none' WHERE username = ?", uname)
		} else {
			_, _ = db.Exec("UPDATE users SET active_effect = 'none', active_avatar_decor = 'none', active_nameplate = 'none' WHERE username = ?", uname)
		}
		u, _ := fetchUserByUsername(uname)
		hub.Broadcast("users_changed", map[string]string{"username": uname})
		writeJSON(w, http.StatusOK, map[string]any{"user": u})
		return
	}
	ef, ok := model.FindEffect(efID)
	if !ok {
		writeErr(w, http.StatusNotFound, "Profil süsü bulunamadı.")
		return
	}
	u, err := fetchUserByUsername(uname)
	if err != nil || !userCanUseEffect(u, efID) {
		writeErr(w, http.StatusForbidden, "Önce bu profil süsünü satın almalısınız.")
		return
	}
	col := "active_effect"
	if ef.Category == "avatar" {
		col = "active_avatar_decor"
	} else if ef.Category == "nameplate" {
		col = "active_nameplate"
	}
	_, _ = db.Exec("UPDATE users SET "+col+" = ? WHERE username = ?", efID, uname)
	updated, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func handleCreditsDaily(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var last sql.NullTime
	_ = db.QueryRow("SELECT last_daily_bonus FROM users WHERE username = ?", uname).Scan(&last)
	if last.Valid && time.Since(last.Time) < 24*time.Hour {
		writeErr(w, http.StatusTooManyRequests, "Günlük kredini bugün zaten aldın.")
		return
	}
	_, _ = db.Exec("UPDATE users SET credits = credits + 150, last_daily_bonus = NOW() WHERE username = ?", uname)
	database.LogCredit(db, uname, 150, "Günlük giriş ödülü")
	u, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"user": u, "added": 150})
}

func handleCreditsLogs(w http.ResponseWriter, r *http.Request) {
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	rows, err := db.Query("SELECT id, username, amount, reason, DATE_FORMAT(created_at, '%d.%m %H:%i') FROM credit_logs WHERE username = ? ORDER BY id DESC LIMIT 20", uname)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer rows.Close()
	var logs []model.CreditLog
	for rows.Next() {
		var l model.CreditLog
		if rows.Scan(&l.ID, &l.Username, &l.Amount, &l.Reason, &l.CreatedAt) == nil {
			logs = append(logs, l)
		}
	}
	if logs == nil {
		logs = []model.CreditLog{}
	}
	writeJSON(w, http.StatusOK, logs)
}
