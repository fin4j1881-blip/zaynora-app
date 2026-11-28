package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/database"
	"wave/internal/model"
	"wave/internal/textutil"
)

func authenticateBotHeader(r *http.Request) (model.BotApp, bool) {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(auth, "Bot ") {
		auth = strings.TrimSpace(strings.TrimPrefix(auth, "Bot "))
	} else if strings.HasPrefix(auth, "Bearer ") {
		auth = strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
	} else {
		return model.BotApp{}, false
	}
	bot, err := botGW.lookupBotByToken(auth)
	return bot, err == nil
}

func resolveBotChannelCommunity(chID int, bot model.BotApp) (model.Community, string, int, string) {
	commID, kind, ok := getChannelMetaCached(chID)
	if !ok || commID <= 0 {
		return model.Community{}, "", http.StatusNotFound, "Kanal bulunamadı."
	}
	pubID := communityPublicIDByID(commID)
	comm, err := getCommunityByPublicIDFast(pubID, bot.BotUsername)
	if err != nil {
		return model.Community{}, "", http.StatusNotFound, "Sunucu bulunamadı."
	}
	isMem, isBan := getCommunityMemberAndBanStatusCached(comm.ID, bot.BotUsername)
	if !isMem || isBan {
		return model.Community{}, "", http.StatusForbidden, "Bot bu sunucunun yetkili üyesi değil."
	}
	return comm, kind, 0, ""
}

