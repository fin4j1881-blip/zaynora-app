package server

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/model"
	"wave/internal/textutil"
)

// POST /api/bot/v2/channels/{channel_id}/messages/bulk-delete
func handleBotBulkDeleteMessages(w http.ResponseWriter, r *http.Request, bot model.BotApp, chID int) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	comm, kind, code, errMsg := resolveBotChannelCommunity(chID, bot)
	if errMsg != "" {
		writeErr(w, code, errMsg)
		return
	}
	if kind != "text" {
		writeErr(w, http.StatusBadRequest, "Toplu silme yalnızca metin kanallarında kullanılabilir.")
		return
	}
	if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermManageMessages) {
		writeErr(w, http.StatusForbidden, "Botun bu kanalda 'Mesajları Yönet' (MANAGE_MESSAGES) yetkisi yok.")
		return
	}
	var req struct {
		MessageIDs []int `json:"message_ids"`
		Limit      int   `json:"limit"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz toplu silme isteği.")
		return
	}

	targetIDs := make([]int, 0, 100)
	if len(req.MessageIDs) > 0 {
		for _, id := range req.MessageIDs {
			if id > 0 && len(targetIDs) < 100 {
				targetIDs = append(targetIDs, id)
			}
		}
	} else {
		lim := req.Limit
		if lim < 1 {
			lim = 10
		}
		if lim > 100 {
			lim = 100
		}
		if rows, err := db.Query("SELECT id FROM community_messages WHERE channel_id = ? AND community_id = ? ORDER BY id DESC LIMIT ?", chID, comm.ID, lim); err == nil {
			for rows.Next() {
				var id int
				if rows.Scan(&id) == nil {
					targetIDs = append(targetIDs, id)
				}
			}
			rows.Close()
		}
	}

	deleted := make([]int, 0, len(targetIDs))
	for _, mid := range targetIDs {
		res, err := db.Exec("DELETE FROM community_messages WHERE id = ? AND channel_id = ? AND community_id = ?", mid, chID, comm.ID)
		if err == nil {
			if aff, _ := res.RowsAffected(); aff > 0 {
				deleted = append(deleted, mid)
				hub.BroadcastToCommunity(comm.ID, "community_msg_deleted", map[string]any{"community_id": comm.ID, "channel_id": chID, "id": mid})
				if botGW != nil {
					botGW.DispatchCommunityEvent(comm.ID, chID, "MESSAGE_DELETE", map[string]any{"guild_id": comm.PublicID, "community_id": comm.ID, "channel_id": chID, "id": mid})
				}
			}
		}
	}
	if len(deleted) > 0 {
		writeAuditLog(comm.ID, bot.BotUsername, "messages_bulk_delete", strconv.Itoa(len(deleted))+" mesaj", "Bot API v2")
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "deleted_count": len(deleted), "deleted_ids": deleted})
}

// GET/PUT/DELETE /api/bot/v2/channels/{channel_id}/permissions[/{role_id_or_username}]
func handleBotChannelPermissions(w http.ResponseWriter, r *http.Request, bot model.BotApp, chID int, target string) {
	comm, _, code, errMsg := resolveBotChannelCommunity(chID, bot)
	if errMsg != "" {
		writeErr(w, code, errMsg)
		return
	}
	if target == "" && r.Method == http.MethodGet {
		if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels) {
			writeErr(w, http.StatusForbidden, "Botun bu kanala erişim izni yok.")
			return
		}
		roleOws := []map[string]any{}
		if rows, err := db.Query("SELECT role_id, allow_bits, deny_bits FROM community_channel_overwrites WHERE channel_id = ?", chID); err == nil {
			for rows.Next() {
				var rid int
				var allow, deny int64
				if rows.Scan(&rid, &allow, &deny) == nil {
					roleOws = append(roleOws, map[string]any{"role_id": rid, "allow": allow, "deny": deny})
				}
			}
			rows.Close()
		}
		userOws := []map[string]any{}
		if rows, err := db.Query("SELECT username, allow_bits, deny_bits FROM community_channel_user_overwrites WHERE channel_id = ?", chID); err == nil {
			for rows.Next() {
				var un string
				var allow, deny int64
				if rows.Scan(&un, &allow, &deny) == nil {
					userOws = append(userOws, map[string]any{"username": un, "allow": allow, "deny": deny})
				}
			}
			rows.Close()
		}
		writeJSON(w, http.StatusOK, map[string]any{"channel_id": chID, "role_overwrites": roleOws, "user_overwrites": userOws})
		return
	}

	if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kanal izinlerini düzenlemek için 'Kanalları Yönet' (MANAGE_CHANNELS) izni gerekir.")
		return
	}
	if target == "" {
		writeErr(w, http.StatusBadRequest, "Hedef rol ID veya kullanıcı adı belirtin.")
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPatch {
		var req struct {
			Type  string `json:"type"` // "role" | "member"
			Allow int64  `json:"allow"`
			Deny  int64  `json:"deny"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz izin verisi.")
			return
		}
		allow := req.Allow & model.PermAll
		deny := req.Deny & model.PermAll
		isRole := strings.ToLower(strings.TrimSpace(req.Type)) == "role"
		rid, numErr := strconv.Atoi(target)
		if req.Type == "" && numErr == nil && rid > 0 {
			isRole = true
		}
		if isRole {
			if rid <= 0 {
				writeErr(w, http.StatusBadRequest, "Geçersiz rol ID.")
				return
			}
			var rPos int
			var isEv bool
			if db.QueryRow("SELECT position, is_everyone FROM community_roles WHERE id = ? AND community_id = ?", rid, comm.ID).Scan(&rPos, &isEv) != nil {
				writeErr(w, http.StatusNotFound, "Rol bulunamadı.")
				return
			}
			if !isEv && !canActOnRolePos(comm, bot.BotUsername, rPos) {
				writeErr(w, http.StatusForbidden, "Bot kendi rolünün üstündeki bir rolün kanal izinlerini değiştiremez.")
				return
			}
			if allow == 0 && deny == 0 {
				_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ? AND role_id = ?", chID, rid)
			} else {
				_, _ = db.Exec(`INSERT INTO community_channel_overwrites (channel_id, role_id, allow_bits, deny_bits) VALUES (?, ?, ?, ?)
					ON DUPLICATE KEY UPDATE allow_bits=VALUES(allow_bits), deny_bits=VALUES(deny_bits)`, chID, rid, allow, deny)
			}
		} else {
			uname := strings.ToLower(strings.TrimSpace(target))
			if allow == 0 && deny == 0 {
				_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ? AND username = ?", chID, uname)
			} else {
				_, _ = db.Exec(`INSERT INTO community_channel_user_overwrites (channel_id, username, allow_bits, deny_bits) VALUES (?, ?, ?, ?)
					ON DUPLICATE KEY UPDATE allow_bits=VALUES(allow_bits), deny_bits=VALUES(deny_bits)`, chID, uname, allow, deny)
			}
		}
		invalidateCommunityCaches(comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		writeJSON(w, http.StatusOK, map[string]any{"status": "updated", "channel_id": chID, "target": target, "allow": allow, "deny": deny})
		return
	}

	if r.Method == http.MethodDelete {
		tType := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("type")))
		rid, numErr := strconv.Atoi(target)
		if tType == "role" || (tType == "" && numErr == nil && rid > 0) {
			_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ? AND role_id = ?", chID, rid)
		} else {
			_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ? AND username = ?", chID, strings.ToLower(strings.TrimSpace(target)))
		}
		invalidateCommunityCaches(comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		writeJSON(w, http.StatusOK, map[string]any{"status": "deleted", "channel_id": chID, "target": target})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

// GET/POST/PATCH/DELETE /api/bot/v2/guilds/{guild_id}/categories[/{cat_id}]
func handleBotCategories(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, parts []string) {
	if len(parts) == 3 && r.Method == http.MethodGet {
		out := []map[string]any{}
		if rows, err := db.Query("SELECT id, name, position FROM community_categories WHERE community_id = ? ORDER BY position ASC, id ASC", comm.ID); err == nil {
			for rows.Next() {
				var id, pos int
				var name string
				if rows.Scan(&id, &name, &pos) == nil {
					out = append(out, map[string]any{"id": id, "guild_id": comm.PublicID, "name": name, "position": pos})
				}
			}
			rows.Close()
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kategorileri yönetmek için 'Kanalları Yönet' (MANAGE_CHANNELS) izni gerekir.")
		return
	}
	if len(parts) == 3 && r.Method == http.MethodPost {
		var req struct {
			Name string `json:"name"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz kategori verisi.")
			return
		}
		name := textutil.TruncateRunes(strings.TrimSpace(req.Name), 60)
		if name == "" {
			writeErr(w, http.StatusBadRequest, "Kategori adı boş olamaz.")
			return
		}
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), 0) FROM community_categories WHERE community_id = ?", comm.ID).Scan(&maxPos)
		res, err := db.Exec("INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)", comm.ID, name, maxPos+1)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Kategori oluşturulamadı.")
			return
		}
		cid, _ := res.LastInsertId()
		invalidateCommunityCaches(comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		writeJSON(w, http.StatusCreated, map[string]any{"id": int(cid), "guild_id": comm.PublicID, "name": name, "position": maxPos + 1})
		return
	}
	if len(parts) == 4 {
		catID, _ := strconv.Atoi(parts[3])
		if r.Method == http.MethodPatch || r.Method == http.MethodPut {
			var req struct {
				Name string `json:"name"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			name := textutil.TruncateRunes(strings.TrimSpace(req.Name), 60)
			if name == "" {
				writeErr(w, http.StatusBadRequest, "Kategori adı boş olamaz.")
				return
			}
			_, _ = db.Exec("UPDATE community_categories SET name = ? WHERE id = ? AND community_id = ?", name, catID, comm.ID)
			invalidateCommunityCaches(comm.ID)
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			writeJSON(w, http.StatusOK, map[string]any{"id": catID, "guild_id": comm.PublicID, "name": name})
			return
		}
		if r.Method == http.MethodDelete {
			_, _ = db.Exec("UPDATE community_channels SET category_id = 0 WHERE category_id = ? AND community_id = ?", catID, comm.ID)
			_, _ = db.Exec("DELETE FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID)
			invalidateCommunityCaches(comm.ID)
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			writeJSON(w, http.StatusOK, map[string]any{"status": "deleted", "id": catID})
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

// GET/POST /api/bot/v2/guilds/{guild_id}/invites
func handleBotGuildInvites(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, map[string]any{
			"guild_id":    comm.PublicID,
			"invite_code": comm.InviteCode,
			"url":         "/davet/" + comm.InviteCode,
		})
		return
	}
	if r.Method == http.MethodPost {
		if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
			writeErr(w, http.StatusForbidden, "Davet kodu yenilemek için 'Kanalları Yönet' izni gerekir.")
			return
		}
		var raw [5]byte
		_, _ = rand.Read(raw[:])
		newCode := strings.ToUpper(hex.EncodeToString(raw[:]))
		_, _ = db.Exec("UPDATE communities SET invite_code = ? WHERE id = ?", newCode, comm.ID)
		invalidateCommunityCaches(comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		writeJSON(w, http.StatusOK, map[string]any{"guild_id": comm.PublicID, "invite_code": newCode, "url": "/davet/" + newCode})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

// PATCH /api/bot/v2/guilds/{guild_id}
func handleBotGuildPatch(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Sunucu bilgilerini düzenlemek için 'Kanalları Yönet' izni gerekir.")
		return
	}
	var req struct {
		Name        *string `json:"name"`
		Description *string `json:"description"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	name := comm.Name
	desc := comm.Description
	if req.Name != nil {
		if n := textutil.TruncateRunes(strings.TrimSpace(*req.Name), 64); n != "" {
			name = n
		}
	}
	if req.Description != nil {
		desc = textutil.TruncateRunes(strings.TrimSpace(*req.Description), 300)
	}
	_, _ = db.Exec("UPDATE communities SET name = ?, description = ? WHERE id = ?", name, desc, comm.ID)
	invalidateCommunityCaches(comm.ID)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	writeJSON(w, http.StatusOK, map[string]any{"guild_id": comm.PublicID, "name": name, "description": desc})
}

// GET /api/bot/v2/guilds/{guild_id}/members/{username}/voice
func handleBotMemberVoiceState(w http.ResponseWriter, comm model.Community, target string) {
	u := strings.ToLower(strings.TrimSpace(target))
	vcComm, vcCh := hub.GetUserVoiceChannel(u)
	if vcComm != comm.ID || vcCh <= 0 {
		writeJSON(w, http.StatusOK, map[string]any{"guild_id": comm.PublicID, "username": u, "in_voice": false, "channel_id": 0})
		return
	}
	var vp model.VoiceParticipant
	for _, p := range hub.GetChannelVoice(vcCh) {
		if p.Username == u {
			vp = p
			break
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"guild_id": comm.PublicID, "username": u, "in_voice": true, "channel_id": vcCh,
		"muted": vp.Muted, "deafened": vp.Deafened, "server_muted": vp.ServerMuted,
		"server_deafened": vp.ServerDeafened, "screen_sharing": vp.ScreenSharing,
	})
}

// POST /api/bot/v2/guilds/{guild_id}/voice/disconnect
func handleBotVoiceDisconnect(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermDisconnectMembers) {
		writeErr(w, http.StatusForbidden, "Botun 'Sesli Kanaldan At' (DISCONNECT_MEMBERS) izni yok.")
		return
	}
	var req struct {
		Username string `json:"username"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || strings.TrimSpace(req.Username) == "" {
		writeErr(w, http.StatusBadRequest, "Geçerli bir username belirtin.")
		return
	}
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if !canActOnMemberHierarchy(comm, bot.BotUsername, target) {
		writeErr(w, http.StatusForbidden, "Bot, kendisinden yüksek veya eşit roldeki bir üyeyi sesten çıkaramaz.")
		return
	}
	vcComm, vcCh := hub.GetUserVoiceChannel(target)
	if vcComm != comm.ID || vcCh <= 0 {
		writeJSON(w, http.StatusOK, map[string]any{"status": "not_in_voice", "username": target})
		return
	}
	hub.LeaveVoiceInCommunity(target, comm.ID)
	hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": vcCh, "participants": hub.GetChannelVoice(vcCh)})
	hub.SendToUsers([]string{target}, "voice_kicked", map[string]any{"community_id": comm.ID, "channel_id": vcCh})
	writeAuditLog(comm.ID, bot.BotUsername, "voice_kick", target, "Bot API v2")
	writeJSON(w, http.StatusOK, map[string]any{"status": "disconnected", "username": target, "channel_id": vcCh})
}

// POST /api/bot/v2/users/{username}/messages — Anti-Abuse Protected Bot DM
func handleBotSendDM(w http.ResponseWriter, r *http.Request, bot model.BotApp, targetUsername string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	target := strings.ToLower(strings.TrimSpace(targetUsername))
	if target == "" || target == bot.BotUsername {
		writeErr(w, http.StatusBadRequest, "Geçersiz alıcı kullanıcı.")
		return
	}
	// Anti-abuse 1: strict per-target rate limit (max 6 DMs/min per user)
	if !botGW.AllowRate("dm:"+bot.BotUsername+":"+target, 6, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "Bu kullanıcıya çok sık DM gönderiliyor.")
		return
	}
	// Anti-abuse 2: bot MUST share at least 1 common community with target user OR target previously messaged the bot
	var shared int
	_ = db.QueryRow(`SELECT COUNT(*) FROM community_members a
		INNER JOIN community_members b ON a.community_id = b.community_id
		WHERE a.username = ? AND b.username = ?`, bot.BotUsername, target).Scan(&shared)
	if shared == 0 {
		var prior int
		_ = db.QueryRow("SELECT COUNT(*) FROM messages WHERE sender = ? AND receiver = ? LIMIT 1", target, bot.BotUsername).Scan(&prior)
		if prior == 0 {
			writeErr(w, http.StatusForbidden, "Bot yalnızca ortak bir sunucuda bulunduğu veya kendisine DM başlatan kullanıcılara mesaj gönderebilir.")
			return
		}
	}
	// Anti-abuse 3: respect blocks
	var blocked int
	_ = db.QueryRow("SELECT COUNT(*) FROM user_blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)", target, bot.BotUsername, bot.BotUsername, target).Scan(&blocked)
	if blocked > 0 {
		writeErr(w, http.StatusForbidden, "Kullanıcı bu botu engellemiş.")
		return
	}
	var req struct {
		Content string `json:"content"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz mesaj verisi.")
		return
	}
	content := textutil.TruncateRunes(strings.TrimSpace(req.Content), 2000)
	if content == "" {
		writeErr(w, http.StatusBadRequest, "Mesaj içeriği boş olamaz.")
		return
	}
	res, err := db.Exec("INSERT INTO messages (sender, receiver, content, is_read) VALUES (?, ?, ?, 0)", bot.BotUsername, target, content)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "DM gönderilemedi.")
		return
	}
	go func(a, b string) {
		touchDMThread(a, b)
		touchDMThread(b, a)
	}(target, bot.BotUsername)
	id, _ := res.LastInsertId()
	msg := model.Message{
		ID: int(id), Sender: bot.BotUsername, Receiver: target, Content: content,
		CreatedAt: time.Now().Format("15:04"), DateKey: time.Now().Format("2006-01-02"),
	}
	hub.SendToUsers([]string{target}, "new_dm", msg)
	writeJSON(w, http.StatusCreated, msg)
}
