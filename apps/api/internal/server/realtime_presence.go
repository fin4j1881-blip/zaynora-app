package server

import "time"

func (h *Hub) Register(c *SSEClient) {
	h.mu.Lock()
	h.clients[c] = true
	if c.username != "" {
		if t, ok := h.offlineTimers[c.username]; ok {
			t.Stop()
			delete(h.offlineTimers, c.username)
		}
	}
	h.mu.Unlock()

	if c.username != "" && h.db != nil {
		var pref string
		err := h.db.QueryRow("SELECT preferred_status FROM users WHERE username = ?", c.username).Scan(&pref)
		if err == nil {
			target := "online"
			if pref == "dnd" {
				target = "dnd"
			} else if pref == "offline" {
				target = "offline"
			}
			res, _ := h.db.Exec("UPDATE users SET status = ? WHERE username = ? AND status <> ?", target, c.username, target)
			if res != nil {
				if aff, _ := res.RowsAffected(); aff > 0 {
					h.Broadcast("users_changed", map[string]string{"username": c.username})
				}
			}
		}
	}
}

func (h *Hub) Unregister(c *SSEClient) {
	h.mu.Lock()
	delete(h.clients, c)
	close(c.ch)

	stillConnected := false
	stillInRoom := false
	for other := range h.clients {
		if c.username != "" && other.username == c.username {
			stillConnected = true
			if c.roomID > 0 && other.roomID == c.roomID {
				stillInRoom = true
			}
		}
	}

	if c.username != "" && !stillConnected {
		username := c.username
		if existing, ok := h.offlineTimers[username]; ok {
			existing.Stop()
		}
		h.offlineTimers[username] = time.AfterFunc(2500*time.Millisecond, func() {
			h.mu.Lock()
			active := false
			for cl := range h.clients {
				if cl.username == username {
					active = true
					break
				}
			}
			delete(h.offlineTimers, username)
			h.mu.Unlock()

			if !active {
				h.cleanupUserDeparture(username)
			}
		})
	}
	h.mu.Unlock()

	if c.username != "" && c.roomID > 0 && !stillInRoom && h.db != nil {
		h.db.Exec("UPDATE users SET current_room_id = 0 WHERE username = ? AND current_room_id = ?", c.username, c.roomID)
		h.Broadcast("rooms_changed", nil)
		h.Broadcast("users_changed", map[string]string{"username": c.username})
	}
}

func (h *Hub) cleanupUserDeparture(username string) {
	if username == "" || h.db == nil {
		return
	}
	_, _ = h.db.Exec(`UPDATE users SET status='offline', current_room_id=0,
		media_id='', media_title='', media_author='', media_thumb='', media_duration='',
		media_started_at=0, media_duration_sec=0, media_position_sec=0, media_is_paused=0, media_started_at_ms=0
		WHERE username=?`, username)
	closeHostedRooms(username)

	if commID, chID := h.LeaveVoice(username); chID > 0 && commID > 0 {
		h.BroadcastToCommunity(commID, "voice_roster", map[string]any{
			"community_id": commID,
			"channel_id":   chID,
			"participants": h.GetChannelVoice(chID),
		})
	}
	leaveAllDMCallsForUser(username)
	if prevHost := h.LeaveListenSync(username); prevHost != "" {
		pushListenRosterForHost(prevHost)
	}
	if followers := h.DisconnectHostListeners(username); len(followers) > 0 {
		h.SendToUsers(followers, "listen_sync_roster", map[string]any{
			"role":           "listener",
			"following_host": "",
			"reason":         "host_offline",
			"offline_host":   username,
		})
	}
	h.Broadcast("users_changed", map[string]string{"username": username})
	h.Broadcast("rooms_changed", nil)
}

func (h *Hub) ForceOffline(username string) {
	if username == "" {
		return
	}
	h.mu.Lock()
	if t, ok := h.offlineTimers[username]; ok {
		t.Stop()
		delete(h.offlineTimers, username)
	}
	h.mu.Unlock()
	h.cleanupUserDeparture(username)
}

func (h *Hub) RenameUser(oldUsername, newUsername string) {
	if oldUsername == "" || newUsername == "" || oldUsername == newUsername {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if t, ok := h.offlineTimers[oldUsername]; ok {
		t.Stop()
		delete(h.offlineTimers, oldUsername)
	}
	for cl := range h.clients {
		if cl.username == oldUsername {
			cl.username = newUsername
		}
	}
	for chID, members := range h.voiceChannels {
		if vp, ok := members[oldUsername]; ok {
			delete(members, oldUsername)
			vp.Username = newUsername
			members[newUsername] = vp
			h.voiceChannels[chID] = members
		}
	}
	if host, ok := h.listenHostOf[oldUsername]; ok {
		delete(h.listenHostOf, oldUsername)
		h.listenHostOf[newUsername] = host
	}
	for listener, host := range h.listenHostOf {
		if host == oldUsername {
			h.listenHostOf[listener] = newUsername
		}
	}
	if followers, ok := h.listenFollowers[oldUsername]; ok {
		delete(h.listenFollowers, oldUsername)
		h.listenFollowers[newUsername] = followers
	}
	for host, followers := range h.listenFollowers {
		if followers[oldUsername] {
			delete(followers, oldUsername)
			followers[newUsername] = true
			h.listenFollowers[host] = followers
		}
	}
}
