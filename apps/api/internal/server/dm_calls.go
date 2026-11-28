package server

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"sync"

	"wave/internal/model"
)

type DMCallRoom struct {
	Key          string                            `json:"key"`
	Caller       string                            `json:"caller"`
	Callee       string                            `json:"callee"`
	Status       string                            `json:"status"` // "ringing" | "active"
	Participants map[string]model.VoiceParticipant `json:"-"`
}

var (
	dmCallMu sync.RWMutex
	dmCalls  = make(map[string]*DMCallRoom) // sortedPairKey -> room
)

func dmPairKey(a, b string) string {
	a = strings.ToLower(strings.TrimSpace(a))
	b = strings.ToLower(strings.TrimSpace(b))
	if a < b {
		return a + "|" + b
	}
	return b + "|" + a
}

func dmCallParticipantsSlice(room *DMCallRoom) []model.VoiceParticipant {
	list := make([]model.VoiceParticipant, 0, len(room.Participants))
	for _, p := range room.Participants {
		list = append(list, p)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Username < list[j].Username })
	return list
}

func dmCallSnapshot(room *DMCallRoom) map[string]any {
	return map[string]any{
		"key":          room.Key,
		"caller":       room.Caller,
		"callee":       room.Callee,
		"status":       room.Status,
		"participants": dmCallParticipantsSlice(room),
	}
}

func leaveAllDMCallsForUser(me string) {
	dmCallMu.Lock()
	type endedNote struct {
		peer string
		snap map[string]any
		done bool
	}
	var notes []endedNote
	for k, room := range dmCalls {
		if room.Caller != me && room.Callee != me {
			continue
		}
		peer := room.Callee
		if peer == me {
			peer = room.Caller
		}
		delete(room.Participants, me)
		if len(room.Participants) == 0 || room.Status == "ringing" {
			delete(dmCalls, k)
			notes = append(notes, endedNote{peer: peer, snap: map[string]any{"key": k, "peer": me, "by": me}, done: true})
		} else {
			notes = append(notes, endedNote{peer: peer, snap: dmCallSnapshot(room), done: false})
		}
	}
	dmCallMu.Unlock()
	for _, n := range notes {
		if n.done {
			hub.SendToUsers([]string{n.peer}, "dm_call_ended", n.snap)
		} else {
			hub.SendToUsers([]string{n.peer}, "dm_call_roster", n.snap)
		}
	}
}

