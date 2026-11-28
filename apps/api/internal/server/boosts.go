package server

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"wave/internal/database"
	"wave/internal/model"
)

const (
	boostCostCredits  = 250
	boostCooldownSecs = 60
)

func fetchUserBoosts(username string) []model.UserBoost {
	out := []model.UserBoost{}
	rows, err := db.Query(`SELECT ub.id, ub.username, ub.community_id,
		COALESCE(c.public_id, ''), COALESCE(c.name, ''), COALESCE(c.icon_color, '#5B76E8'), COALESCE(c.icon_url, ''),
		DATE_FORMAT(ub.purchased_at, '%d.%m.%Y %H:%i'),
		COALESCE(DATE_FORMAT(ub.last_moved_at, '%d.%m.%Y %H:%i'), ''),
		IF(ub.last_moved_at IS NULL, 0, GREATEST(0, ? - TIMESTAMPDIFF(SECOND, ub.last_moved_at, NOW())))
		FROM user_boosts ub
		LEFT JOIN communities c ON c.id = ub.community_id
		WHERE ub.username = ?
		ORDER BY ub.community_id DESC, ub.id DESC`, boostCooldownSecs, username)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var b model.UserBoost
		if rows.Scan(&b.ID, &b.Username, &b.CommunityID, &b.CommunityPublicID, &b.CommunityName,
			&b.CommunityIconColor, &b.CommunityIconURL, &b.PurchasedAt, &b.LastMovedAt, &b.CooldownRemainingSec) == nil {
			out = append(out, b)
		}
	}
	return out
}

func boostSlotCooldown(boostID int, username string) (commID int, remainingSec int, err error) {
	var rem sql.NullInt64
	err = db.QueryRow(`SELECT community_id, IF(last_moved_at IS NULL, 0, GREATEST(0, ? - TIMESTAMPDIFF(SECOND, last_moved_at, NOW())))
		FROM user_boosts WHERE id = ? AND username = ?`, boostCooldownSecs, boostID, username).Scan(&commID, &rem)
	if rem.Valid {
		remainingSec = int(rem.Int64)
	}
	return commID, remainingSec, err
}

func notifyBoostMove(commID int, pubID, actor, action, note, sysText string) {
	writeAuditLog(commID, actor, action, pubID, note)
	if sysText != "" {
		var boostCh int
		_ = db.QueryRow("SELECT boost_channel_id FROM communities WHERE id = ?", commID).Scan(&boostCh)
		if boostCh > 0 {
			postCommunitySystemMessage(commID, boostCh, sysText)
		}
	}
	hub.BroadcastToCommunity(commID, "community_changed", map[string]string{"public_id": pubID})
}

func handleBoostsRoot(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me, ok := isHumanSessionUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Takviyeleri görmek için giriş yapmalısınız.")
		return
	}
	boosts := fetchUserBoosts(me)
	idle := 0
	for _, b := range boosts {
		if b.CommunityID == 0 {
			idle++
		}
	}
	boostItem, _ := getStoreItemByID("server_boost")
	boostPriceTL := boostItem.PriceTL
	if boostPriceTL <= 0 {
		boostPriceTL = 29.99
	}
	mine, _ := fetchCommunitiesForUser(me)
	writeJSON(w, http.StatusOK, map[string]any{
		"boosts":        boosts,
		"idle_count":    idle,
		"total_count":   len(boosts),
		"price_tl":      boostPriceTL,
		"is_admin_demo": requireAdmin(r),
		"cooldown_sec":  boostCooldownSecs,
		"communities":   mine,
	})
}