func handleBotV1Subroute(w http.ResponseWriter, r *http.Request) {
	bot, ok := authenticateBotHeader(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Geçersiz Bot yetkilendirmesi (Authorization: Bot <token>).")
		return
	}
	if !botGW.AllowRate("rest:"+bot.BotUsername, 160, 10*time.Second) {
		writeErr(w, http.StatusTooManyRequests, "Bot API hız sınırı aşıldı.")
		return
	}

	p := r.URL.Path
	if strings.HasPrefix(p, "/api/bot/v2/") {
		p = strings.Trim(strings.TrimPrefix(p, "/api/bot/v2/"), "/")
	} else {
		p = strings.Trim(strings.TrimPrefix(p, "/api/bot/v1/"), "/")
	}
	parts := strings.Split(p, "/")

	// 1) Bot Self & Guilds Listing
	if p == "guilds" && r.Method == http.MethodGet {
		guilds, stats := fetchBotGuildsAndStats(bot.BotUsername)
		writeJSON(w, http.StatusOK, map[string]any{"stats": stats, "guilds": guilds})
		return
	}
	if p == "me" || p == "users/@me" {
		handleBotSelfEndpoint(w, r, bot)
		return
	}
	if len(parts) == 3 && parts[0] == "users" && parts[2] == "messages" {
		handleBotSendDM(w, r, bot, parts[1])
		return
	}

	// 2) Global Slash Commands (/commands[/{name}])
	if len(parts) >= 1 && parts[0] == "commands" {
		sub := ""
		if len(parts) >= 2 {
			sub = parts[1]
		}
		handleBotV1Commands(w, r, bot, "", sub)
		return
	}

	// 3) Interactions Reply (/interactions/{id}/reply or /respond)
	if len(parts) == 3 && parts[0] == "interactions" && (parts[2] == "respond" || parts[2] == "reply" || parts[2] == "callback") {
		handleBotV1InteractionRespond(w, r, bot, parts[1])
		return
	}

	// 4) Direct Discord-Style Channel Endpoints (/channels/{channel_id}/...)
	if len(parts) >= 2 && parts[0] == "channels" {
		chID, _ := strconv.Atoi(parts[1])
		if len(parts) == 4 && parts[2] == "messages" && parts[3] == "bulk-delete" {
			handleBotBulkDeleteMessages(w, r, bot, chID)
			return
		}
		if len(parts) >= 3 && parts[2] == "permissions" {
			target := ""
			if len(parts) >= 4 {
				target = parts[3]
			}
			handleBotChannelPermissions(w, r, bot, chID, target)
			return
		}
		handleBotDirectChannelRoutes(w, r, bot, parts)
		return
	}

	// 5) Guild / Community Scoped Endpoints (/guilds/{pub_id}/... or /communities/{pub_id}/...)
	if len(parts) < 2 || (parts[0] != "communities" && parts[0] != "guilds") {
		writeErr(w, http.StatusNotFound, "Bilinmeyen Bot API uç noktası.")
		return
	}
	pubID := strings.ToUpper(strings.TrimSpace(parts[1]))
	comm, err := getCommunityByPublicIDFast(pubID, bot.BotUsername)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Sunucu bulunamadı.")
		return
	}
	isMem, isBan := getCommunityMemberAndBanStatusCached(comm.ID, bot.BotUsername)
	if !isMem || isBan {
		writeErr(w, http.StatusForbidden, "Bot bu sunucunun yetkili üyesi değil.")
		return
	}

	// Guild Detail / Edit
	if len(parts) == 2 && r.Method == http.MethodGet {
		detail, _ := fetchCommunityDetail(pubID, bot.BotUsername)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	if len(parts) == 2 && (r.Method == http.MethodPatch || r.Method == http.MethodPut) {
		handleBotGuildPatch(w, r, comm, bot)
		return
	}
	if len(parts) >= 3 && parts[2] == "categories" {
		handleBotCategories(w, r, comm, bot, parts)
		return
	}
	if len(parts) == 3 && parts[2] == "invites" {
		handleBotGuildInvites(w, r, comm, bot)
		return
	}

	// Guild-Scoped Slash Commands (/guilds/{pub_id}/commands[/{name}])
	if len(parts) >= 3 && parts[2] == "commands" {
		sub := ""
		if len(parts) >= 4 {
			sub = parts[3]
		}
		handleBotV1Commands(w, r, bot, comm.PublicID, sub)
		return
	}

	// Channels List / Create / Update / Delete / Messages
	if len(parts) == 3 && parts[2] == "channels" && r.Method == http.MethodGet {
		rows, err := db.Query("SELECT id, community_id, COALESCE(category_id, 0), COALESCE(position, 0), name, kind FROM community_channels WHERE community_id = ? ORDER BY position ASC, id ASC", comm.ID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer rows.Close()
		out := []map[string]any{}
		for rows.Next() {
			var id, cid, catID, pos int
			var name, kind string
			if rows.Scan(&id, &cid, &catID, &pos, &name, &kind) == nil {
				item := map[string]any{"id": id, "guild_id": pubID, "community_id": cid, "category_id": catID, "position": pos, "name": name, "kind": kind, "type": kind}
				if kind == "voice" {
					item["participants"] = hub.GetChannelVoice(id)
				}
				out = append(out, item)
			}
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if len(parts) == 3 && parts[2] == "channels" && r.Method == http.MethodPost {
		handleBotCreateChannel(w, r, comm, bot)
		return
	}
	if len(parts) >= 4 && parts[2] == "channels" {
		chID, _ := strconv.Atoi(parts[3])
		handleBotChannelAction(w, r, comm, bot, chID, parts[4:])
		return
	}

	// Members & Nicknames & Roles
	if len(parts) == 3 && parts[2] == "members" && r.Method == http.MethodGet {
		detail, _ := fetchCommunityDetail(pubID, bot.BotUsername)
		writeJSON(w, http.StatusOK, detail["members"])
		return
	}
	if len(parts) == 4 && parts[2] == "members" && r.Method == http.MethodGet {
		target := strings.ToLower(strings.TrimSpace(parts[3]))
		detail, _ := fetchCommunityDetail(pubID, bot.BotUsername)
		if members, ok := detail["members"].([]model.CommunityMember); ok {
			for _, m := range members {
				if m.Username == target {
					vcComm, vcCh := hub.GetUserVoiceChannel(target)
					if vcComm != comm.ID {
						vcCh = 0
					}
					writeJSON(w, http.StatusOK, map[string]any{
						"member": m, "username": m.Username, "display_name": m.DisplayName,
						"nickname": m.Nickname, "role_ids": m.RoleIDs, "is_bot": m.IsBot,
						"status": m.Status, "voice_channel_id": vcCh, "guild_id": pubID,
					})
					return
				}
			}
		}
		writeErr(w, http.StatusNotFound, "Üye sunucuda bulunamadı.")
		return
	}
	if len(parts) == 5 && parts[2] == "members" && parts[4] == "voice" && r.Method == http.MethodGet {
		handleBotMemberVoiceState(w, comm, parts[3])
		return
	}
	if len(parts) == 5 && parts[2] == "members" && parts[4] == "nickname" {
		handleMemberNickname(w, r, comm, parts[3], bot.BotUsername, true)
		return
	}
	if len(parts) >= 5 && parts[2] == "members" && parts[4] == "roles" {
		handleBotMemberRoleToggle(w, r, comm, bot, parts)
		return
	}

	// Roles CRUD
	if len(parts) >= 3 && parts[2] == "roles" {
		handleBotV1Roles(w, r, comm, bot, parts)
		return
	}

	// Voice Control & Moderation
	if len(parts) == 4 && parts[2] == "voice" && parts[3] == "moderate" {
		handleVoiceModerate(w, r, comm, bot.BotUsername)
		return
	}
	if len(parts) == 4 && parts[2] == "voice" && parts[3] == "move" {
		handleCommunityVoiceMove(w, r, comm, bot.BotUsername)
		return
	}
	if len(parts) == 4 && parts[2] == "voice" && parts[3] == "disconnect" && r.Method == http.MethodPost {
		handleBotVoiceDisconnect(w, r, comm, bot)
		return
	}
	if len(parts) >= 3 && parts[2] == "voice" {
		handleBotV1Voice(w, r, comm, bot, parts)
		return
	}

	// Emojis, Audit Logs, Upload
	if len(parts) == 3 && parts[2] == "emojis" && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, fetchCommunityEmojis(comm.ID))
		return
	}
	if len(parts) == 4 && parts[2] == "emojis" && r.Method == http.MethodDelete {
		if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
			writeErr(w, http.StatusForbidden, "Emoji silmek için 'Kanalları Yönet' izni gerekir.")
			return
		}
		eid, _ := strconv.Atoi(parts[3])
		_, _ = db.Exec("DELETE FROM community_emojis WHERE id = ? AND community_id = ?", eid, comm.ID)
		invalidateCommunityCaches(comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		writeJSON(w, http.StatusOK, map[string]any{"status": "deleted", "id": eid})
		return
	}
	if len(parts) == 3 && parts[2] == "audit-logs" && r.Method == http.MethodGet {
		handleCommunityAuditLogs(w, r, comm, bot.BotUsername)
		return
	}
	if len(parts) == 3 && parts[2] == "upload" && r.Method == http.MethodPost {
		handleBotUpload(w, r, comm, bot)
		return
	}

	// Messages shortcut (/guilds/{pub_id}/messages/{msg_id}[/reactions])
	if len(parts) == 5 && parts[2] == "messages" && parts[4] == "reactions" {
		msgID, _ := strconv.Atoi(parts[3])
		handleCommunityMessageReactions(w, r, comm, msgID, bot.BotUsername)
		return
	}
	if len(parts) == 4 && parts[2] == "messages" {
		msgID, _ := strconv.Atoi(parts[3])
		handleBotMessageEditOrDelete(w, r, comm, bot, msgID)
		return
	}

	// Moderation: Kick, Ban, Bans List, Unban
	if len(parts) == 3 && parts[2] == "kick" && r.Method == http.MethodPost {
		handleBotKick(w, r, comm, bot)
		return
	}
	if len(parts) == 3 && parts[2] == "ban" && r.Method == http.MethodPost {
		handleBotBan(w, r, comm, bot)
		return
	}
	if len(parts) == 3 && parts[2] == "bans" && r.Method == http.MethodGet {
		if !memberHasPerm(comm, bot.BotUsername, model.PermBanMembers) {
			writeErr(w, http.StatusForbidden, "Botun yasaklı listesini görme yetkisi yok.")
			return
		}
		out := []map[string]any{}
		if rows, err := db.Query("SELECT username, COALESCE(reason, ''), created_at FROM community_bans WHERE community_id = ? ORDER BY created_at DESC", comm.ID); err == nil {
			for rows.Next() {
				var un, rs, ca string
				if rows.Scan(&un, &rs, &ca) == nil {
					out = append(out, map[string]any{"username": un, "reason": rs, "created_at": ca})
				}
			}
			rows.Close()
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if len(parts) == 4 && parts[2] == "bans" && r.Method == http.MethodDelete {
		if !memberHasPerm(comm, bot.BotUsername, model.PermBanMembers) {
			writeErr(w, http.StatusForbidden, "Botun 'Kullanıcı Yasakla' yetkisi yok.")
			return
		}
		target := strings.ToLower(strings.TrimSpace(parts[3]))
		_, _ = db.Exec("DELETE FROM community_bans WHERE community_id = ? AND username = ?", comm.ID, target)
		invalidateCommunityCaches(comm.ID)
		writeAuditLog(comm.ID, bot.BotUsername, "member_unban", target, "Bot işlemi")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		writeJSON(w, http.StatusOK, map[string]string{"status": "unbanned", "username": target})
		return
	}
	writeErr(w, http.StatusNotFound, "Bilinmeyen Bot API uç noktası.")
}

func handleBotSelfEndpoint(w http.ResponseWriter, r *http.Request, bot model.BotApp) {
	if r.Method == http.MethodGet {
		full, _ := fetchBotByPublicID(bot.PublicID)
		guilds, stats := fetchBotGuildsAndStats(bot.BotUsername)
		writeJSON(w, http.StatusOK, map[string]any{"bot": full, "user": full, "guilds": guilds, "stats": stats})
		return
	}
	if r.Method == http.MethodPatch || r.Method == http.MethodPut {
		var req struct {
			DisplayName      string  `json:"display_name"`
			ShortDescription string  `json:"short_description"`
			LongDescription  string  `json:"long_description"`
			Status           string  `json:"status"`
			ActivityType     string  `json:"activity_type"`
			Type             string  `json:"type"`
			Activity         *string `json:"activity"`
			Text             *string `json:"text"`
			CustomStatus     *string `json:"custom_status"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if disp := sanitizeTextInput(strings.ReplaceAll(req.DisplayName, "\n", " "), 28); len([]rune(disp)) >= 2 && len([]rune(disp)) <= 28 {
			_, _ = db.Exec("UPDATE users SET display_name = ? WHERE username = ?", disp, bot.BotUsername)
		}
		if sd := strings.TrimSpace(req.ShortDescription); sd != "" {
			sd = textutil.TruncateRunes(sd, 160)
			_, _ = db.Exec("UPDATE bots SET short_description = ? WHERE id = ?", sd, bot.ID)
			_, _ = db.Exec("UPDATE users SET bio = ? WHERE username = ?", sd, bot.BotUsername)
		}
		if ld := strings.TrimSpace(req.LongDescription); ld != "" {
			_, _ = db.Exec("UPDATE bots SET long_description = ? WHERE id = ?", textutil.TruncateRunes(ld, 2500), bot.ID)
		}
		at := firstNonEmpty(req.ActivityType, req.Type)
		if req.Activity != nil || req.Text != nil || req.CustomStatus != nil || at != "" {
			act := ""
			if req.Activity != nil {
				act = *req.Activity
			} else if req.Text != nil {
				act = *req.Text
			} else if req.CustomStatus != nil {
				act = *req.CustomStatus
			}
			st := firstNonEmpty(req.Status, "online")
			applyBotPresence(bot.BotUsername, st, at, act)
		} else if req.Status == "online" || req.Status == "dnd" || req.Status == "offline" {
			_, _ = db.Exec("UPDATE users SET status = ? WHERE username = ?", req.Status, bot.BotUsername)
			hub.Broadcast("users_changed", map[string]string{"username": bot.BotUsername})
		}
		botGW.InvalidateBotCaches(bot.BotUsername, 0)
		full, _ := fetchBotByPublicID(bot.PublicID)
		guilds, stats := fetchBotGuildsAndStats(bot.BotUsername)
		writeJSON(w, http.StatusOK, map[string]any{"bot": full, "user": full, "guilds": guilds, "stats": stats})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleBotDirectChannelRoutes(w http.ResponseWriter, r *http.Request, bot model.BotApp, parts []string) {
	chID, _ := strconv.Atoi(parts[1])
	comm, kind, code, errMsg := resolveBotChannelCommunity(chID, bot)
	if errMsg != "" {
		writeErr(w, code, errMsg)
		return
	}
	if len(parts) == 2 && r.Method == http.MethodGet {
		var name string
		var catID, pos int
		_ = db.QueryRow("SELECT name, COALESCE(category_id, 0), COALESCE(position, 0) FROM community_channels WHERE id = ?", chID).Scan(&name, &catID, &pos)
		out := map[string]any{"id": chID, "guild_id": comm.PublicID, "community_id": comm.ID, "name": name, "kind": kind, "type": kind, "category_id": catID, "position": pos}
		if kind == "voice" {
			out["participants"] = hub.GetChannelVoice(chID)
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	handleBotChannelAction(w, r, comm, bot, chID, parts[2:])
}

func handleBotChannelAction(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, chID int, tail []string) {
	if len(tail) == 0 {
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			handleCommunityChannelUpdate(w, r, comm, chID, bot.BotUsername)
			return
		}
		if r.Method == http.MethodDelete {
			handleBotDeleteChannel(w, comm, bot, chID)
			return
		}
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if tail[0] == "messages" {
		if len(tail) == 1 {
			if r.Method == http.MethodGet {
				handleBotGetMessages(w, r, comm, bot, chID)
				return
			}
			if r.Method == http.MethodPost {
				handleBotSendMessage(w, r, comm, bot, chID)
				return
			}
		}
		if len(tail) == 2 {
			msgID, _ := strconv.Atoi(tail[1])
			handleBotMessageEditOrDelete(w, r, comm, bot, msgID)
			return
		}
		if len(tail) == 3 && tail[2] == "reactions" {
			msgID, _ := strconv.Atoi(tail[1])
			handleCommunityMessageReactions(w, r, comm, msgID, bot.BotUsername)
			return
		}
	}
	writeErr(w, http.StatusNotFound, "Bilinmeyen kanal uç noktası.")
}

func handleBotCreateChannel(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Botun 'Kanalları Yönet' izni yok.")
		return
	}
	var req struct {
		Name       string `json:"name"`
		Kind       string `json:"kind"`
		Type       string `json:"type"`
		CategoryID int    `json:"category_id"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	name := strings.TrimSpace(req.Name)
	kind := strings.ToLower(strings.TrimSpace(firstNonEmpty(req.Kind, req.Type, "text")))
	if len([]rune(name)) < 2 || (kind != "text" && kind != "voice") {
		writeErr(w, http.StatusBadRequest, "Geçerli kanal adı ve türü (text/voice) girin.")
		return
	}
	catID := req.CategoryID
	if catID != 0 {
		var catOk int
		if db.QueryRow("SELECT COUNT(*) FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID).Scan(&catOk) != nil || catOk == 0 {
			catID = 0
		}
	}
	var maxPos int
	_ = db.QueryRow("SELECT COALESCE(MAX(position), -1) FROM community_channels WHERE community_id = ?", comm.ID).Scan(&maxPos)
	newID := database.GenerateChannelID(db)
	_, err := db.Exec("INSERT INTO community_channels (id, community_id, category_id, position, name, kind) VALUES (?, ?, ?, ?, ?, ?)", newID, comm.ID, catID, maxPos+1, name, kind)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Kanal oluşturulamadı.")
		return
	}
	invalidateCommunityCaches(comm.ID)
	writeAuditLog(comm.ID, bot.BotUsername, "channel_create", name, kind)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	botGW.DispatchCommunityEvent(comm.ID, 0, "CHANNEL_CREATE", map[string]any{"guild_id": comm.PublicID, "community_id": comm.PublicID, "id": int(newID), "name": name, "kind": kind, "type": kind})
	writeJSON(w, http.StatusCreated, map[string]any{"id": int(newID), "guild_id": comm.PublicID, "community_id": comm.ID, "category_id": catID, "position": maxPos + 1, "name": name, "kind": kind, "type": kind})
}

func handleBotDeleteChannel(w http.ResponseWriter, comm model.Community, bot model.BotApp, chID int) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Botun 'Kanalları Yönet' izni yok.")
		return
	}
	var chName string
	_ = db.QueryRow("SELECT name FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID).Scan(&chName)
	_, evicted := hub.EvictVoiceChannel(chID)
	hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": chID, "participants": []model.VoiceParticipant{}})
	hub.SendToUsers(evicted, "voice_channel_deleted", map[string]any{"community_id": comm.ID, "channel_id": chID})
	_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ?", chID)
	_, _ = db.Exec("DELETE FROM community_messages WHERE channel_id = ? AND community_id = ?", chID, comm.ID)
	_, _ = db.Exec("DELETE FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID)
	invalidateCommunityCaches(comm.ID)
	writeAuditLog(comm.ID, bot.BotUsername, "channel_delete", chName, "")
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	botGW.DispatchCommunityEvent(comm.ID, 0, "CHANNEL_DELETE", map[string]any{"guild_id": comm.PublicID, "community_id": comm.PublicID, "channel_id": chID})
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func handleBotGetMessages(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, chID int) {
	if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels) {
		writeErr(w, http.StatusForbidden, "Botun bu kanalı görüntüleme izni yok.")
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 40
	}
	beforeID, _ := strconv.Atoi(r.URL.Query().Get("before"))
	args := []any{chID, comm.ID}
	beforeClause := ""
	if beforeID > 0 {
		beforeClause = " AND m.id < ?"
		args = append(args, beforeID)
	}
	args = append(args, limit)
	rows, err := db.Query(`SELECT m.id, m.channel_id, m.community_id, m.sender,
		COALESCE(NULLIF(cm.nickname, ''), u.display_name, m.sender),
		COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.active_avatar_decor, 'none'), COALESCE(u.is_bot, 0),
		COALESCE(CONCAT(NULLIF(b.bot_slug, ''), '#', b.discriminator), ''),
		m.content, m.gif_url, m.media_id, m.media_title, m.media_thumb,
		m.attachment_url, m.attachment_name, m.attachment_size, m.attachment_type,
		COALESCE(m.components_json, ''), COALESCE(m.embeds_json, ''), COALESCE(m.reply_to_id, 0), COALESCE(m.is_edited, 0), m.is_system,
		DATE_FORMAT(m.created_at, '%H:%i')
		FROM community_messages m LEFT JOIN users u ON u.username = m.sender
		LEFT JOIN community_members cm ON cm.community_id = m.community_id AND cm.username = m.sender
		LEFT JOIN bots b ON b.bot_username = m.sender
		WHERE m.channel_id = ? AND m.community_id = ?`+beforeClause+` ORDER BY m.id DESC LIMIT ?`, args...)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	var msgs []model.CommunityMessage
	for rows.Next() {
		var m model.CommunityMessage
		if rows.Scan(&m.ID, &m.ChannelID, &m.CommunityID, &m.Sender, &m.DisplayName, &m.AvatarURL, &m.AvatarColor, &m.ActiveAvatarDecor, &m.IsBot, &m.BotTag,
			&m.Content, &m.GifURL, &m.MediaID, &m.MediaTitle, &m.MediaThumb, &m.AttachmentURL, &m.AttachmentName, &m.AttachmentSize, &m.AttachmentType,
			&m.ComponentsJSON, &m.EmbedsJSON, &m.ReplyToID, &m.IsEdited, &m.IsSystem, &m.CreatedAt) == nil {
			msgs = append(msgs, m)
		}
	}
	rows.Close()
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	if msgs == nil {
		msgs = []model.CommunityMessage{}
	}
	writeJSON(w, http.StatusOK, msgs)
}

func handleBotSendMessage(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, chID int) {
	if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels|model.PermSendMessages) {
		writeErr(w, http.StatusForbidden, "Botun bu kanala mesaj gönderme izni yok.")
		return
	}
	if !botGW.AllowRate("msg:"+bot.BotUsername, 25, 5*time.Second) {
		writeErr(w, http.StatusTooManyRequests, "Bot mesaj hız sınırı aşıldı.")
		return
	}
	var content, attURL, attName, attType, compStr, embedsStr string
	var attSize int64
	var replyToID int
	ct := r.Header.Get("Content-Type")
	if strings.Contains(ct, "multipart/form-data") {
		_, _, maxMB := computeBoostPerks(comm.BoostCount)
		u, n, sz, tp, errMsg := saveCommunityAttachmentFile(w, r, maxMB)
		content = strings.TrimSpace(r.FormValue("content"))
		replyToID, _ = strconv.Atoi(strings.TrimSpace(r.FormValue("reply_to_id")))
		if errMsg == "" && u != "" {
			if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels|model.PermSendMessages|model.PermAttachFiles) {
				writeErr(w, http.StatusForbidden, "Botun 'Dosya Yükle' izni yok.")
				return
			}
			attURL, attName, attSize, attType = u, n, sz, tp
		}
	} else {
		var req struct {
			Content        string          `json:"content"`
			ReplyToID      int             `json:"reply_to_id"`
			AttachmentURL  string          `json:"attachment_url"`
			AttachmentName string          `json:"attachment_name"`
			AttachmentSize int64           `json:"attachment_size"`
			AttachmentType string          `json:"attachment_type"`
			Components     json.RawMessage `json:"components"`
			Embed          json.RawMessage `json:"embed"`
			Embeds         json.RawMessage `json:"embeds"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		content = strings.TrimSpace(req.Content)
		replyToID = req.ReplyToID
		compStr = normalizeComponentsJSON(req.Components)
		embedsStr = sanitizeEmbedsJSON(req.Embed, req.Embeds)
		if strings.HasPrefix(req.AttachmentURL, "/uploads/") {
			if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels|model.PermSendMessages|model.PermAttachFiles) {
				writeErr(w, http.StatusForbidden, "Botun 'Dosya Yükle' izni yok.")
				return
			}
			attURL = strings.TrimSpace(req.AttachmentURL)
			attName = textutil.TruncateRunes(strings.TrimSpace(req.AttachmentName), 180)
			attSize = req.AttachmentSize
			attType = textutil.TruncateRunes(strings.TrimSpace(req.AttachmentType), 90)
		}
	}
	if (content == "" && attURL == "" && compStr == "" && embedsStr == "") || len([]rune(content)) > 2000 {
		writeErr(w, http.StatusBadRequest, "Mesaj 1-2000 karakter olmalı veya dosya/embed/bileşen eklenmelidir.")
		return
	}
	var replySender, replyDisplay, replyPreview string
	if replyToID > 0 {
		if db.QueryRow(`SELECT m.sender, COALESCE(NULLIF(cm.nickname, ''), u.display_name, m.sender), COALESCE(NULLIF(m.content, ''), 'Medya/Ek')
			FROM community_messages m LEFT JOIN users u ON u.username = m.sender
			LEFT JOIN community_members cm ON cm.community_id = m.community_id AND cm.username = m.sender
			WHERE m.id = ? AND m.channel_id = ? AND m.community_id = ?`, replyToID, chID, comm.ID).Scan(&replySender, &replyDisplay, &replyPreview) != nil {
			replyToID = 0
		} else {
			replyPreview = textutil.TruncateRunes(replyPreview, 120)
		}
	}
	res, err := db.Exec(`INSERT INTO community_messages (channel_id, community_id, sender, content, attachment_url, attachment_name, attachment_size, attachment_type, components_json, embeds_json, reply_to_id)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, chID, comm.ID, bot.BotUsername, content, attURL, attName, attSize, attType, compStr, embedsStr, replyToID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Mesaj gönderilemedi.")
		return
	}
	id, _ := res.LastInsertId()
	bDisp := bot.DisplayName
	if nick := getMemberNicknameCached(comm.ID, bot.BotUsername); nick != "" {
		bDisp = nick
	}
	msg := model.CommunityMessage{
		ID: int(id), ChannelID: chID, CommunityID: comm.ID, Sender: bot.BotUsername, DisplayName: bDisp,
		AvatarURL: bot.AvatarURL, AvatarColor: bot.AvatarColor, ActiveAvatarDecor: "none", IsBot: true, BotTag: bot.BotTag,
		Content: content, AttachmentURL: attURL, AttachmentName: attName, AttachmentSize: attSize, AttachmentType: attType,
		ComponentsJSON: compStr, EmbedsJSON: embedsStr, ReplyToID: replyToID, ReplySender: replySender,
		ReplyDisplay: replyDisplay, ReplyContent: replyPreview,
		CreatedAt: time.Now().Format("15:04"), DateKey: time.Now().Format("2006-01-02"),
	}
	hub.BroadcastToCommunity(comm.ID, "community_message", msg)
	botGW.DispatchCommunityEvent(comm.ID, chID, "MESSAGE_CREATE", msg)
	writeJSON(w, http.StatusCreated, msg)
}

func handleBotMessageEditOrDelete(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, msgID int) {
	var sender, oldContent, oldEmbeds, oldComps string
	var msgCh int
	if db.QueryRow("SELECT sender, channel_id, COALESCE(content, ''), COALESCE(embeds_json, ''), COALESCE(components_json, '') FROM community_messages WHERE id = ? AND community_id = ?", msgID, comm.ID).
		Scan(&sender, &msgCh, &oldContent, &oldEmbeds, &oldComps) != nil {
		writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
		return
	}
	if r.Method == http.MethodPatch || r.Method == http.MethodPut {
		if sender != bot.BotUsername {
			writeErr(w, http.StatusForbidden, "Bot yalnızca kendi mesajını düzenleyebilir.")
			return
		}
		var req struct {
			Content    *string          `json:"content"`
			Embed      json.RawMessage  `json:"embed"`
			Embeds     json.RawMessage  `json:"embeds"`
			Components *json.RawMessage `json:"components"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		newContent := oldContent
		if req.Content != nil {
			newContent = textutil.TruncateRunes(strings.TrimSpace(*req.Content), 2000)
		}
		newEmbeds := oldEmbeds
		if len(req.Embed) > 0 || len(req.Embeds) > 0 {
			newEmbeds = sanitizeEmbedsJSON(req.Embed, req.Embeds)
		}
		newComps := oldComps
		if req.Components != nil {
			newComps = normalizeComponentsJSON(*req.Components)
		}
		if newContent == "" && newEmbeds == "" && newComps == "" {
			writeErr(w, http.StatusBadRequest, "Mesaj içeriği, embed veya bileşen boş bırakılamaz.")
			return
		}
		_, _ = db.Exec("UPDATE community_messages SET content = ?, embeds_json = ?, components_json = ?, is_edited = 1 WHERE id = ?", newContent, newEmbeds, newComps, msgID)
		payload := map[string]any{
			"guild_id": comm.PublicID, "community_id": comm.ID, "channel_id": msgCh, "id": msgID,
			"content": newContent, "embeds_json": newEmbeds, "components_json": newComps, "is_edited": true,
		}
		hub.BroadcastToCommunity(comm.ID, "community_msg_updated", payload)
		botGW.DispatchCommunityEvent(comm.ID, msgCh, "MESSAGE_UPDATE", payload)
		writeJSON(w, http.StatusOK, payload)
		return
	}
	if r.Method == http.MethodDelete {
		if sender != bot.BotUsername && !memberHasPerm(comm, bot.BotUsername, model.PermManageMessages) {
			writeErr(w, http.StatusForbidden, "Botun bu mesajı silmek için 'Mesajları Yönet' izni yok.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_messages WHERE id = ?", msgID)
		if sender != bot.BotUsername {
			writeAuditLog(comm.ID, bot.BotUsername, "message_delete", sender, "")
		}
		hub.BroadcastToCommunity(comm.ID, "community_msg_deleted", map[string]any{"community_id": comm.ID, "id": msgID})
		botGW.DispatchCommunityEvent(comm.ID, msgCh, "MESSAGE_DELETE", map[string]any{"guild_id": comm.PublicID, "community_id": comm.ID, "channel_id": msgCh, "id": msgID})
		writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleBotMemberRoleToggle(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, parts []string) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Rol düzenlemek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	target := strings.ToLower(strings.TrimSpace(parts[3]))
	if !isCommunityMember(comm.ID, target) {
		writeErr(w, http.StatusBadRequest, "Geçersiz hedef üye.")
		return
	}
	roleID := 0
	assign := true
	if len(parts) == 6 {
		roleID, _ = strconv.Atoi(parts[5])
		assign = r.Method != http.MethodDelete
	} else {
		var req struct {
			RoleID   int   `json:"role_id"`
			Assigned *bool `json:"assigned"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		roleID = req.RoleID
		if req.Assigned != nil {
			assign = *req.Assigned
		}
	}
	var isEvery bool
	var rolePos int
	if db.QueryRow("SELECT is_everyone, position FROM community_roles WHERE id = ? AND community_id = ?", roleID, comm.ID).Scan(&isEvery, &rolePos) != nil || isEvery {
		writeErr(w, http.StatusBadRequest, "Geçersiz rol ID.")
		return
	}
	if !canActOnRolePos(comm, bot.BotUsername, rolePos) {
		writeErr(w, http.StatusForbidden, "Bot, kendi en yüksek rolünün üstündeki veya eşit sıradaki rolleri atayamaz / alamaz.")
		return
	}
	if !canActOnMemberHierarchy(comm, bot.BotUsername, target) {
		writeErr(w, http.StatusForbidden, "Hedef üyenin rolü botun rolünden daha yüksek veya eşit.")
		return
	}
	if assign {
		_, _ = db.Exec("INSERT IGNORE INTO community_member_roles (community_id, username, role_id) VALUES (?, ?, ?)", comm.ID, target, roleID)
	} else {
		_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ? AND role_id = ?", comm.ID, target, roleID)
	}
	invalidateCommunityCaches(comm.ID)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_UPDATE", map[string]any{"guild_id": comm.PublicID, "username": target, "role_id": roleID, "assigned": assign})
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "username": target, "role_id": roleID, "assigned": assign})
}

func handleBotUpload(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermAttachFiles) {
		writeErr(w, http.StatusForbidden, "Botun 'Dosya Yükle' izni yok.")
		return
	}
	if !botGW.AllowRate("upload:"+bot.BotUsername, 10, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "Bot dosya yükleme hız sınırı aşıldı.")
		return
	}
	_, _, maxMB := computeBoostPerks(comm.BoostCount)
	attURL, attName, attSize, attType, errMsg := saveCommunityAttachmentFile(w, r, maxMB)
	if errMsg != "" {
		writeErr(w, http.StatusBadRequest, errMsg)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"url": attURL, "name": attName, "size": attSize, "type": attType})
}

