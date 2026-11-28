package server

import (
	"encoding/json"
	"net/http"
	"strings"
	"unicode"

	"wave/internal/model"
	"wave/internal/textutil"
)

func sanitizeTextInput(s string, maxRunes int) string {
	var b strings.Builder
	for _, r := range strings.TrimSpace(s) {
		if r == '\u200B' || r == '\u200C' || r == '\u200D' || r == '\uFEFF' || (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069) {
			continue
		}
		if unicode.IsControl(r) && r != '\n' {
			continue
		}
		b.WriteRune(r)
	}
	out := strings.TrimSpace(b.String())
	if maxRunes > 0 {
		out = textutil.TruncateRunes(out, maxRunes)
	}
	return out
}

func handleMemberNickname(w http.ResponseWriter, r *http.Request, comm model.Community, target, actor string, isBotActor bool) {
	if r.Method != http.MethodPut && r.Method != http.MethodPatch && r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	target = strings.ToLower(strings.TrimSpace(target))
	if !isCommunityMember(comm.ID, target) {
		writeErr(w, http.StatusNotFound, "Hedef üye bu toplulukta değil.")
		return
	}
	isSelf := actor == target
	isOwner := actor == comm.OwnerUsername
	if !isOwner && !isSelf && !memberHasPerm(comm, actor, model.PermManageNicknames) {
		writeErr(w, http.StatusForbidden, "Takma ad değiştirmek için 'Takma Adları Yönet' yetkisi gerekir.")
		return
	}
	if target == comm.OwnerUsername && !isOwner {
		writeErr(w, http.StatusForbidden, "Sunucu kurucusunun takma adı yalnızca kendisi tarafından değiştirilebilir.")
		return
	}
	if !isOwner && !isSelf && !canActOnMemberHierarchy(comm, actor, target) {
		writeErr(w, http.StatusForbidden, "Senden yüksek veya eşit roldeki bir üyenin takma adını değiştiremezsin.")
		return
	}
	var req struct {
		Nickname string `json:"nickname"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz takma ad verisi.")
		return
	}
	nick := sanitizeTextInput(strings.ReplaceAll(req.Nickname, "\n", " "), 32)
	if _, err := db.Exec("UPDATE community_members SET nickname = ? WHERE community_id = ? AND username = ?", nick, comm.ID, target); err != nil {
		writeErr(w, http.StatusInternalServerError, "Takma ad güncellenemedi.")
		return
	}
	invalidateCommunityCaches(comm.ID)
	effName := nick
	if effName == "" {
		if tu, err := fetchUserByUsername(target); err == nil && tu.DisplayName != "" {
			effName = tu.DisplayName
		} else {
			effName = target
		}
	}
	if chID, inVoice := hub.UpdateVoiceDisplayName(comm.ID, target, effName); inVoice {
		hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{
			"community_id": comm.ID, "channel_id": chID, "participants": hub.GetChannelVoice(chID),
		})
	}
	writeAuditLog(comm.ID, actor, "nickname_change", target, nick)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	if botGW != nil {
		botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_UPDATE", map[string]any{
			"guild_id": comm.PublicID, "community_id": comm.ID, "username": target, "nickname": nick, "display_name": effName,
		})
	}
	if isBotActor {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "username": target, "nickname": nick, "display_name": effName})
		return
	}
	detail, _ := fetchCommunityDetail(comm.PublicID, actor)
	writeJSON(w, http.StatusOK, detail)
}
