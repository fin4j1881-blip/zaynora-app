package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/model"
	"wave/internal/textutil"
)

func handleBotV1Roles(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, parts []string) {
	if len(parts) == 3 && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, fetchCommunityRoles(comm.ID))
		return
	}
	if !memberHasPerm(comm, bot.BotUsername, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Rolleri yönetmek için 'Kanalları Yönet' (MANAGE_CHANNELS) izni gerekir.")
		return
	}
	_ = ensureEveryoneRole(comm.ID)

	if len(parts) == 3 && r.Method == http.MethodPost {
		var req struct {
			Name        string `json:"name"`
			Color       string `json:"color"`
			Hoist       bool   `json:"hoist"`
			Permissions *int64 `json:"permissions"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz rol verisi.")
			return
		}
		name := strings.TrimSpace(req.Name)
		if len([]rune(name)) < 1 || len([]rune(name)) > 50 {
			writeErr(w, http.StatusBadRequest, "Rol adı 1-50 karakter olmalıdır.")
			return
		}
		col := strings.TrimSpace(req.Color)
		if col == "" {
			col = "#7C9BFF"
		}
		perms := model.PermViewChannels | model.PermSendMessages
		if req.Permissions != nil {
			perms = (*req.Permissions) & model.PermAll
		}
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), 0) FROM community_roles WHERE community_id = ?", comm.ID).Scan(&maxPos)
		res, err := db.Exec("INSERT INTO community_roles (community_id, name, color, hoist, position, permissions, is_everyone) VALUES (?, ?, ?, ?, ?, ?, 0)",
			comm.ID, name, col, req.Hoist, maxPos+1, perms)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Rol oluşturulamadı.")
			return
		}
		rid, _ := res.LastInsertId()
		role := model.CommunityRole{
			ID: int(rid), CommunityID: comm.ID, Name: name, Color: col,
			Hoist: req.Hoist, Position: maxPos + 1, Permissions: perms, IsEveryone: false,
		}
		writeAuditLog(comm.ID, bot.BotUsername, "role_create", name, "Bot API v1")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		writeJSON(w, http.StatusCreated, role)
		return
	}

	if len(parts) == 4 {
		roleID, _ := strconv.Atoi(parts[3])
		var role model.CommunityRole
		if db.QueryRow("SELECT id, community_id, name, color, hoist, position, permissions, is_everyone FROM community_roles WHERE id = ? AND community_id = ?", roleID, comm.ID).
			Scan(&role.ID, &role.CommunityID, &role.Name, &role.Color, &role.Hoist, &role.Position, &role.Permissions, &role.IsEveryone) != nil {
			writeErr(w, http.StatusNotFound, "Rol bulunamadı.")
			return
		}
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			if !role.IsEveryone && !canActOnRolePos(comm, bot.BotUsername, role.Position) {
				writeErr(w, http.StatusForbidden, "Bot, kendi en yüksek rolünün üstündeki veya eşit sıradaki rolleri düzenleyemez.")
				return
			}
			var req struct {
				Name        *string `json:"name"`
				Color       *string `json:"color"`
				Hoist       *bool   `json:"hoist"`
				Position    *int    `json:"position"`
				Permissions *int64  `json:"permissions"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if role.IsEveryone {
				if req.Permissions != nil {
					role.Permissions = (*req.Permissions) & model.PermAll
					_, _ = db.Exec("UPDATE community_roles SET permissions = ? WHERE id = ? AND community_id = ?", role.Permissions, roleID, comm.ID)
				}
			} else {
				if req.Name != nil {
					if n := strings.TrimSpace(*req.Name); len([]rune(n)) >= 1 && len([]rune(n)) <= 50 {
						role.Name = n
					}
				}
				if req.Color != nil && strings.TrimSpace(*req.Color) != "" {
					role.Color = strings.TrimSpace(*req.Color)
				}
				if req.Hoist != nil {
					role.Hoist = *req.Hoist
				}
				if req.Position != nil {
					role.Position = *req.Position
				}
				if req.Permissions != nil {
					role.Permissions = (*req.Permissions) & model.PermAll
				}
				_, _ = db.Exec("UPDATE community_roles SET name=?, color=?, hoist=?, position=?, permissions=? WHERE id=? AND community_id=?",
					role.Name, role.Color, role.Hoist, role.Position, role.Permissions, roleID, comm.ID)
			}
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			writeJSON(w, http.StatusOK, role)
			return
		}
		if r.Method == http.MethodDelete {
			if role.IsEveryone {
				writeErr(w, http.StatusBadRequest, "@everyone rolü silinemez.")
				return
			}
			if !canActOnRolePos(comm, bot.BotUsername, role.Position) {
				writeErr(w, http.StatusForbidden, "Bot, kendi en yüksek rolünün üstündeki veya eşit sıradaki rolleri silemez.")
				return
			}
			_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE role_id = ?", roleID)
			_, _ = db.Exec("DELETE FROM community_member_roles WHERE role_id = ? AND community_id = ?", roleID, comm.ID)
			_, _ = db.Exec("DELETE FROM community_roles WHERE id = ? AND community_id = ?", roleID, comm.ID)
			writeAuditLog(comm.ID, bot.BotUsername, "role_delete", role.Name, "Bot API v1")
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			writeJSON(w, http.StatusOK, map[string]any{"status": "deleted", "id": roleID})
			return
		}
	}

	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func resolveVoiceChannelForBot(comm model.Community, bot model.BotApp, reqChID int, forUser string) (int, string, int, string) {
	chID := reqChID
	if chID <= 0 && forUser != "" {
		uComm, uCh := hub.GetUserVoiceChannel(strings.ToLower(strings.TrimSpace(forUser)))
		if uComm == comm.ID && uCh > 0 {
			chID = uCh
		}
	}
	if chID <= 0 {
		chID = hub.GetVoiceChannelInCommunity(bot.BotUsername, comm.ID)
	}
	if chID <= 0 {
		return 0, "", http.StatusBadRequest, "Geçerli bir sesli kanal ID belirtin veya komutu sesli kanaldaki bir üye için çalıştırın."
	}
	var dbComm int
	var kind, name string
	if db.QueryRow("SELECT community_id, kind, name FROM community_channels WHERE id = ?", chID).Scan(&dbComm, &kind, &name) != nil || dbComm != comm.ID || kind != "voice" {
		return 0, "", http.StatusNotFound, "Sesli kanal bu toplulukta bulunamadı."
	}
	if !memberCanAccessChannel(comm, chID, bot.BotUsername, model.PermViewChannels) {
		return 0, "", http.StatusForbidden, "Botun bu sesli kanala erişim izni yok."
	}
	return chID, name, 0, ""
}

