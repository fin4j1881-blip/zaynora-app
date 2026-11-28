package server

import (
	"encoding/json"
	"net/http"
	"strconv"

	"wave/internal/model"
)

type BotVerifyRequest struct {
	ID              int    `json:"id"`
	BotPublicID     string `json:"bot_public_id"`
	BotUsername     string `json:"bot_username"`
	BotDisplayName  string `json:"bot_display_name,omitempty"`
	BotTag          string `json:"bot_tag,omitempty"`
	BotAvatarURL    string `json:"bot_avatar_url,omitempty"`
	OwnerUsername   string `json:"owner_username"`
	CommandsSummary string `json:"commands_summary"`
	TargetAudience  string `json:"target_audience"`
	Purpose         string `json:"purpose"`
	AgreedTerms     bool   `json:"agreed_terms"`
	Status          string `json:"status"`
	AdminNote       string `json:"admin_note"`
	CreatedAt       string `json:"created_at"`
	ReviewedAt      string `json:"reviewed_at,omitempty"`
}

func handleBotVerifyRequest(w http.ResponseWriter, r *http.Request, bot model.BotApp, me string) {
	if bot.OwnerUsername != me {
		writeErr(w, http.StatusForbidden, "Yalnızca bot sahibi doğrulama başvurusu yapabilir.")
		return
	}
	if r.Method == http.MethodGet {
		var vr BotVerifyRequest
		err := db.QueryRow(`SELECT id, bot_public_id, bot_username, owner_username, commands_summary, target_audience, purpose,
			agreed_terms, status, COALESCE(admin_note, ''), DATE_FORMAT(created_at, '%d.%m.%Y %H:%i'), COALESCE(DATE_FORMAT(reviewed_at, '%d.%m.%Y %H:%i'), '')
			FROM bot_verification_requests WHERE bot_public_id = ? ORDER BY id DESC LIMIT 1`, bot.PublicID).
			Scan(&vr.ID, &vr.BotPublicID, &vr.BotUsername, &vr.OwnerUsername, &vr.CommandsSummary, &vr.TargetAudience, &vr.Purpose,
				&vr.AgreedTerms, &vr.Status, &vr.AdminNote, &vr.CreatedAt, &vr.ReviewedAt)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{"is_verified": bot.IsVerified, "request": nil})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"is_verified": bot.IsVerified, "request": vr})
		return
	}
	if r.Method == http.MethodPost {
		if bot.IsVerified {
			writeErr(w, http.StatusBadRequest, "Bu bot zaten doğrulanmış durumda.")
			return
		}
		var pending int
		_ = db.QueryRow("SELECT COUNT(*) FROM bot_verification_requests WHERE bot_public_id = ? AND status = 'pending'", bot.PublicID).Scan(&pending)
		if pending > 0 {
			writeErr(w, http.StatusConflict, "Bu bot için zaten incelemede olan bir başvuru var.")
			return
		}
		var req struct {
			CommandsSummary string `json:"commands_summary"`
			TargetAudience  string `json:"target_audience"`
			Purpose         string `json:"purpose"`
			AgreedTerms     bool   `json:"agreed_terms"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz başvuru verisi.")
			return
		}
		if !req.AgreedTerms {
			writeErr(w, http.StatusBadRequest, "Geliştirici güvenlik ve yasal uyum sözleşmesini onaylamalısınız.")
			return
		}
		cmds := sanitizeTextInput(req.CommandsSummary, 1000)
		aud := sanitizeTextInput(req.TargetAudience, 400)
		purp := sanitizeTextInput(req.Purpose, 1200)
		if len([]rune(cmds)) < 10 || len([]rune(aud)) < 4 || len([]rune(purp)) < 10 {
			writeErr(w, http.StatusBadRequest, "Lütfen botun komutlarını, hedef kitlesini ve kullanım amacını açıklayıcı şekilde doldurun.")
			return
		}
		_, err := db.Exec(`INSERT INTO bot_verification_requests (bot_public_id, bot_username, owner_username, commands_summary, target_audience, purpose, agreed_terms, status)
			VALUES (?, ?, ?, ?, ?, ?, 1, 'pending')`, bot.PublicID, bot.BotUsername, me, cmds, aud, purp)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Doğrulama başvurusu kaydedilemedi.")
			return
		}
		writeJSON(w, http.StatusCreated, map[string]string{"status": "pending"})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleAdminBotVerifications(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && r.Method == http.MethodGet {
		rows, err := db.Query(`SELECT v.id, v.bot_public_id, v.bot_username, COALESCE(u.display_name, v.bot_username),
			COALESCE(CONCAT(NULLIF(b.bot_slug, ''), '#', b.discriminator), ''), COALESCE(u.avatar_url, ''),
			v.owner_username, v.commands_summary, v.target_audience, v.purpose, v.agreed_terms, v.status,
			COALESCE(v.admin_note, ''), DATE_FORMAT(v.created_at, '%d.%m.%Y %H:%i'), COALESCE(DATE_FORMAT(v.reviewed_at, '%d.%m.%Y %H:%i'), '')
			FROM bot_verification_requests v
			LEFT JOIN bots b ON b.public_id = v.bot_public_id
			LEFT JOIN users u ON u.username = v.bot_username
			ORDER BY FIELD(v.status, 'pending', 'approved', 'rejected'), v.id DESC`)
		if err != nil {
			writeJSON(w, http.StatusOK, []BotVerifyRequest{})
			return
		}
		defer rows.Close()
		out := []BotVerifyRequest{}
		for rows.Next() {
			var vr BotVerifyRequest
			if rows.Scan(&vr.ID, &vr.BotPublicID, &vr.BotUsername, &vr.BotDisplayName, &vr.BotTag, &vr.BotAvatarURL,
				&vr.OwnerUsername, &vr.CommandsSummary, &vr.TargetAudience, &vr.Purpose, &vr.AgreedTerms, &vr.Status,
				&vr.AdminNote, &vr.CreatedAt, &vr.ReviewedAt) == nil {
				out = append(out, vr)
			}
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if len(parts) == 3 && r.Method == http.MethodPost {
		reqID, _ := strconv.Atoi(parts[1])
		action := parts[2]
		var botPub, botUname string
		if db.QueryRow("SELECT bot_public_id, bot_username FROM bot_verification_requests WHERE id = ?", reqID).Scan(&botPub, &botUname) != nil {
			writeErr(w, http.StatusNotFound, "Başvuru bulunamadı.")
			return
		}
		var body struct {
			Note string `json:"note"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		note := sanitizeTextInput(body.Note, 280)
		if action == "approve" {
			_, _ = db.Exec("UPDATE bot_verification_requests SET status = 'approved', admin_note = ?, reviewed_at = NOW() WHERE id = ?", note, reqID)
			_, _ = db.Exec("UPDATE bots SET is_verified = 1, is_public = 1 WHERE public_id = ?", botPub)
			grantBadgeIfExists(botUname, "verified_bot")
			recordAdminLog("bot", "bot_verified_approved", "admin", botPub, "Bot doğrulandı ve rozet verildi | "+note)
			hub.Broadcast("users_changed", map[string]string{"username": botUname})
			writeJSON(w, http.StatusOK, map[string]string{"status": "approved"})
			return
		}
		if action == "reject" {
			_, _ = db.Exec("UPDATE bot_verification_requests SET status = 'rejected', admin_note = ?, reviewed_at = NOW() WHERE id = ?", note, reqID)
			writeJSON(w, http.StatusOK, map[string]string{"status": "rejected"})
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}
