package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/database"
	"wave/internal/media"
	"wave/internal/model"
)

func isDirectVideoURL(input string) bool {
	s := strings.TrimSpace(strings.ToLower(input))
	if !strings.HasPrefix(s, "http://") && !strings.HasPrefix(s, "https://") {
		return false
	}
	noQuery := strings.Split(s, "?")[0]
	return strings.HasSuffix(noQuery, ".mp4") || strings.HasSuffix(noQuery, ".webm") || strings.HasSuffix(noQuery, ".ogg")
}

// closeHostedRooms closes every active room created by username when they disconnect/logout.
func closeHostedRooms(username string) {
	if username == "" || db == nil {
		return
	}
	rows, err := db.Query("SELECT id FROM rooms WHERE host_username = ?", username)
	if err != nil {
		return
	}
	var ids []int
	for rows.Next() {
		var rid int
		if rows.Scan(&rid) == nil {
			ids = append(ids, rid)
		}
	}
	rows.Close()

	for _, rid := range ids {
		_, _ = db.Exec("UPDATE users SET current_room_id = 0 WHERE current_room_id = ?", rid)
		_, _ = db.Exec("DELETE FROM room_messages WHERE room_id = ?", rid)
		_, _ = db.Exec("DELETE FROM room_queue WHERE room_id = ?", rid)
		_, _ = db.Exec("DELETE FROM room_kicks WHERE room_id = ?", rid)
		_, _ = db.Exec("DELETE FROM rooms WHERE id = ?", rid)
		hub.BroadcastToRoom(rid, "room_closed", map[string]int{"room_id": rid})
	}
}

func fetchRoomParticipants() map[int][]model.RoomParticipant {
	partMap := make(map[int][]model.RoomParticipant)
	rows, err := db.Query("SELECT current_room_id, username, display_name, avatar_url, avatar_color, active_avatar_decor, status FROM users WHERE current_room_id > 0 AND status <> 'offline'")
	if err != nil {
		return partMap
	}
	defer rows.Close()
	for rows.Next() {
		var rid int
		var p model.RoomParticipant
		if rows.Scan(&rid, &p.Username, &p.DisplayName, &p.AvatarURL, &p.AvatarColor, &p.ActiveAvatarDecor, &p.Status) == nil {
			partMap[rid] = append(partMap[rid], p)
		}
	}
	return partMap
}