func handleBotKick(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermKickMembers) {
		writeErr(w, http.StatusForbidden, "Botun 'Kullanıcıyı Sunucudan At' yetkisi yok.")
		return
	}
	var req struct {
		Username string `json:"username"`
		Reason   string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if target == "" || target == comm.OwnerUsername || target == bot.BotUsername {
		writeErr(w, http.StatusBadRequest, "Geçersiz hedef kullanıcı.")
		return
	}
	if !canActOnMemberHierarchy(comm, bot.BotUsername, target) {
		writeErr(w, http.StatusForbidden, "Hedef üyenin rolü botun rolünden daha yüksek veya eşit.")
		return
	}
	_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, target)
	_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, target)
	invalidateCommunityCaches(comm.ID)
	if cID, chID := hub.LeaveVoice(target); chID > 0 {
		hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
		hub.SendToUsers([]string{target}, "voice_channel_deleted", map[string]any{"community_id": cID, "channel_id": chID})
	}
	writeAuditLog(comm.ID, bot.BotUsername, "member_kick", target, firstNonEmpty(strings.TrimSpace(req.Reason), "Bot işlemi"))
	hub.SendToUsers([]string{target}, "community_removed", map[string]string{"public_id": comm.PublicID, "name": comm.Name, "kind": "kick"})
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_LEAVE", map[string]string{"guild_id": comm.PublicID, "community_id": comm.PublicID, "username": target})
	writeJSON(w, http.StatusOK, map[string]string{"status": "kicked", "username": target})
}