func handleDMCallSubroute(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Arama için giriş yapmalısınız.")
		return
	}
	action := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/dm/call/"), "/")

	if action == "active" && r.Method == http.MethodGet {
		dmCallMu.RLock()
		var active any = nil
		for _, room := range dmCalls {
			if room.Caller == me || room.Callee == me {
				active = dmCallSnapshot(room)
				break
			}
		}
		dmCallMu.RUnlock()
		writeJSON(w, http.StatusOK, map[string]any{"call": active})
		return
	}
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}

	var req struct {
		Peer          string          `json:"peer"`
		Action        string          `json:"action"`
		Muted         bool            `json:"muted"`
		Deafened      bool            `json:"deafened"`
		ScreenSharing bool            `json:"screen_sharing"`
		Signal        json.RawMessage `json:"signal"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Peer))

	switch action {
	case "start":
		if peer == "" || peer == me {
			writeErr(w, http.StatusBadRequest, "Geçersiz arama hedefi.")
			return
		}
		if bMe, bPeer := isBlockedEitherWay(me, peer); bMe || bPeer {
			writeErr(w, http.StatusForbidden, "Bu kullanıcıyla sesli arama başlatılamaz.")
			return
		}
		peerUser, err := fetchUserByUsername(peer)
		if err != nil || peerUser.IsBot {
			writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
			return
		}
		meUser, _ := fetchUserByUsername(me)
		leaveAllDMCallsForUser(me)
		key := dmPairKey(me, peer)

		dmCallMu.Lock()
		room := dmCalls[key]
		wasNew := false
		if room == nil {
			wasNew = true
			room = &DMCallRoom{
				Key: key, Caller: me, Callee: peer, Status: "ringing",
				Participants: make(map[string]model.VoiceParticipant),
			}
			dmCalls[key] = room
		}
		room.Participants[me] = model.VoiceParticipant{
			Username: me, DisplayName: meUser.DisplayName,
			AvatarURL: meUser.AvatarURL, AvatarColor: meUser.AvatarColor,
		}
		if len(room.Participants) >= 2 {
			room.Status = "active"
		}
		snap := dmCallSnapshot(room)
		dmCallMu.Unlock()

		if wasNew {
			hub.SendToUsers([]string{peer}, "dm_call_ring", map[string]any{
				"key": key, "caller": me, "caller_display": meUser.DisplayName,
				"caller_avatar": meUser.AvatarURL, "caller_color": meUser.AvatarColor,
				"call": snap,
			})
		}
		hub.SendToUsers([]string{me, peer}, "dm_call_roster", snap)
		writeJSON(w, http.StatusOK, snap)
		return

	case "respond":
		if peer == "" {
			writeErr(w, http.StatusBadRequest, "Hedef gerekli.")
			return
		}
		key := dmPairKey(me, peer)
		if req.Action == "decline" {
			dmCallMu.Lock()
			if room := dmCalls[key]; room != nil {
				delete(dmCalls, key)
			}
			dmCallMu.Unlock()
			hub.SendToUsers([]string{me, peer}, "dm_call_ended", map[string]any{"key": key, "peer": me, "reason": "declined"})
			writeJSON(w, http.StatusOK, map[string]string{"status": "declined"})
			return
		}
		meUser, _ := fetchUserByUsername(me)
		dmCallMu.Lock()
		room := dmCalls[key]
		if room == nil {
			dmCallMu.Unlock()
			writeErr(w, http.StatusNotFound, "Arama artık aktif değil.")
			return
		}
		room.Status = "active"
		room.Participants[me] = model.VoiceParticipant{
			Username: me, DisplayName: meUser.DisplayName,
			AvatarURL: meUser.AvatarURL, AvatarColor: meUser.AvatarColor,
		}
		snap := dmCallSnapshot(room)
		dmCallMu.Unlock()
		hub.SendToUsers([]string{me, peer}, "dm_call_roster", snap)
		writeJSON(w, http.StatusOK, snap)
		return

	case "leave":
		leaveAllDMCallsForUser(me)
		writeJSON(w, http.StatusOK, map[string]string{"status": "left"})
		return

	case "state":
		key := dmPairKey(me, peer)
		dmCallMu.Lock()
		room := dmCalls[key]
		if room != nil {
			if p, ok := room.Participants[me]; ok {
				p.Muted = req.Muted
				p.Deafened = req.Deafened
				p.ScreenSharing = req.ScreenSharing
				room.Participants[me] = p
			}
			snap := dmCallSnapshot(room)
			dmCallMu.Unlock()
			hub.SendToUsers([]string{room.Caller, room.Callee}, "dm_call_roster", snap)
			writeJSON(w, http.StatusOK, snap)
			return
		}
		dmCallMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]string{"status": "none"})
		return

	case "signal":
		if peer == "" || len(req.Signal) == 0 {
			writeErr(w, http.StatusBadRequest, "Geçersiz sinyal.")
			return
		}
		key := dmPairKey(me, peer)
		dmCallMu.RLock()
		room := dmCalls[key]
		ok := room != nil && (room.Caller == me || room.Callee == me)
		dmCallMu.RUnlock()
		if !ok {
			writeErr(w, http.StatusForbidden, "Aktif DM araması bulunamadı.")
			return
		}
		hub.SendToUsers([]string{peer}, "dm_call_signal", map[string]any{
			"from": me, "key": key, "signal": req.Signal,
		})
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		return
	}
	writeErr(w, http.StatusNotFound, "Bilinmeyen DM arama işlemi.")
}
