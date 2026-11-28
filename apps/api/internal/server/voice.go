package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/model"
)

// ==================== WEBRTC VOICE SIGNALING ====================
func handleRTCVoiceJoin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Sesli kanala girmek için giriş yapmalısınız.")
		return
	}
	var req struct {
		ChannelID int  `json:"channel_id"`
		Muted     bool `json:"muted"`
		Deafened  bool `json:"deafened"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	commID, kind, chOk := getChannelMetaCached(req.ChannelID)
	if !chOk || kind != "voice" {
		writeErr(w, http.StatusNotFound, "Sesli kanal bulunamadı.")
		return
	}
	comm, err := fetchCommunityByID(commID)
	if err != nil || !memberCanAccessChannel(comm, req.ChannelID, me, model.PermViewChannels) || !memberCanAccessChannel(comm, req.ChannelID, me, model.PermConnect) {
		writeErr(w, http.StatusForbidden, "Bu sesli odaya bağlanma izniniz yok.")
		return
	}
	if !memberCanAccessChannel(comm, req.ChannelID, me, model.PermSpeak) {
		req.Muted = true
	}
	u, _ := getUserCardCached(me)
	vDisp := u.DisplayName
	if nick := getMemberNicknameCached(commID, me); nick != "" {
		vDisp = nick
	}
	prevComm, prevCh := hub.JoinVoice(commID, req.ChannelID, model.VoiceParticipant{
		Username: me, DisplayName: vDisp, AvatarURL: u.AvatarURL, AvatarColor: u.AvatarColor,
		Muted: req.Muted, Deafened: req.Deafened,
	})
	if prevCh > 0 && prevCh != req.ChannelID {
		hub.BroadcastToCommunity(prevComm, "voice_roster", map[string]any{"community_id": prevComm, "channel_id": prevCh, "participants": hub.GetChannelVoice(prevCh), "started_at_ms": hub.GetChannelVoiceStarted(prevCh)})
		if botGW != nil && prevComm != commID {
			botGW.DispatchCommunityEvent(prevComm, 0, "VOICE_STATE_UPDATE", map[string]any{"guild_id": communityPublicIDByID(prevComm), "community_id": prevComm, "channel_id": 0, "old_channel_id": prevCh, "username": me, "action": "leave"})
		}
	}
	roster := hub.GetChannelVoice(req.ChannelID)
	startedMs := hub.GetChannelVoiceStarted(req.ChannelID)
	hub.BroadcastToCommunity(commID, "voice_roster", map[string]any{"community_id": commID, "channel_id": req.ChannelID, "participants": roster, "started_at_ms": startedMs})
	if botGW != nil {
		botGW.DispatchCommunityEvent(commID, 0, "VOICE_STATE_UPDATE", map[string]any{"guild_id": communityPublicIDByID(commID), "community_id": commID, "channel_id": req.ChannelID, "old_channel_id": prevCh, "username": me, "display_name": vDisp, "muted": req.Muted, "deafened": req.Deafened, "action": "join"})
	}
	writeJSON(w, http.StatusOK, map[string]any{"community_id": commID, "channel_id": req.ChannelID, "participants": roster, "started_at_ms": startedMs, "voice_audio": hub.GetVoiceAudio(req.ChannelID), "voice_audios": hub.GetVoiceAudios(req.ChannelID)})
}

func handleRTCVoiceLeave(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	var commID, chID int
	roster := []model.VoiceParticipant{}
	if me != "" {
		commID, chID = hub.LeaveVoice(me)
		if chID > 0 {
			roster = hub.GetChannelVoice(chID)
			hub.BroadcastToCommunity(commID, "voice_roster", map[string]any{"community_id": commID, "channel_id": chID, "participants": roster, "started_at_ms": hub.GetChannelVoiceStarted(chID)})
			if botGW != nil {
				botGW.DispatchCommunityEvent(commID, 0, "VOICE_STATE_UPDATE", map[string]any{"guild_id": communityPublicIDByID(commID), "community_id": commID, "channel_id": 0, "old_channel_id": chID, "username": me, "action": "leave"})
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "left", "community_id": commID, "channel_id": chID, "participants": roster})
}

func handleRTCVoiceState(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var req struct {
		Muted         bool `json:"muted"`
		Deafened      bool `json:"deafened"`
		ScreenSharing bool `json:"screen_sharing"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	curCommID, curChID := hub.GetUserVoiceChannel(me)
	if curChID > 0 {
		if curComm, err := fetchCommunityByID(curCommID); err == nil {
			// Check PermSpeak: if not allowed to speak, enforce muted
			if !req.Muted && !memberCanAccessChannel(curComm, curChID, me, model.PermSpeak) {
				req.Muted = true
			}
			// Check PermScreenShare: if not allowed to share screen, disallow screenSharing
			if req.ScreenSharing && !memberCanAccessChannel(curComm, curChID, me, model.PermScreenShare) {
				req.ScreenSharing = false
			}
		}
	}
	var commID, chID int
	var ok bool
	roster := []model.VoiceParticipant{}
	if commID, chID, ok = hub.UpdateVoiceState(me, req.Muted, req.Deafened, req.ScreenSharing); ok {
		roster = hub.GetChannelVoice(chID)
		hub.BroadcastToCommunity(commID, "voice_roster", map[string]any{"community_id": commID, "channel_id": chID, "participants": roster})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":       "ok",
		"community_id": commID,
		"channel_id":   chID,
		"participants": roster,
	})
}