func fetchAllRooms() ([]model.Room, error) {
	partMap := fetchRoomParticipants()
	rows, err := db.Query(`SELECT r.id, r.title, r.description, r.category, r.room_mode, r.max_listeners, r.host_username,
		COALESCE(u.display_name, r.host_username), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'),
		r.media_id, r.media_title, r.media_author, r.media_thumb, r.media_started_at, r.is_paused
		FROM rooms r LEFT JOIN users u ON u.username = r.host_username ORDER BY r.id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var list []model.Room
	for rows.Next() {
		var rm model.Room
		if rows.Scan(&rm.ID, &rm.Title, &rm.Description, &rm.Category, &rm.RoomMode, &rm.MaxListeners, &rm.HostUsername,
			&rm.HostDisplayName, &rm.HostAvatarURL, &rm.HostAvatarColor,
			&rm.MediaID, &rm.MediaTitle, &rm.MediaAuthor, &rm.MediaThumb, &rm.MediaStartedAt, &rm.IsPaused) == nil {
			if rm.RoomMode == "" {
				rm.RoomMode = "music"
			}
			parts := partMap[rm.ID]
			if parts == nil {
				parts = []model.RoomParticipant{}
			}
			rm.Participants = parts
			rm.ListenersCount = len(parts)
			list = append(list, rm)
		}
	}
	if list == nil {
		list = []model.Room{}
	}
	return list, nil
}

func fetchRoomByID(roomID int) (model.Room, error) {
	partMap := fetchRoomParticipants()
	var rm model.Room
	err := db.QueryRow(`SELECT r.id, r.title, r.description, r.category, r.room_mode, r.max_listeners, r.host_username,
		COALESCE(u.display_name, r.host_username), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'),
		r.media_id, r.media_title, r.media_author, r.media_thumb, r.media_started_at, r.is_paused
		FROM rooms r LEFT JOIN users u ON u.username = r.host_username WHERE r.id = ?`, roomID).
		Scan(&rm.ID, &rm.Title, &rm.Description, &rm.Category, &rm.RoomMode, &rm.MaxListeners, &rm.HostUsername,
			&rm.HostDisplayName, &rm.HostAvatarURL, &rm.HostAvatarColor,
			&rm.MediaID, &rm.MediaTitle, &rm.MediaAuthor, &rm.MediaThumb, &rm.MediaStartedAt, &rm.IsPaused)
	if err != nil {
		return model.Room{}, err
	}
	if rm.RoomMode == "" {
		rm.RoomMode = "music"
	}
	parts := partMap[rm.ID]
	if parts == nil {
		parts = []model.RoomParticipant{}
	}
	rm.Participants = parts
	rm.ListenersCount = len(parts)
	return rm, nil
}

func fetchRoomDetail(roomID int) (map[string]any, error) {
	rm, err := fetchRoomByID(roomID)
	if err != nil {
		return nil, err
	}
	var msgs []model.RoomMessage
	if mrows, err := db.Query(`SELECT rm.id, rm.room_id, rm.sender, COALESCE(u.display_name, rm.sender), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.active_avatar_decor, 'none'), rm.content, rm.gif_url, DATE_FORMAT(rm.created_at, '%H:%i')
		FROM room_messages rm LEFT JOIN users u ON u.username = rm.sender WHERE rm.room_id = ? ORDER BY rm.id DESC LIMIT 60`, roomID); err == nil {
		for mrows.Next() {
			var m model.RoomMessage
			if mrows.Scan(&m.ID, &m.RoomID, &m.Sender, &m.DisplayName, &m.AvatarURL, &m.AvatarColor, &m.ActiveAvatarDecor, &m.Content, &m.GifURL, &m.CreatedAt) == nil {
				msgs = append(msgs, m)
			}
		}
		mrows.Close()
	}
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	if msgs == nil {
		msgs = []model.RoomMessage{}
	}

	var queue []model.RoomQueueItem
	if qrows, err := db.Query("SELECT id, room_id, added_by, media_id, media_title, media_author, media_thumb, media_duration FROM room_queue WHERE room_id = ? ORDER BY id ASC", roomID); err == nil {
		for qrows.Next() {
			var q model.RoomQueueItem
			if qrows.Scan(&q.ID, &q.RoomID, &q.AddedBy, &q.MediaID, &q.MediaTitle, &q.MediaAuthor, &q.MediaThumb, &q.MediaDuration) == nil {
				queue = append(queue, q)
			}
		}
		qrows.Close()
	}
	if queue == nil {
		queue = []model.RoomQueueItem{}
	}
	return map[string]any{"room": rm, "messages": msgs, "queue": queue}, nil
}

func handleRoomsRoot(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		rooms, err := fetchAllRooms()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, rooms)
		return
	}
	if r.Method == http.MethodPost {
		uname := currentUsername(r)
		if uname == "" {
			writeErr(w, http.StatusUnauthorized, "Oda oluşturmak için giriş yapmalısınız.")
			return
		}
		var hostedCount int
		if db.QueryRow("SELECT COUNT(*) FROM rooms WHERE host_username = ?", uname).Scan(&hostedCount) == nil && hostedCount >= 1 {
			writeErr(w, http.StatusConflict, "Aynı anda en fazla 1 aktif oda kurabilirsiniz. Önce mevcut odanızı kapatın.")
			return
		}

		var req struct {
			Title        string `json:"title"`
			Description  string `json:"description"`
			Category     string `json:"category"`
			RoomMode     string `json:"room_mode"`
			MaxListeners int    `json:"max_listeners"`
			URL          string `json:"url"`
			MediaID      string `json:"media_id"`
			MediaTitle   string `json:"media_title"`
			MediaAuthor  string `json:"media_author"`
			MediaThumb   string `json:"media_thumb"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz oda bilgisi.")
			return
		}
		title := strings.TrimSpace(req.Title)
		if len(title) < 2 {
			writeErr(w, http.StatusBadRequest, "Oda başlığı en az 2 karakter olmalıdır.")
			return
		}
		vid := strings.TrimSpace(req.MediaID)
		if vid == "" {
			if isDirectVideoURL(req.URL) {
				vid = strings.TrimSpace(req.URL)
			} else {
				vid = media.ExtractYouTubeID(req.URL)
			}
		}
		if vid == "" {
			writeErr(w, http.StatusBadRequest, "Lütfen oda için geçerli bir YouTube içeriği veya MP4/WebM bağlantısı seçin.")
			return
		}
		mTitle, mAuthor, mThumb := strings.TrimSpace(req.MediaTitle), strings.TrimSpace(req.MediaAuthor), strings.TrimSpace(req.MediaThumb)
		if isDirectVideoURL(vid) {
			if mTitle == "" {
				mTitle = "Video Yayını"
			}
			if mAuthor == "" {
				mAuthor = "Doğrudan Video"
			}
			if mThumb == "" {
				mThumb = "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg"
			}
		} else {
			if mTitle == "" {
				meta := media.ResolveYouTubeMeta(vid)
				mTitle, mAuthor, mThumb = meta.Title, meta.Author, meta.Thumb
			}
			if mThumb == "" {
				mThumb = fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid)
			}
		}
		cat := strings.TrimSpace(req.Category)
		if cat == "" {
			cat = "Müzik"
		}
		mode := strings.TrimSpace(req.RoomMode)
		if mode != "video" && mode != "music" {
			if cat == "Video İzleme" {
				mode = "video"
			} else {
				mode = "music"
			}
		}
		maxL := max(0, min(200, req.MaxListeners))
		nowUnix := time.Now().Unix()
		res, err := db.Exec(`INSERT INTO rooms (title, description, category, room_mode, max_listeners, host_username, media_id, media_title, media_author, media_thumb, media_started_at, is_paused)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
			title, strings.TrimSpace(req.Description), cat, mode, maxL, uname, vid, mTitle, mAuthor, mThumb, nowUnix)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Oda oluşturulamadı.")
			return
		}
		roomID, _ := res.LastInsertId()
		if !isDirectVideoURL(vid) {
			_, _ = db.Exec("UPDATE users SET current_room_id=?, media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, media_started_at_ms=?, media_is_paused=0, credits=credits+25 WHERE username=?",
				roomID, vid, mTitle, mAuthor, mThumb, nowUnix, nowUnix*1000, uname)
		} else {
			_, _ = db.Exec("UPDATE users SET current_room_id=?, credits=credits+25 WHERE username=?", roomID, uname)
		}
		database.LogCredit(db, uname, 25, "Oda kurulumu: "+title)
		hub.SetClientRoom(uname, int(roomID))
		hub.Broadcast("rooms_changed", nil)
		hub.Broadcast("users_changed", map[string]string{"username": uname})
		detail, _ := fetchRoomDetail(int(roomID))
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleRoomsSubroute(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/rooms/"), "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
		return
	}
	roomID, err := strconv.Atoi(parts[0])
	if err != nil || roomID <= 0 {
		writeErr(w, http.StatusBadRequest, "Geçersiz oda ID.")
		return
	}
	action := ""
	if len(parts) > 1 {
		action = parts[1]
	}

	switch action {
	case "":
		if r.Method == http.MethodGet {
			detail, err := fetchRoomDetail(roomID)
			if err != nil {
				writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
				return
			}
			writeJSON(w, http.StatusOK, detail)
			return
		}
		if r.Method == http.MethodDelete {
			uname := currentUsername(r)
			rm, err := fetchRoomByID(roomID)
			if err != nil {
				writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
				return
			}
			if uname == "" || rm.HostUsername != uname {
				writeErr(w, http.StatusForbidden, "Yalnızca oda kurucusu odayı kapatabilir.")
				return
			}
			_, _ = db.Exec("UPDATE users SET current_room_id = 0 WHERE current_room_id = ?", roomID)
			_, _ = db.Exec("DELETE FROM room_messages WHERE room_id = ?", roomID)
			_, _ = db.Exec("DELETE FROM room_queue WHERE room_id = ?", roomID)
			_, _ = db.Exec("DELETE FROM room_kicks WHERE room_id = ?", roomID)
			_, _ = db.Exec("DELETE FROM rooms WHERE id = ?", roomID)
			hub.BroadcastToRoom(roomID, "room_closed", map[string]int{"room_id": roomID})
			hub.Broadcast("rooms_changed", nil)
			hub.Broadcast("users_changed", nil)
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}

	case "join":
		rm, err := fetchRoomByID(roomID)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
			return
		}
		uname := currentUsername(r)
		if uname != "" {
			var kicked int
			if db.QueryRow("SELECT COUNT(*) FROM room_kicks WHERE room_id = ? AND username = ?", roomID, uname).Scan(&kicked) == nil && kicked > 0 {
				writeErr(w, http.StatusForbidden, "Oda kurucusu tarafından bu odadan çıkarıldınız.")
				return
			}
			alreadyIn := false
			for _, p := range rm.Participants {
				if p.Username == uname {
					alreadyIn = true
					break
				}
			}
			if rm.MaxListeners > 0 && !alreadyIn && uname != rm.HostUsername && rm.ListenersCount >= rm.MaxListeners {
				writeErr(w, http.StatusForbidden, fmt.Sprintf("Oda maksimum kişi sayısına ulaştı (%d/%d).", rm.ListenersCount, rm.MaxListeners))
				return
			}
			if !isDirectVideoURL(rm.MediaID) {
				_, _ = db.Exec(`UPDATE users SET current_room_id=?, media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, media_started_at_ms=?, media_is_paused=? WHERE username=?`,
					roomID, rm.MediaID, rm.MediaTitle, rm.MediaAuthor, rm.MediaThumb, rm.MediaStartedAt, rm.MediaStartedAt*1000, rm.IsPaused, uname)
			} else {
				_, _ = db.Exec("UPDATE users SET current_room_id = ? WHERE username = ?", roomID, uname)
			}
			hub.SetClientRoom(uname, roomID)
			hub.Broadcast("rooms_changed", nil)
			hub.Broadcast("users_changed", map[string]string{"username": uname})
			hub.BroadcastToRoom(roomID, "room_participants", map[string]int{"room_id": roomID})
		} else if rm.MaxListeners > 0 && rm.ListenersCount >= rm.MaxListeners {
			writeErr(w, http.StatusForbidden, "Oda şu anda dolu.")
			return
		}
		detail, _ := fetchRoomDetail(roomID)
		writeJSON(w, http.StatusOK, detail)
		return

	case "leave":
		if uname := currentUsername(r); uname != "" {
			_, _ = db.Exec("UPDATE users SET current_room_id = 0 WHERE username = ? AND current_room_id = ?", uname, roomID)
			hub.SetClientRoom(uname, 0)
			hub.Broadcast("rooms_changed", nil)
			hub.Broadcast("users_changed", map[string]string{"username": uname})
			hub.BroadcastToRoom(roomID, "room_participants", map[string]int{"room_id": roomID})
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "left"})
		return

	case "kick":
		me := currentUsername(r)
		rm, err := fetchRoomByID(roomID)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
			return
		}
		if me == "" || rm.HostUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca oda kurucusu kişi çıkarabilir.")
			return
		}
		var req struct {
			Username string `json:"username"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		target := strings.ToLower(strings.TrimSpace(req.Username))
		if target == "" || target == me {
			writeErr(w, http.StatusBadRequest, "Geçersiz kullanıcı.")
			return
		}
		_, _ = db.Exec("INSERT IGNORE INTO room_kicks (room_id, username) VALUES (?, ?)", roomID, target)
		_, _ = db.Exec("UPDATE users SET current_room_id = 0 WHERE username = ? AND current_room_id = ?", target, roomID)
		hub.SetClientRoom(target, 0)
		hub.SendToUsers([]string{target}, "room_kicked", map[string]any{"room_id": roomID, "title": rm.Title})
		hub.Broadcast("rooms_changed", nil)
		hub.Broadcast("users_changed", map[string]string{"username": target})
		hub.BroadcastToRoom(roomID, "room_participants", map[string]int{"room_id": roomID})
		writeJSON(w, http.StatusOK, map[string]string{"status": "kicked"})
		return

	case "media":
		uname := currentUsername(r)
		rm, err := fetchRoomByID(roomID)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
			return
		}
		if uname == "" || rm.HostUsername != uname {
			writeErr(w, http.StatusForbidden, "Yalnızca oda kurucusu yayını kontrol edebilir.")
			return
		}
		var req struct {
			Action   string  `json:"action"`
			URL      string  `json:"url"`
			MediaID  string  `json:"media_id"`
			Title    string  `json:"title"`
			Author   string  `json:"author"`
			Thumb    string  `json:"thumb"`
			Position float64 `json:"position"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz kontrol isteği.")
			return
		}
		switch req.Action {
		case "pause":
			_, _ = db.Exec("UPDATE rooms SET is_paused = 1 WHERE id = ?", roomID)
		case "resume":
			_, _ = db.Exec("UPDATE rooms SET is_paused = 0, media_started_at = ? WHERE id = ?", time.Now().Unix()-int64(req.Position), roomID)
		case "seek":
			_, _ = db.Exec("UPDATE rooms SET media_started_at = ? WHERE id = ?", time.Now().Unix()-int64(req.Position), roomID)
		default:
			vid := strings.TrimSpace(req.MediaID)
			if vid == "" {
				if isDirectVideoURL(req.URL) {
					vid = strings.TrimSpace(req.URL)
				} else {
					vid = media.ExtractYouTubeID(req.URL)
				}
			}
			if vid == "" {
				writeErr(w, http.StatusBadRequest, "Geçerli YouTube veya MP4/WebM linki gerekli.")
				return
			}
			title, author, thumb := strings.TrimSpace(req.Title), strings.TrimSpace(req.Author), strings.TrimSpace(req.Thumb)
			if isDirectVideoURL(vid) {
				if title == "" {
					title = "Video Yayını"
				}
				if author == "" {
					author = "Doğrudan Video"
				}
				if thumb == "" {
					thumb = "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg"
				}
			} else {
				if title == "" {
					meta := media.ResolveYouTubeMeta(vid)
					title, author, thumb = meta.Title, meta.Author, meta.Thumb
				}
				if thumb == "" {
					thumb = fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid)
				}
			}
			started := time.Now().Unix()
			_, _ = db.Exec("UPDATE rooms SET media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, is_paused=0 WHERE id=?",
				vid, title, author, thumb, started, roomID)
			if !isDirectVideoURL(vid) {
				_, _ = db.Exec("UPDATE users SET media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, media_started_at_ms=?, media_is_paused=0 WHERE current_room_id=?",
					vid, title, author, thumb, started, started*1000, roomID)
			}
		}
		updated, _ := fetchRoomByID(roomID)
		hub.BroadcastToRoom(roomID, "room_media", updated)
		hub.Broadcast("rooms_changed", nil)
		hub.Broadcast("users_changed", nil)
		writeJSON(w, http.StatusOK, updated)
		return

	case "queue":
		uname := currentUsername(r)
		if uname == "" {
			writeErr(w, http.StatusUnauthorized, "Sıraya eklemek için giriş yapmalısınız.")
			return
		}
		rm, err := fetchRoomByID(roomID)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
			return
		}
		var req struct {
			Action   string `json:"action"`
			QueueID  int    `json:"queue_id"`
			URL      string `json:"url"`
			MediaID  string `json:"media_id"`
			Title    string `json:"title"`
			Author   string `json:"author"`
			Thumb    string `json:"thumb"`
			Duration string `json:"duration"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz sıra isteği.")
			return
		}
		if req.Action == "remove" {
			var addedBy string
			_ = db.QueryRow("SELECT added_by FROM room_queue WHERE id = ? AND room_id = ?", req.QueueID, roomID).Scan(&addedBy)
			if rm.HostUsername != uname && addedBy != uname {
				writeErr(w, http.StatusForbidden, "Yalnızca kurucu veya ekleyen kişi sıradan silebilir.")
				return
			}
			_, _ = db.Exec("DELETE FROM room_queue WHERE id = ? AND room_id = ?", req.QueueID, roomID)
		} else if req.Action == "play_next" || req.Action == "next" {
			if rm.HostUsername != uname {
				writeErr(w, http.StatusForbidden, "Yalnızca kurucu sonraki parçaya geçebilir.")
				return
			}
			var q model.RoomQueueItem
			if db.QueryRow("SELECT id, media_id, media_title, media_author, media_thumb FROM room_queue WHERE room_id = ? ORDER BY id ASC LIMIT 1", roomID).
				Scan(&q.ID, &q.MediaID, &q.MediaTitle, &q.MediaAuthor, &q.MediaThumb) == nil {
				_, _ = db.Exec("DELETE FROM room_queue WHERE id = ?", q.ID)
				started := time.Now().Unix()
				_, _ = db.Exec("UPDATE rooms SET media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, is_paused=0 WHERE id=?",
					q.MediaID, q.MediaTitle, q.MediaAuthor, q.MediaThumb, started, roomID)
				if !isDirectVideoURL(q.MediaID) {
					_, _ = db.Exec("UPDATE users SET media_id=?, media_title=?, media_author=?, media_thumb=?, media_started_at=?, media_started_at_ms=?, media_is_paused=0 WHERE current_room_id=?",
						q.MediaID, q.MediaTitle, q.MediaAuthor, q.MediaThumb, started, started*1000, roomID)
				}
				updated, _ := fetchRoomByID(roomID)
				hub.BroadcastToRoom(roomID, "room_media", updated)
				hub.Broadcast("rooms_changed", nil)
				hub.Broadcast("users_changed", nil)
			}
		} else {
			vid := strings.TrimSpace(req.MediaID)
			if vid == "" {
				if isDirectVideoURL(req.URL) {
					vid = strings.TrimSpace(req.URL)
				} else {
					vid = media.ExtractYouTubeID(req.URL)
				}
			}
			if vid == "" {
				writeErr(w, http.StatusBadRequest, "Geçerli YouTube veya MP4/WebM linki gerekli.")
				return
			}
			title, author, thumb := strings.TrimSpace(req.Title), strings.TrimSpace(req.Author), strings.TrimSpace(req.Thumb)
			if isDirectVideoURL(vid) {
				if title == "" {
					title = "Video Yayını"
				}
				if author == "" {
					author = "Doğrudan Video"
				}
				if thumb == "" {
					thumb = "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg"
				}
			} else {
				if title == "" {
					meta := media.ResolveYouTubeMeta(vid)
					title, author, thumb = meta.Title, meta.Author, meta.Thumb
				}
				if thumb == "" {
					thumb = fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid)
				}
			}
			_, _ = db.Exec("INSERT INTO room_queue (room_id, added_by, media_id, media_title, media_author, media_thumb, media_duration) VALUES (?, ?, ?, ?, ?, ?, ?)",
				roomID, uname, vid, title, author, thumb, strings.TrimSpace(req.Duration))
		}
		detail, _ := fetchRoomDetail(roomID)
		hub.BroadcastToRoom(roomID, "room_queue", map[string]any{"room_id": roomID, "queue": detail["queue"]})
		writeJSON(w, http.StatusOK, detail)
		return

	case "chat":
		if len(parts) == 3 && r.Method == http.MethodDelete {
			me := currentUsername(r)
			if me == "" {
				writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
				return
			}
			msgID, err := strconv.Atoi(parts[2])
			if err != nil || msgID <= 0 {
				writeErr(w, http.StatusBadRequest, "Geçersiz mesaj ID.")
				return
			}
			rm, rErr := fetchRoomByID(roomID)
			if rErr != nil {
				writeErr(w, http.StatusNotFound, "Oda bulunamadı.")
				return
			}
			var sender string
			if db.QueryRow("SELECT sender FROM room_messages WHERE id = ? AND room_id = ?", msgID, roomID).Scan(&sender) != nil {
				writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
				return
			}
			if sender != me && rm.HostUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca kendi mesajınızı silebilirsiniz.")
				return
			}
			_, _ = db.Exec("DELETE FROM room_messages WHERE id = ?", msgID)
			hub.BroadcastToRoom(roomID, "room_chat_deleted", map[string]any{"room_id": roomID, "id": msgID})
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}
		uname := currentUsername(r)
		if uname == "" {
			writeErr(w, http.StatusUnauthorized, "Oda sohbetine yazmak için giriş yapmalısınız.")
			return
		}
		if !allowUserRate("roommsg:"+uname, 5, 5*time.Second) {
			writeErr(w, http.StatusTooManyRequests, "Çok hızlı mesaj gönderiyorsun. Birkaç saniye bekle.")
			return
		}
		var req struct {
			Content string `json:"content"`
			GifURL  string `json:"gif_url"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		content, gifURL := strings.TrimSpace(req.Content), sanitizeGifURL(req.GifURL)
		if content == "" && gifURL == "" {
			writeErr(w, http.StatusBadRequest, "Boş mesaj gönderilemez.")
			return
		}
		if len([]rune(content)) > 2000 {
			writeErr(w, http.StatusBadRequest, "Mesaj en fazla 2000 karakter olabilir.")
			return
		}
		res, err := db.Exec("INSERT INTO room_messages (room_id, sender, content, gif_url) VALUES (?, ?, ?, ?)", roomID, uname, content, gifURL)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Mesaj kaydedilemedi.")
			return
		}
		id, _ := res.LastInsertId()
		u, _ := fetchUserByUsername(uname)
		msg := model.RoomMessage{
			ID: int(id), RoomID: roomID, Sender: uname, DisplayName: u.DisplayName,
			AvatarURL: u.AvatarURL, AvatarColor: u.AvatarColor, ActiveAvatarDecor: u.ActiveAvatarDecor,
			Content: content, GifURL: gifURL, CreatedAt: time.Now().Format("15:04"),
		}
		hub.BroadcastToRoom(roomID, "room_chat", msg)
		writeJSON(w, http.StatusOK, msg)
		return

	case "react":
		var req struct {
			Emoji string `json:"emoji"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		emoji := strings.TrimSpace(req.Emoji)
		if emoji == "" {
			emoji = "🎵"
		}
		sender := currentUsername(r)
		if sender == "" {
			sender = "Misafir"
		}
		hub.BroadcastToRoom(roomID, "room_reaction", map[string]any{"room_id": roomID, "sender": sender, "emoji": emoji})
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		return
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen oda uç noktası.")
}