func handleBoostsSubroute(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me, ok := isHumanSessionUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Takviye işlemi için giriş yapmalısınız.")
		return
	}
	p := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/boosts/"), "/")
	parts := strings.Split(p, "/")

	if len(parts) == 1 && parts[0] == "buy" {
		var req struct {
			CommunityPublicID string `json:"community_public_id"`
			Quantity          int    `json:"quantity"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		qty := req.Quantity
		if qty < 1 {
			qty = 1
		}
		if qty > 21 {
			qty = 21
		}
		totalCost := boostCostCredits * qty
		targetPub := strings.ToUpper(strings.TrimSpace(req.CommunityPublicID))
		var targetComm model.Community
		if targetPub != "" {
			var errC error
			targetComm, errC = fetchCommunityByPublicID(targetPub, me)
			if errC != nil || !targetComm.IsMember {
				writeErr(w, http.StatusForbidden, "Yalnızca üye olduğunuz topluluğa takviye basabilirsiniz.")
				return
			}
		}

		tx, err := db.Begin()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Takviye başlatılamadı.")
			return
		}
		res, err := tx.Exec("UPDATE users SET credits = credits - ? WHERE username = ? AND credits >= ?", totalCost, me, totalCost)
		if err != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Bakiye güncellenemedi.")
			return
		}
		if aff, _ := res.RowsAffected(); aff == 0 {
			_ = tx.Rollback()
			writeErr(w, http.StatusBadRequest, fmt.Sprintf("Yetersiz kredi! %d Takviye için %d Kredi gerekir.", qty, totalCost))
			return
		}
		for i := 0; i < qty; i++ {
			if targetComm.ID > 0 {
				_, _ = tx.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, ?, NOW())", me, targetComm.ID)
			} else {
				_, _ = tx.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, 0, NULL)", me)
			}
		}
		if targetComm.ID > 0 {
			_, _ = tx.Exec("INSERT INTO community_boosts (community_id, username, amount) VALUES (?, ?, ?)", targetComm.ID, me, qty)
			_, _ = tx.Exec("UPDATE communities SET boost_count = boost_count + ? WHERE id = ?", qty, targetComm.ID)
		}
		if err := tx.Commit(); err != nil {
			writeErr(w, http.StatusInternalServerError, "Takviye kaydedilemedi.")
			return
		}
		reason := fmt.Sprintf("%dx Takviye satın alımı (Envanter)", qty)
		if targetComm.ID > 0 {
			reason = fmt.Sprintf("%dx Topluluk takviyesi: %s", qty, targetComm.Name)
			u, _ := fetchUserByUsername(me)
			notifyBoostMove(targetComm.ID, targetComm.PublicID, me, "boost_add", fmt.Sprintf("+%d Takviye", qty),
				fmt.Sprintf("%s sunucuya +%d takviye yaptı!", u.DisplayName, qty))
		}
		database.LogCredit(db, me, -totalCost, reason)
		grantBadgeIfExists(me, "server_booster")
		grantBadgeIfExists(me, "booster")
		hub.Broadcast("users_changed", map[string]string{"username": me})
		u, _ := fetchUserByUsername(me)
		writeJSON(w, http.StatusCreated, map[string]any{"boosts": fetchUserBoosts(me), "credits": u.Credits})
		return
	}

	if len(parts) == 2 {
		boostID, _ := strconv.Atoi(parts[0])
		action := parts[1]
		curCommID, remSec, err := boostSlotCooldown(boostID, me)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Takviye bulunamadı.")
			return
		}
		if remSec > 0 {
			writeJSON(w, http.StatusTooManyRequests, map[string]any{
				"error":           fmt.Sprintf("Takviye değişikliği için bekleme süresi dolmadı (%d sn kaldı).", remSec),
				"retry_after_sec": remSec,
			})
			return
		}

		if action == "revoke" {
			if curCommID == 0 {
				writeErr(w, http.StatusBadRequest, "Bu takviye zaten boşta.")
				return
			}
			var oldPub string
			_ = db.QueryRow("SELECT public_id FROM communities WHERE id = ?", curCommID).Scan(&oldPub)
			tx, err := db.Begin()
			if err != nil {
				writeErr(w, http.StatusInternalServerError, "İşlem başlatılamadı.")
				return
			}
			_, _ = tx.Exec("UPDATE user_boosts SET community_id = 0, last_moved_at = NOW() WHERE id = ? AND username = ?", boostID, me)
			_, _ = tx.Exec("UPDATE communities SET boost_count = GREATEST(0, boost_count - 1) WHERE id = ?", curCommID)
			if err := tx.Commit(); err != nil {
				writeErr(w, http.StatusInternalServerError, "Takviye geri çekilemedi.")
				return
			}
			notifyBoostMove(curCommID, oldPub, me, "boost_revoke", "Takviye geri çekildi", "")
			writeJSON(w, http.StatusOK, map[string]any{"boosts": fetchUserBoosts(me)})
			return
		}

		if action == "assign" {
			var req struct {
				CommunityPublicID string `json:"community_public_id"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			targetPub := strings.ToUpper(strings.TrimSpace(req.CommunityPublicID))
			targetComm, errC := fetchCommunityByPublicID(targetPub, me)
			if errC != nil || !targetComm.IsMember {
				writeErr(w, http.StatusForbidden, "Yalnızca üye olduğunuz bir topluluğa takviye aktarabilirsiniz.")
				return
			}
			if targetComm.ID == curCommID {
				writeErr(w, http.StatusBadRequest, "Takviye zaten seçili toplulukta aktif.")
				return
			}
			var oldPub string
			if curCommID > 0 {
				_ = db.QueryRow("SELECT public_id FROM communities WHERE id = ?", curCommID).Scan(&oldPub)
			}
			tx, err := db.Begin()
			if err != nil {
				writeErr(w, http.StatusInternalServerError, "Aktarma başlatılamadı.")
				return
			}
			_, _ = tx.Exec("UPDATE user_boosts SET community_id = ?, last_moved_at = NOW() WHERE id = ? AND username = ?", targetComm.ID, boostID, me)
			if curCommID > 0 {
				_, _ = tx.Exec("UPDATE communities SET boost_count = GREATEST(0, boost_count - 1) WHERE id = ?", curCommID)
			}
			_, _ = tx.Exec("UPDATE communities SET boost_count = boost_count + 1 WHERE id = ?", targetComm.ID)
			if err := tx.Commit(); err != nil {
				writeErr(w, http.StatusInternalServerError, "Takviye aktarılamadı.")
				return
			}
			u, _ := fetchUserByUsername(me)
			if curCommID > 0 {
				notifyBoostMove(curCommID, oldPub, me, "boost_revoke", "Başka sunucuya aktarıldı", "")
			}
			notifyBoostMove(targetComm.ID, targetComm.PublicID, me, "boost_add", "+1 Takviye (Aktarıldı)",
				fmt.Sprintf("⚡ %s bu sunucuya 1 takviye aktardı!", u.DisplayName))
			grantBadgeIfExists(me, "server_booster")
			grantBadgeIfExists(me, "booster")
			hub.Broadcast("users_changed", map[string]string{"username": me})
			writeJSON(w, http.StatusOK, map[string]any{"boosts": fetchUserBoosts(me)})
			return
		}
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen takviye uç noktası.")
}
