package server

import (
	"encoding/json"
	"net/http"
	"strings"

	"wave/internal/model"
)

func buildListenFollowerProfiles(usernames []string) []map[string]any {
	out := make([]map[string]any, 0, len(usernames))
	for _, uname := range usernames {
		u, err := fetchUserByUsername(uname)
		if err != nil {
			continue
		}
		out = append(out, map[string]any{
			"username":            u.Username,
			"public_id":           u.PublicID,
			"display_name":        u.DisplayName,
			"avatar_url":          u.AvatarURL,
			"avatar_color":        u.AvatarColor,
			"active_avatar_decor": u.ActiveAvatarDecor,
			"status":              u.Status,
		})
	}
	return out
}

func pushListenRosterForHost(host string) {
	if host == "" {
		return
	}
	listeners := buildListenFollowerProfiles(hub.GetListenFollowers(host))
	hub.SendToUsers([]string{host}, "listen_sync_roster", map[string]any{
		"role":      "host",
		"host":      host,
		"listeners": listeners,
	})
}

func handleListenSyncConnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Birlikte dinlemek için giriş yapmalısınız.")
		return
	}
	var req struct {
		Host string `json:"host"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz bağlantı isteği.")
		return
	}
	host := strings.ToLower(strings.TrimSpace(req.Host))
	if host == "" || host == me {
		writeErr(w, http.StatusBadRequest, "Geçersiz yayıncı kullanıcı.")
		return
	}
	hostUser, err := fetchUserByUsername(host)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}

	prevHost := hub.JoinListenSync(me, host)
	pushListenRosterForHost(host)
	if prevHost != "" {
		pushListenRosterForHost(prevHost)
	}

	hostListeners := buildListenFollowerProfiles(hub.GetListenFollowers(host))
	myListeners := buildListenFollowerProfiles(hub.GetListenFollowers(me))
	hub.SendToUsers([]string{me}, "listen_sync_roster", map[string]any{
		"role":           "listener",
		"following_host": host,
		"host_user":      hostUser,
		"listeners":      myListeners,
	})

	writeJSON(w, http.StatusOK, map[string]any{
		"following_host": host,
		"host_user":      hostUser,
		"host_listeners": hostListeners,
		"my_listeners":   myListeners,
	})
}

func handleListenSyncDisconnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	prevHost := hub.LeaveListenSync(me)
	if prevHost != "" {
		pushListenRosterForHost(prevHost)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":    "disconnected",
		"prev_host": prevHost,
	})
}

func handleListenSyncState(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"following_host": "",
			"host_user":      nil,
			"listeners":      []map[string]any{},
		})
		return
	}
	followingHost := hub.GetListenHost(me)
	var hostUserPtr *model.User
	if followingHost != "" {
		if hu, err := fetchUserByUsername(followingHost); err == nil {
			hostUserPtr = &hu
		}
	}
	myListeners := buildListenFollowerProfiles(hub.GetListenFollowers(me))
	writeJSON(w, http.StatusOK, map[string]any{
		"following_host": followingHost,
		"host_user":      hostUserPtr,
		"listeners":      myListeners,
	})
}