func joinBotToVoice(commID, chID int, bot model.BotApp) []model.VoiceParticipant {
	u, _ := fetchUserByUsername(bot.BotUsername)
	vDisp := u.DisplayName
	if nick := getMemberNicknameCached(commID, bot.BotUsername); nick != "" {
		vDisp = nick
	}
	prevComm, prevCh := hub.JoinVoice(commID, chID, model.VoiceParticipant{
		Username: bot.BotUsername, DisplayName: vDisp,
		AvatarURL: u.AvatarURL, AvatarColor: u.AvatarColor, IsBot: true,
	})
	if prevCh > 0 && prevCh != chID {
		botAudioRelay.StopForBot(prevCh, bot.BotUsername)
		hub.BroadcastToCommunity(prevComm, "voice_bot_stop", map[string]any{"community_id": prevComm, "channel_id": prevCh, "bot_username": bot.BotUsername})
		hub.BroadcastToCommunity(prevComm, "voice_roster", map[string]any{"community_id": prevComm, "channel_id": prevCh, "participants": hub.GetChannelVoice(prevCh)})
	}
	roster := hub.GetChannelVoice(chID)
	hub.BroadcastToCommunity(commID, "voice_roster", map[string]any{"community_id": commID, "channel_id": chID, "participants": roster})
	if botGW != nil {
		botGW.DispatchCommunityEvent(commID, 0, "VOICE_STATE_UPDATE", map[string]any{"guild_id": communityPublicIDByID(commID), "community_id": commID, "channel_id": chID, "old_channel_id": prevCh, "username": bot.BotUsername, "display_name": vDisp, "is_bot": true, "action": "join"})
	}
	return roster
}