func handleBotBan(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	if !memberHasPerm(comm, bot.BotUsername, model.PermBanMembers) {
		writeErr(w, http.StatusForbidden, "Botun 'Kullanıcı Yasakla' yetkisi yok.")
		return
	}
	var req struct {
		Username string `json:"username"`
		Reason   string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if target == "" || target == comm.OwnerUsername || target == bot.BotUsername {
		writeErr(w, http.StatusBadRequest, "Geçersiz hedef kullanıcı.")
		return
	}
	if !canActOnMemberHierarchy(comm, bot.BotUsername, target) {
		writeErr(w, http.StatusForbidden, "Hedef üyenin rolü botun rolünden daha yüksek veya eşit.")
		return
	}
	reason := strings.TrimSpace(req.Reason)
	_, _ = db.Exec("INSERT IGNORE INTO community_bans (community_id, username, reason) VALUES (?, ?, ?)", comm.ID, target, reason)
	_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, target)
	_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, target)
	invalidateCommunityCaches(comm.ID)
	if cID, chID := hub.LeaveVoice(target); chID > 0 {
		hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
		hub.SendToUsers([]string{target}, "voice_channel_deleted", map[string]any{"community_id": cID, "channel_id": chID})
	}
	writeAuditLog(comm.ID, bot.BotUsername, "member_ban", target, reason)
	hub.SendToUsers([]string{target}, "community_removed", map[string]string{"public_id": comm.PublicID, "name": comm.Name, "kind": "ban"})
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_LEAVE", map[string]string{"guild_id": comm.PublicID, "community_id": comm.PublicID, "username": target})
	writeJSON(w, http.StatusOK, map[string]string{"status": "banned", "username": target})
}
