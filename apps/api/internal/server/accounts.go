package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"wave/internal/credentials"
)

func handleChangeUsername(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	oldName := currentUsername(r)
	if oldName == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		Username string `json:"username"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	newName := strings.ToLower(strings.TrimSpace(req.Username))
	if !englishUserRegexp.MatchString(newName) {
		writeErr(w, http.StatusBadRequest, "Kullanıcı adı yalnızca İngilizce harfler (a-z), rakam, nokta ve alt çizgi içerebilir (3-20 karakter).")
		return
	}
	if newName == oldName {
		writeErr(w, http.StatusBadRequest, "Yeni kullanıcı adı mevcut adınızla aynı.")
		return
	}
	var exists int
	if db.QueryRow("SELECT COUNT(*) FROM users WHERE username = ?", newName).Scan(&exists) == nil && exists > 0 {
		writeErr(w, http.StatusConflict, "Bu kullanıcı adı zaten alınmış.")
		return
	}

	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "İşlem başlatılamadı.")
		return
	}
	queries := []string{
		"UPDATE users SET username = ? WHERE username = ?",
		"UPDATE sessions SET username = ? WHERE username = ?",
		"UPDATE messages SET sender = ? WHERE sender = ?",
		"UPDATE messages SET receiver = ? WHERE receiver = ?",
		"UPDATE rooms SET host_username = ? WHERE host_username = ?",
		"UPDATE room_messages SET sender = ? WHERE sender = ?",
		"UPDATE room_queue SET added_by = ? WHERE added_by = ?",
		"UPDATE friendships SET requester = ? WHERE requester = ?",
		"UPDATE friendships SET addressee = ? WHERE addressee = ?",
		"UPDATE user_blocks SET blocker = ? WHERE blocker = ?",
		"UPDATE user_blocks SET blocked = ? WHERE blocked = ?",
		"UPDATE credit_logs SET username = ? WHERE username = ?",
		"UPDATE room_kicks SET username = ? WHERE username = ?",
		"UPDATE playlists SET owner_username = ? WHERE owner_username = ?",
		"UPDATE saved_playlists SET username = ? WHERE username = ?",
		"UPDATE communities SET owner_username = ? WHERE owner_username = ?",
		"UPDATE community_members SET username = ? WHERE username = ?",
		"UPDATE community_member_roles SET username = ? WHERE username = ?",
		"UPDATE community_bans SET username = ? WHERE username = ?",
		"UPDATE community_messages SET sender = ? WHERE sender = ?",
		"UPDATE bots SET owner_username = ? WHERE owner_username = ?",
		"UPDATE user_boosts SET username = ? WHERE username = ?",
		"UPDATE user_badges SET username = ? WHERE username = ?",
		"UPDATE dm_threads SET owner_username = ? WHERE owner_username = ?",
		"UPDATE dm_threads SET peer_username = ? WHERE peer_username = ?",
	}
	for _, q := range queries {
		if _, err := tx.Exec(q, newName, oldName); err != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Kullanıcı adı güncellenemedi.")
			return
		}
	}
	if err := tx.Commit(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Kullanıcı adı kaydedilemedi.")
		return
	}

	hub.RenameUser(oldName, newName)
	updated, _ := fetchUserByUsername(newName)
	hub.Broadcast("users_changed", map[string]string{"username": newName})
	hub.Broadcast("rooms_changed", nil)
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func handleDeleteAccount(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost && r.Method != http.MethodDelete {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.Password == "" {
		writeErr(w, http.StatusBadRequest, "Onay için mevcut şifrenizi girmelisiniz.")
		return
	}
	var dbHash string
	if err := db.QueryRow("SELECT password_hash FROM users WHERE username = ?", me).Scan(&dbHash); err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	if !credentials.VerifyPassword(req.Password, dbHash) {
		writeErr(w, http.StatusUnauthorized, "Şifreniz hatalı.")
		return
	}

	var ownedBotNames []string
	if brows, err := db.Query("SELECT bot_username FROM bots WHERE owner_username = ?", me); err == nil {
		for brows.Next() {
			var bn string
			if brows.Scan(&bn) == nil {
				ownedBotNames = append(ownedBotNames, bn)
			}
		}
		brows.Close()
	}
	for _, bn := range ownedBotNames {
		if botGW != nil {
			botGW.KickBot(bn)
		}
	}

	uploadPaths := collectUserUploadPaths(me, ownedBotNames)
	hub.ForceOffline(me)

	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Hesap silme işlemi başlatılamadı.")
		return
	}
	cleanupExtraAccountRows(tx, me, ownedBotNames)
	singleArgQueries := []string{
		"DELETE FROM bots WHERE owner_username = ?",
		"DELETE FROM community_channel_overwrites WHERE channel_id IN (SELECT id FROM community_channels WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?))",
		"DELETE FROM community_member_roles WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_roles WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_categories WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_messages WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_channels WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_bans WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_members WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM communities WHERE owner_username = ?",
		"DELETE FROM playlist_tracks WHERE playlist_id IN (SELECT id FROM playlists WHERE owner_username = ?)",
		"DELETE FROM saved_playlists WHERE playlist_id IN (SELECT id FROM playlists WHERE owner_username = ?)",
		"DELETE FROM playlists WHERE owner_username = ?",
		"DELETE FROM room_queue WHERE room_id IN (SELECT id FROM rooms WHERE host_username = ?)",
		"DELETE FROM room_messages WHERE room_id IN (SELECT id FROM rooms WHERE host_username = ?)",
		"DELETE FROM room_kicks WHERE room_id IN (SELECT id FROM rooms WHERE host_username = ?)",
		"DELETE FROM rooms WHERE host_username = ?",
		"DELETE FROM community_member_roles WHERE username = ?",
		"DELETE FROM community_messages WHERE sender = ?",
		"DELETE FROM community_members WHERE username = ?",
		"DELETE FROM community_bans WHERE username = ?",
		"DELETE FROM saved_playlists WHERE username = ?",
		"DELETE FROM room_messages WHERE sender = ?",
		"DELETE FROM room_queue WHERE added_by = ?",
		"DELETE FROM room_kicks WHERE username = ?",
		"DELETE FROM credit_logs WHERE username = ?",
		"DELETE FROM user_boosts WHERE username = ?",
		"DELETE FROM user_badges WHERE username = ?",
		"DELETE FROM sessions WHERE username = ?",
		"DELETE FROM users WHERE username = ?",
	}
	for _, q := range singleArgQueries {
		if _, err := tx.Exec(q, me); err != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Hesap verileri temizlenemedi.")
			return
		}
	}
	twoArgQueries := []string{
		"DELETE FROM messages WHERE sender = ? OR receiver = ?",
		"DELETE FROM dm_threads WHERE owner_username = ? OR peer_username = ?",
		"DELETE FROM friendships WHERE requester = ? OR addressee = ?",
		"DELETE FROM user_blocks WHERE blocker = ? OR blocked = ?",
	}
	for _, q := range twoArgQueries {
		if _, err := tx.Exec(q, me, me); err != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Sosyal veriler temizlenemedi.")
			return
		}
	}
	if err := tx.Commit(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Hesap silinemedi.")
		return
	}
	removeUploadFiles(uploadPaths)

	http.SetCookie(w, &http.Cookie{Name: "zaynora_token", Value: "", Path: "/", HttpOnly: true, Secure: isHTTPSRequest(r), MaxAge: -1})
	hub.Broadcast("users_changed", map[string]string{"username": me})
	hub.Broadcast("rooms_changed", nil)
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func cleanupExtraAccountRows(tx *sql.Tx, me string, ownedBotNames []string) {
	for _, bn := range ownedBotNames {
		_, _ = tx.Exec("DELETE FROM bot_slash_commands WHERE bot_username = ?", bn)
		_, _ = tx.Exec("DELETE FROM bot_verification_requests WHERE bot_username = ?", bn)
		_, _ = tx.Exec("DELETE FROM user_badges WHERE username = ?", bn)
		_, _ = tx.Exec("DELETE FROM community_member_roles WHERE username = ?", bn)
		_, _ = tx.Exec("DELETE FROM community_members WHERE username = ?", bn)
		_, _ = tx.Exec("DELETE FROM community_messages WHERE sender = ?", bn)
		_, _ = tx.Exec("DELETE FROM users WHERE username = ?", bn)
	}
	bestEffort := []string{
		"DELETE FROM bot_verification_requests WHERE owner_username = ?",
		"DELETE FROM community_category_overwrites WHERE category_id IN (SELECT id FROM community_categories WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?))",
		"DELETE FROM community_emojis WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_audit_logs WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_discover_apps WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_boosts WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_mutes WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM user_mentions WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)",
		"DELETE FROM community_mutes WHERE username = ?",
		"DELETE FROM user_mentions WHERE username = ?",
		"DELETE FROM community_boosts WHERE username = ?",
		"DELETE FROM oauth_codes WHERE username = ?",
		"DELETE FROM oauth_tokens WHERE username = ?",
	}
	for _, q := range bestEffort {
		_, _ = tx.Exec(q, me)
	}
}

func collectUserUploadPaths(username string, ownedBotNames []string) []string {
	seen := map[string]bool{}
	add := func(u string) {
		u = strings.TrimSpace(u)
		if strings.HasPrefix(u, "/uploads/") {
			seen[u] = true
		}
	}
	scanCol := func(q string, args ...any) {
		rows, err := db.Query(q, args...)
		if err != nil {
			return
		}
		defer rows.Close()
		for rows.Next() {
			var s string
			if rows.Scan(&s) == nil {
				add(s)
			}
		}
	}
	scanCol("SELECT avatar_url FROM users WHERE username = ?", username)
	scanCol("SELECT banner_url FROM users WHERE username = ?", username)
	scanCol("SELECT attachment_url FROM messages WHERE sender = ? OR receiver = ?", username, username)
	scanCol("SELECT attachment_url FROM community_messages WHERE sender = ?", username)
	scanCol("SELECT icon_url FROM communities WHERE owner_username = ?", username)
	scanCol("SELECT banner_url FROM communities WHERE owner_username = ?", username)
	scanCol("SELECT image_url FROM community_emojis WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)", username)
	scanCol("SELECT attachment_url FROM community_messages WHERE community_id IN (SELECT id FROM communities WHERE owner_username = ?)", username)
	scanCol("SELECT cover_url FROM playlists WHERE owner_username = ?", username)
	for _, bn := range ownedBotNames {
		scanCol("SELECT avatar_url FROM users WHERE username = ?", bn)
		scanCol("SELECT banner_url FROM users WHERE username = ?", bn)
		scanCol("SELECT attachment_url FROM community_messages WHERE sender = ?", bn)
	}
	out := make([]string, 0, len(seen))
	for k := range seen {
		out = append(out, k)
	}
	return out
}

func removeUploadFiles(paths []string) {
	absUploads, err := filepath.Abs(uploadsRootDir)
	if err != nil {
		return
	}
	for _, p := range paths {
		if !strings.HasPrefix(p, "/uploads/") {
			continue
		}
		base := filepath.Base(strings.TrimPrefix(p, "/uploads/"))
		if base == "" || base == "." || base == ".." {
			continue
		}
		full := filepath.Join(absUploads, base)
		if strings.HasPrefix(full, absUploads) {
			_ = os.Remove(full)
		}
	}
}