func handleRTCSignal(w http.ResponseWriter, r *http.Request) {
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
		To        string          `json:"to"`
		ChannelID int             `json:"channel_id"`
		Signal    json.RawMessage `json:"signal"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.To == "" || req.ChannelID <= 0 {
		writeErr(w, http.StatusBadRequest, "Geçersiz sinyal.")
		return
	}
	commID, kind, chOk := getChannelMetaCached(req.ChannelID)
	if !chOk || kind != "voice" {
		writeErr(w, http.StatusNotFound, "Sesli kanal bulunamadı.")
		return
	}
	if isMem, isBan := getCommunityMemberAndBanStatusCached(commID, me); !isMem || isBan {
		writeErr(w, http.StatusForbidden, "Bu sesli kanal için yetkiniz yok.")
		return
	}
	hub.SendToUsers([]string{req.To}, "rtc_signal", map[string]any{
		"from":       me,
		"channel_id": req.ChannelID,
		"signal":     req.Signal,
	})
	writeJSON(w, http.StatusOK, map[string]string{"status": "relayed"})
}

func handleCommunityVoiceKick(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || !memberHasPerm(comm, me, model.PermDisconnectMembers) {
		writeErr(w, http.StatusForbidden, "Sesli kanaldan atma yetkiniz yok.")
		return
	}
	var req struct {
		Username string `json:"username"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if target == "" || target == comm.OwnerUsername {
		writeErr(w, http.StatusBadRequest, "Bu kullanıcı sesten atılamaz.")
		return
	}
	cid, chid := hub.LeaveVoice(target)
	if chid > 0 && cid == comm.ID {
		hub.ClearVoiceAudioByBot(chid, target)
		hub.BroadcastToCommunity(cid, "voice_bot_stop", map[string]any{"community_id": cid, "channel_id": chid, "bot_username": target})
		hub.BroadcastToCommunity(cid, "voice_roster", map[string]any{"community_id": cid, "channel_id": chid, "participants": hub.GetChannelVoice(chid)})
		hub.SendToUsers([]string{target}, "voice_kicked", map[string]any{"community_id": cid, "channel_id": chid, "by": me})
		writeAuditLog(comm.ID, me, "voice_kick", target, "Sesli kanaldan çıkarıldı")
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleVoiceModerate(w http.ResponseWriter, r *http.Request, comm model.Community, actor string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Username       string `json:"username"`
		ServerMuted    *bool  `json:"server_muted"`
		ServerDeafened *bool  `json:"server_deafened"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz ses moderasyon isteği.")
		return
	}
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if target == "" || !isCommunityMember(comm.ID, target) {
		writeErr(w, http.StatusBadRequest, "Geçersiz hedef üye.")
		return
	}
	if target == comm.OwnerUsername && actor != comm.OwnerUsername {
		writeErr(w, http.StatusForbidden, "Sunucu kurucusunun sesi kapatılamaz.")
		return
	}
	if actor != comm.OwnerUsername && !canActOnMemberHierarchy(comm, actor, target) {
		writeErr(w, http.StatusForbidden, "Senden yüksek veya eşit roldeki bir üyenin sesini yönetemezsin.")
		return
	}
	if req.ServerMuted != nil && !memberHasPerm(comm, actor, model.PermMuteMembers) {
		writeErr(w, http.StatusForbidden, "Üyeleri susturmak için 'Üyeleri Sustur' yetkisi gerekir.")
		return
	}
	if req.ServerDeafened != nil && !memberHasPerm(comm, actor, model.PermDeafenMembers) {
		writeErr(w, http.StatusForbidden, "Hoparlörü kapatmak için 'Üyeleri Sağırlaştır' yetkisi gerekir.")
		return
	}
	chID, ok := hub.ModerateVoiceParticipant(comm.ID, target, req.ServerMuted, req.ServerDeafened)
	if !ok {
		writeErr(w, http.StatusBadRequest, "Hedef kullanıcı şu an bu sunucuda sesli kanalda değil.")
		return
	}
	hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{
		"community_id": comm.ID,
		"channel_id":   chID,
		"participants": hub.GetChannelVoice(chID),
	})
	hub.SendToUsers([]string{target}, "voice_moderated", map[string]any{
		"community_id":    comm.ID,
		"channel_id":      chID,
		"server_muted":    req.ServerMuted,
		"server_deafened": req.ServerDeafened,
		"by":              actor,
	})
	note := "Ses durumu güncellendi"
	if req.ServerMuted != nil {
		if *req.ServerMuted {
			note = "Sunucuda mikrofon susturuldu"
		} else {
			note = "Sunucu susturması kaldırıldı"
		}
	}
	if req.ServerDeafened != nil {
		if *req.ServerDeafened {
			note = "Sunucuda hoparlör kapatıldı"
		} else {
			note = "Sunucu sağırlaştırması kaldırıldı"
		}
	}
	writeAuditLog(comm.ID, actor, "voice_moderate", target, note)
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "channel_id": chID})
}

func handleCommunityVoiceMove(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || !memberHasPerm(comm, me, model.PermMoveMembers) {
		writeErr(w, http.StatusForbidden, "Üyeleri taşımak için 'Üyeleri Taşı' yetkisine sahip olmalısınız.")
		return
	}
	var req struct {
		Username        string `json:"username"`
		TargetChannelID int    `json:"target_channel_id"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz taşıma isteği.")
		return
	}
	target := strings.ToLower(strings.TrimSpace(req.Username))
	if target == "" || req.TargetChannelID <= 0 {
		writeErr(w, http.StatusBadRequest, "Hedef üye ve sesli kanal belirtilmelidir.")
		return
	}
	var targetKind, targetName string
	if db.QueryRow("SELECT kind, name FROM community_channels WHERE id = ? AND community_id = ?", req.TargetChannelID, comm.ID).Scan(&targetKind, &targetName) != nil || targetKind != "voice" {
		writeErr(w, http.StatusNotFound, "Hedef sesli kanal bulunamadı.")
		return
	}
	if !memberCanAccessChannel(comm, req.TargetChannelID, me, model.PermMoveMembers) {
		writeErr(w, http.StatusForbidden, "Hedef sesli kanalda üye taşıma yetkiniz yok.")
		return
	}
	curCommID, curChID := hub.GetUserVoiceChannel(target)
	if curCommID != comm.ID || curChID <= 0 {
		writeErr(w, http.StatusBadRequest, "Bu kullanıcı şu an bu sunucuda sesli kanalda değil.")
		return
	}
	if curChID == req.TargetChannelID {
		writeJSON(w, http.StatusOK, map[string]string{"status": "same"})
		return
	}
	var existing model.VoiceParticipant
	found := false
	for _, p := range hub.GetChannelVoice(curChID) {
		if p.Username == target {
			existing = p
			found = true
			break
		}
	}
	if !found {
		u, _ := fetchUserByUsername(target)
		existing = model.VoiceParticipant{Username: target, DisplayName: u.DisplayName, AvatarURL: u.AvatarURL, AvatarColor: u.AvatarColor, IsBot: u.IsBot}
	}
	if existing.IsBot {
		hub.ClearVoiceAudioByBot(curChID, target)
		hub.BroadcastToCommunity(comm.ID, "voice_bot_stop", map[string]any{"community_id": comm.ID, "channel_id": curChID, "bot_username": target})
	}
	_, _ = hub.JoinVoice(comm.ID, req.TargetChannelID, existing)
	hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": curChID, "participants": hub.GetChannelVoice(curChID)})
	hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": req.TargetChannelID, "participants": hub.GetChannelVoice(req.TargetChannelID)})
	hub.SendToUsers([]string{target}, "voice_moved", map[string]any{
		"community_id":    comm.ID,
		"public_id":       comm.PublicID,
		"community_name":  comm.Name,
		"from_channel_id": curChID,
		"to_channel_id":   req.TargetChannelID,
		"channel_name":    targetName,
		"by":              me,
	})
	writeAuditLog(comm.ID, me, "voice_move", target, "Taşındı -> #"+targetName+" ("+strconv.Itoa(req.TargetChannelID)+")")
	writeJSON(w, http.StatusOK, map[string]any{"status": "moved", "to_channel_id": req.TargetChannelID, "time": time.Now().Unix()})
}