func handleBotV1Voice(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp, parts []string) {
	if len(parts) == 3 && r.Method == http.MethodGet {
		rows, err := db.Query("SELECT id, name FROM community_channels WHERE community_id = ? AND kind = 'voice' ORDER BY position ASC, id ASC", comm.ID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer rows.Close()
		type vcInfo struct {
			ID           int                      `json:"id"`
			Name         string                   `json:"name"`
			Participants []model.VoiceParticipant `json:"participants"`
			Audio        *model.VoiceBotAudio     `json:"audio,omitempty"`
		}
		channels := []vcInfo{}
		for rows.Next() {
			var vc vcInfo
			if rows.Scan(&vc.ID, &vc.Name) == nil {
				vc.Participants = hub.GetChannelVoice(vc.ID)
				vc.Audio = hub.GetVoiceAudio(vc.ID)
				channels = append(channels, vc)
			}
		}
		botCh := hub.GetVoiceChannelInCommunity(bot.BotUsername, comm.ID)
		writeJSON(w, http.StatusOK, map[string]any{
			"community_id":   comm.ID,
			"bot_channel_id": botCh,
			"channels":       channels,
		})
		return
	}

	if r.Method != http.MethodPost || len(parts) != 4 {
		writeErr(w, http.StatusNotFound, "Bilinmeyen sesli kanal uç noktası.")
		return
	}

	switch parts[3] {
	case "join":
		var req struct {
			ChannelID int    `json:"channel_id"`
			Username  string `json:"username"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		chID, chName, code, errMsg := resolveVoiceChannelForBot(comm, bot, req.ChannelID, req.Username)
		if errMsg != "" {
			writeErr(w, code, errMsg)
			return
		}
		roster := joinBotToVoice(comm.ID, chID, bot)
		writeJSON(w, http.StatusOK, map[string]any{
			"community_id": comm.ID,
			"channel_id":   chID,
			"channel_name": chName,
			"participants": roster,
		})
		return

	case "play":
		var req struct {
			ChannelID   int     `json:"channel_id"`
			Username    string  `json:"username"`
			Mode        string  `json:"mode"`
			Query       string  `json:"query"`
			VideoID     string  `json:"video_id"`
			URL         string  `json:"url"`
			Title       string  `json:"title"`
			Text        string  `json:"text"`
			Lang        string  `json:"lang"`
			Rate        float64 `json:"rate"`
			Pitch       float64 `json:"pitch"`
			DurationSec float64 `json:"duration_sec"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		chID, _, code, errMsg := resolveVoiceChannelForBot(comm, bot, req.ChannelID, req.Username)
		if errMsg != "" {
			writeErr(w, code, errMsg)
			return
		}
		mode := strings.ToLower(strings.TrimSpace(req.Mode))
		if mode == "youtube" || strings.TrimSpace(req.Query) != "" || strings.TrimSpace(req.VideoID) != "" {
			writeErr(w, http.StatusBadRequest, "Bot API üzerinde YouTube araması/oynatması desteklenmez. Kendi ses akış URL'nizi (mode: 'audio', url) veya 'tts' modunu kullanın.")
			return
		}
		if mode == "" {
			if strings.TrimSpace(req.Text) != "" && strings.TrimSpace(req.URL) == "" {
				mode = "tts"
			} else {
				mode = "audio"
			}
		}
		if hub.GetVoiceChannelInCommunity(bot.BotUsername, comm.ID) != chID {
			joinBotToVoice(comm.ID, chID, bot)
		}

		nowMs := time.Now().UnixMilli()
		audio := model.VoiceBotAudio{
			ChannelID:   chID,
			CommunityID: comm.ID,
			BotUsername: bot.BotUsername,
			BotDisplay:  bot.DisplayName,
			Mode:        mode,
			DurationSec: req.DurationSec,
			StartedAtMs: nowMs,
			ServerNowMs: nowMs,
		}

		switch mode {
		case "tts":
			txt := textutil.TruncateRunes(strings.TrimSpace(req.Text), 500)
			if txt == "" {
				writeErr(w, http.StatusBadRequest, "TTS modu için 'text' alanı gereklidir (1-500 karakter).")
				return
			}
			audio.Text = txt
			audio.Lang = strings.TrimSpace(req.Lang)
			if audio.Lang == "" {
				audio.Lang = "tr-TR"
			}
			audio.Rate = req.Rate
			if audio.Rate < 0.5 || audio.Rate > 2.0 {
				audio.Rate = 1.0
			}
			audio.Pitch = req.Pitch
			if audio.Pitch < 0.5 || audio.Pitch > 2.0 {
				audio.Pitch = 1.0
			}
			audio.Title = textutil.TruncateRunes(strings.TrimSpace(req.Title), 120)
			// Ephemeral live utterance: NEVER stored in hub.voiceAudio so leaving/rejoining voice NEVER replays old TTS!
			hub.ClearVoiceAudioByBot(chID, bot.BotUsername)
			hub.BroadcastToCommunity(comm.ID, "voice_bot_speak", audio)
			writeJSON(w, http.StatusOK, audio)
			return

		case "audio":
			u := strings.TrimSpace(req.URL)
			if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "/uploads/") && !strings.HasPrefix(u, "/api/voice/bot-stream/") {
				writeErr(w, http.StatusBadRequest, "Geçerli bir doğrudan ses akışı URL'si (https://, http://, /uploads/ veya /api/voice/bot-stream/) girin.")
				return
			}
			lowU := strings.ToLower(u)
			if strings.Contains(lowU, "youtube.com") || strings.Contains(lowU, "youtu.be") {
				writeErr(w, http.StatusBadRequest, "YouTube linkleri Bot API üzerinden işlenmez. Ses akışını kendi sunucunuzdan doğrudan ses URL'si olarak sağlayın.")
				return
			}
			audio.URL = u
			audio.Title = textutil.TruncateRunes(strings.TrimSpace(req.Title), 140)
			if audio.Title == "" {
				audio.Title = "Bot Ses Akışı"
			}
			hub.SetVoiceAudio(chID, &audio)
			hub.BroadcastToCommunity(comm.ID, "voice_bot_play", audio)
			writeJSON(w, http.StatusOK, audio)
			return

		default:
			writeErr(w, http.StatusBadRequest, "Desteklenmeyen mode (audio | tts).")
			return
		}

	case "stream":
		handleBotV1VoiceStreamPush(w, r, comm, bot)
		return

	case "stop":
		var req struct {
			ChannelID int `json:"channel_id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		chID := req.ChannelID
		if chID <= 0 {
			chID = hub.GetVoiceChannelInCommunity(bot.BotUsername, comm.ID)
		}
		if chID > 0 {
			botAudioRelay.StopForBot(chID, bot.BotUsername)
			hub.ClearVoiceAudioByBot(chID, bot.BotUsername)
			hub.BroadcastToCommunity(comm.ID, "voice_bot_stop", map[string]any{
				"community_id": comm.ID, "channel_id": chID, "bot_username": bot.BotUsername,
			})
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "stopped", "channel_id": chID})
		return

	case "leave":
		cID, chID := hub.LeaveVoiceInCommunity(bot.BotUsername, comm.ID)
		if chID > 0 {
			botAudioRelay.StopForBot(chID, bot.BotUsername)
			hub.BroadcastToCommunity(cID, "voice_bot_stop", map[string]any{"community_id": cID, "channel_id": chID, "bot_username": bot.BotUsername})
			hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
			if botGW != nil {
				botGW.DispatchCommunityEvent(cID, 0, "VOICE_STATE_UPDATE", map[string]any{"guild_id": comm.PublicID, "community_id": cID, "channel_id": 0, "old_channel_id": chID, "username": bot.BotUsername, "is_bot": true, "action": "leave"})
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "left", "channel_id": chID})
		return
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen sesli kanal uç noktası.")
}
