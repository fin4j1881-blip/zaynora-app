package server

import (
	"sort"
	"time"

	"wave/internal/model"
)

// ==================== VOICE CHANNEL ROSTERS ====================
func (h *Hub) JoinVoice(communityID, channelID int, p model.VoiceParticipant) (prevCommID, prevChID int) {
	if p.IsBot {
		// Bots can join one voice channel per community simultaneously without leaving other communities!
		prevCommID, prevChID = h.LeaveVoiceInCommunity(p.Username, communityID)
	} else {
		prevCommID, prevChID = h.LeaveVoice(p.Username)
	}

	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.voiceChannels[channelID]) == 0 {
		h.voiceStartedAt[channelID] = time.Now().UnixMilli()
	}
	if h.voiceChannels[channelID] == nil {
		h.voiceChannels[channelID] = make(map[string]model.VoiceParticipant)
	}
	h.voiceChannels[channelID][p.Username] = p
	h.voiceCommunity[channelID] = communityID
	return prevCommID, prevChID
}

func (h *Hub) LeaveVoiceInCommunity(username string, commID int) (int, int) {
	if username == "" || commID <= 0 {
		return 0, 0
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for chID, members := range h.voiceChannels {
		if h.voiceCommunity[chID] != commID {
			continue
		}
		if _, ok := members[username]; ok {
			delete(members, username)
			if byBot := h.voiceAudio[chID]; byBot != nil {
				delete(byBot, username)
				if len(byBot) == 0 {
					delete(h.voiceAudio, chID)
				}
			}
			if len(members) == 0 {
				delete(h.voiceChannels, chID)
				delete(h.voiceStartedAt, chID)
				delete(h.voiceAudio, chID)
			}
			return commID, chID
		}
	}
	return 0, 0
}

func (h *Hub) LeaveAllVoice(username string) [][2]int {
	if username == "" {
		return nil
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	var left [][2]int
	for chID, members := range h.voiceChannels {
		if _, ok := members[username]; ok {
			delete(members, username)
			commID := h.voiceCommunity[chID]
			if byBot := h.voiceAudio[chID]; byBot != nil {
				delete(byBot, username)
				if len(byBot) == 0 {
					delete(h.voiceAudio, chID)
				}
			}
			if len(members) == 0 {
				delete(h.voiceChannels, chID)
				delete(h.voiceStartedAt, chID)
				delete(h.voiceAudio, chID)
			}
			left = append(left, [2]int{commID, chID})
		}
	}
	return left
}

func (h *Hub) GetVoiceChannelInCommunity(username string, commID int) int {
	if username == "" || commID <= 0 {
		return 0
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for chID, members := range h.voiceChannels {
		if h.voiceCommunity[chID] == commID {
			if _, ok := members[username]; ok {
				return chID
			}
		}
	}
	return 0
}

func (h *Hub) LeaveVoice(username string) (communityID, channelID int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for chID, members := range h.voiceChannels {
		if _, ok := members[username]; ok {
			delete(members, username)
			commID := h.voiceCommunity[chID]
			if byBot := h.voiceAudio[chID]; byBot != nil {
				delete(byBot, username)
				if len(byBot) == 0 {
					delete(h.voiceAudio, chID)
				}
			}
			if len(members) == 0 {
				delete(h.voiceChannels, chID)
				delete(h.voiceStartedAt, chID)
				delete(h.voiceAudio, chID)
			}
			return commID, chID
		}
	}
	return 0, 0
}

func (h *Hub) EvictVoiceChannel(channelID int) (int, []string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	commID := h.voiceCommunity[channelID]
	members := h.voiceChannels[channelID]
	evicted := make([]string, 0, len(members))
	for uname := range members {
		evicted = append(evicted, uname)
	}
	delete(h.voiceChannels, channelID)
	delete(h.voiceCommunity, channelID)
	delete(h.voiceStartedAt, channelID)
	delete(h.voiceAudio, channelID)
	return commID, evicted
}

func (h *Hub) SetVoiceAudio(channelID int, a *model.VoiceBotAudio) {
	if channelID <= 0 || a == nil || a.Mode == "tts" {
		return // Ephemeral TTS is NEVER persisted for replay on voice re-join
	}
	copyVal := *a
	h.mu.Lock()
	if h.voiceAudio[channelID] == nil {
		h.voiceAudio[channelID] = make(map[string]*model.VoiceBotAudio)
	}
	h.voiceAudio[channelID][copyVal.BotUsername] = &copyVal
	h.mu.Unlock()
}

func (h *Hub) ClearVoiceAudio(channelID int) {
	h.mu.Lock()
	delete(h.voiceAudio, channelID)
	h.mu.Unlock()
}

func (h *Hub) ClearVoiceAudioByBot(channelID int, botUsername string) {
	h.mu.Lock()
	if byBot := h.voiceAudio[channelID]; byBot != nil {
		if botUsername == "" {
			delete(h.voiceAudio, channelID)
		} else {
			delete(byBot, botUsername)
			if len(byBot) == 0 {
				delete(h.voiceAudio, channelID)
			}
		}
	}
	h.mu.Unlock()
}

func isVoiceAudioExpired(a *model.VoiceBotAudio, nowMs int64) bool {
	if a == nil || a.Mode == "tts" {
		return true
	}
	elapsedMs := nowMs - a.StartedAtMs
	if a.DurationSec > 0 && float64(elapsedMs)/1000.0 > a.DurationSec+2.5 {
		return true
	}
	if elapsedMs > int64(botStreamTTL/time.Millisecond) {
		return true
	}
	if a.StreamID != "" && botAudioRelay.Get(a.StreamID) == nil {
		return true
	}
	return false
}

func (h *Hub) GetVoiceAudios(channelID int) []model.VoiceBotAudio {
	nowMs := time.Now().UnixMilli()
	h.mu.Lock()
	defer h.mu.Unlock()
	byBot := h.voiceAudio[channelID]
	if len(byBot) == 0 {
		return nil
	}
	out := make([]model.VoiceBotAudio, 0, len(byBot))
	for bName, a := range byBot {
		if isVoiceAudioExpired(a, nowMs) {
			delete(byBot, bName)
			continue
		}
		cp := *a
		cp.ServerNowMs = nowMs
		out = append(out, cp)
	}
	if len(byBot) == 0 {
		delete(h.voiceAudio, channelID)
	}
	return out
}

func (h *Hub) GetVoiceAudio(channelID int) *model.VoiceBotAudio {
	list := h.GetVoiceAudios(channelID)
	if len(list) == 0 {
		return nil
	}
	latest := list[0]
	for _, a := range list[1:] {
		if a.StartedAtMs > latest.StartedAtMs {
			latest = a
		}
	}
	return &latest
}

func (h *Hub) GetUserVoiceChannel(username string) (communityID, channelID int) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for chID, members := range h.voiceChannels {
		if _, ok := members[username]; ok {
			return h.voiceCommunity[chID], chID
		}
	}
	return 0, 0
}

func (h *Hub) UpdateVoiceState(username string, muted, deafened, screenSharing bool) (communityID, channelID int, ok bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for chID, members := range h.voiceChannels {
		if p, exists := members[username]; exists {
			p.Muted = muted || p.ServerMuted
			p.Deafened = deafened || p.ServerDeafened
			p.ScreenSharing = screenSharing
			members[username] = p
			return h.voiceCommunity[chID], chID, true
		}
	}
	return 0, 0, false
}

func (h *Hub) ModerateVoiceParticipant(commID int, username string, serverMuted, serverDeafened *bool) (channelID int, ok bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for chID, members := range h.voiceChannels {
		if h.voiceCommunity[chID] != commID {
			continue
		}
		if p, exists := members[username]; exists {
			if serverMuted != nil {
				p.ServerMuted = *serverMuted
				if *serverMuted {
					p.Muted = true
				} else {
					p.Muted = false
				}
			}
			if serverDeafened != nil {
				p.ServerDeafened = *serverDeafened
				if *serverDeafened {
					p.Deafened = true
				} else {
					p.Deafened = false
				}
			}
			members[username] = p
			return chID, true
		}
	}
	return 0, false
}

func (h *Hub) UpdateVoiceDisplayName(commID int, username, displayName string) (channelID int, ok bool) {
	if commID <= 0 || username == "" || displayName == "" {
		return 0, false
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for chID, members := range h.voiceChannels {
		if h.voiceCommunity[chID] != commID {
			continue
		}
		if p, exists := members[username]; exists {
			p.DisplayName = displayName
			members[username] = p
			return chID, true
		}
	}
	return 0, false
}

func (h *Hub) GetChannelVoice(channelID int) []model.VoiceParticipant {
	h.mu.RLock()
	defer h.mu.RUnlock()
	members := h.voiceChannels[channelID]
	list := make([]model.VoiceParticipant, 0, len(members))
	for _, p := range members {
		list = append(list, p)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Username < list[j].Username })
	return list
}

func (h *Hub) GetChannelVoiceStarted(channelID int) int64 {
	h.mu.RLock()
	defer h.mu.RUnlock()
	if len(h.voiceChannels[channelID]) == 0 {
		return 0
	}
	return h.voiceStartedAt[channelID]
}

func (h *Hub) GetCommunityVoiceStarted(channelIDs []int) map[int]int64 {
	h.mu.RLock()
	defer h.mu.RUnlock()
	out := make(map[int]int64, len(channelIDs))
	for _, id := range channelIDs {
		if len(h.voiceChannels[id]) > 0 {
			if ts := h.voiceStartedAt[id]; ts > 0 {
				out[id] = ts
			}
		}
	}
	return out
}

func (h *Hub) GetCommunityVoice(channelIDs []int) map[int][]model.VoiceParticipant {
	out := make(map[int][]model.VoiceParticipant, len(channelIDs))
	for _, id := range channelIDs {
		out[id] = h.GetChannelVoice(id)
	}
	return out
}

type VoiceChannelSnapshot struct {
	CommunityID  int
	Participants []model.VoiceParticipant
}

func (h *Hub) SnapshotAllVoice() map[int]VoiceChannelSnapshot {
	h.mu.RLock()
	defer h.mu.RUnlock()
	out := make(map[int]VoiceChannelSnapshot)
	for chID, members := range h.voiceChannels {
		if len(members) == 0 {
			continue
		}
		list := make([]model.VoiceParticipant, 0, len(members))
		for _, p := range members {
			list = append(list, p)
		}
		out[chID] = VoiceChannelSnapshot{CommunityID: h.voiceCommunity[chID], Participants: list}
	}
	return out
}
