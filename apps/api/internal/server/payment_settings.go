package server

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"

	"wave/internal/database"
)

// PaymentSettings controls which payment methods the store offers.
// Defaults come from the environment; admins can override them from the admin panel.
type PaymentSettings struct {
	CreditsEnabled bool `json:"credits_enabled"`
	ShopierEnabled bool `json:"shopier_enabled"`
	CreditsPerTL   int  `json:"credits_per_tl"`
}

func envBool(key string, def bool) bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch v {
	case "1", "true", "yes", "on", "evet":
		return true
	case "0", "false", "no", "off", "hayir", "hayır":
		return false
	}
	return def
}

func defaultPaymentSettings() PaymentSettings {
	rate, err := strconv.Atoi(strings.TrimSpace(os.Getenv("ZAYNORA_CREDITS_PER_TL")))
	if err != nil || rate < 1 {
		rate = 10
	}
	shopierURL := strings.TrimSpace(os.Getenv("ZAYNORA_SHOPIER_CHECKOUT_URL")) != ""
	return PaymentSettings{
		CreditsEnabled: envBool("ZAYNORA_PAYMENT_CREDITS", true),
		ShopierEnabled: envBool("ZAYNORA_PAYMENT_SHOPIER", shopierURL),
		CreditsPerTL:   rate,
	}
}

func getPaymentSettings() PaymentSettings {
	ps := defaultPaymentSettings()
	rows, err := db.Query("SELECT k, v FROM platform_settings WHERE k IN ('payment_credits', 'payment_shopier', 'credits_per_tl')")
	if err != nil {
		return ps
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) != nil {
			continue
		}
		switch k {
		case "payment_credits":
			ps.CreditsEnabled = v == "1"
		case "payment_shopier":
			ps.ShopierEnabled = v == "1"
		case "credits_per_tl":
			if n, err := strconv.Atoi(v); err == nil && n >= 1 {
				ps.CreditsPerTL = n
			}
		}
	}
	return ps
}

// creditPriceFor converts a TL price to credits (rounded up, at least 1 for paid items).
func creditPriceFor(priceTL float64, ps PaymentSettings) int {
	if priceTL <= 0 {
		return 0
	}
	return max(1, int(math.Ceil(priceTL*float64(ps.CreditsPerTL)-1e-9)))
}

func boolStr(b bool) string {
	if b {
		return "1"
	}
	return "0"
}

// handleAdminPaymentSettings serves GET/PUT /api/admin/payment-settings.
func handleAdminPaymentSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, getPaymentSettings())
	case http.MethodPut, http.MethodPatch, http.MethodPost:
		var req struct {
			CreditsEnabled *bool `json:"credits_enabled"`
			ShopierEnabled *bool `json:"shopier_enabled"`
			CreditsPerTL   *int  `json:"credits_per_tl"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz ödeme ayarı.")
			return
		}
		set := func(k, v string) {
			_, _ = db.Exec("INSERT INTO platform_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", k, v)
		}
		if req.CreditsEnabled != nil {
			set("payment_credits", boolStr(*req.CreditsEnabled))
		}
		if req.ShopierEnabled != nil {
			set("payment_shopier", boolStr(*req.ShopierEnabled))
		}
		if req.CreditsPerTL != nil {
			if *req.CreditsPerTL < 1 || *req.CreditsPerTL > 100000 {
				writeErr(w, http.StatusBadRequest, "1 TL karşılığı kredi 1 ile 100000 arasında olmalı.")
				return
			}
			set("credits_per_tl", strconv.Itoa(*req.CreditsPerTL))
		}
		ps := getPaymentSettings()
		recordAdminLog("store", "payment_settings_updated", "admin", "Ödeme Ayarları",
			fmt.Sprintf("Kredi: %v · Shopier: %v · 1 TL = %d kredi", ps.CreditsEnabled, ps.ShopierEnabled, ps.CreditsPerTL))
		hub.Broadcast("store_changed", map[string]string{"id": "payment_settings"})
		writeJSON(w, http.StatusOK, ps)
	default:
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
	}
}

// handleAdminGrantCredits serves POST /api/admin/credits: adds (or removes, if negative) credits.
func handleAdminGrantCredits(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Username string `json:"username"`
		Amount   int    `json:"amount"`
		Reason   string `json:"reason"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz kredi isteği.")
		return
	}
	uname := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(req.Username, "@")))
	if uname == "" || req.Amount == 0 || req.Amount > 100_000_000 || req.Amount < -100_000_000 {
		writeErr(w, http.StatusBadRequest, "Kullanıcı adı ve sıfırdan farklı bir miktar gerekli.")
		return
	}
	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Kredi güncellenemedi.")
		return
	}
	defer func() { _ = tx.Rollback() }()
	var before int
	if tx.QueryRow("SELECT credits FROM users WHERE username = ? AND COALESCE(is_bot, 0) = 0 FOR UPDATE", uname).Scan(&before) != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	balance := max(0, before+req.Amount)
	if _, err := tx.Exec("UPDATE users SET credits = ? WHERE username = ?", balance, uname); err != nil || tx.Commit() != nil {
		writeErr(w, http.StatusInternalServerError, "Kredi güncellenemedi.")
		return
	}
	delta := balance - before
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = "Yönetici kredi ayarı"
	}
	if delta != 0 {
		database.LogCredit(db, uname, delta, reason)
	}
	recordAdminLog("store", "credits_granted", "admin", "@"+uname, fmt.Sprintf("%+d kredi · %s", delta, reason))
	invalidateUsersCache()
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"username": uname, "credits": balance, "applied": delta})
}
