package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/media"
	"wave/internal/model"
	"wave/internal/textutil"
)

func areFriends(a, b string) bool {
	var cnt int
	err := db.QueryRow(`SELECT COUNT(*) FROM friendships
		WHERE status = 'accepted' AND ((requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?))`,
		a, b, b, a).Scan(&cnt)
	return err == nil && cnt > 0
}

func isBlockedEitherWay(a, b string) (blockedByA bool, blockedByB bool) {
	var c1, c2 int
	_ = db.QueryRow("SELECT COUNT(*) FROM user_blocks WHERE blocker = ? AND blocked = ?", a, b).Scan(&c1)
	_ = db.QueryRow("SELECT COUNT(*) FROM user_blocks WHERE blocker = ? AND blocked = ?", b, a).Scan(&c2)
	return c1 > 0, c2 > 0
}

func sanitizeGifURL(raw string) string {
	u := strings.TrimSpace(raw)
	if strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://") {
		return u
	}
	return ""
}

func getFriendsPayload(uname string) map[string]any {
	friends := []model.FriendItem{}
	incoming := []model.FriendItem{}
	outgoing := []model.FriendItem{}
	blocked := []model.BlockItem{}
	if uname == "" {
		return map[string]any{"friends": friends, "incoming": incoming, "outgoing": outgoing, "blocked": blocked}
	}

	rows, err := db.Query(`SELECT f.id, f.requester, f.addressee, f.status, DATE_FORMAT(f.created_at, '%d.%m.%Y'),
		u.username, u.public_id, u.display_name, u.avatar_url, u.avatar_color, u.active_avatar_decor, u.status
		FROM friendships f
		JOIN users u ON u.username = IF(f.requester = ?, f.addressee, f.requester)
		WHERE f.requester = ? OR f.addressee = ?
		ORDER BY f.id DESC`, uname, uname, uname)
	if err == nil {
		for rows.Next() {
			var id int
			var reqUser, addrUser, fStatus, createdAt string
			var item model.FriendItem
			if rows.Scan(&id, &reqUser, &addrUser, &fStatus, &createdAt,
				&item.Username, &item.PublicID, &item.DisplayName, &item.AvatarURL, &item.AvatarColor, &item.ActiveAvatarDecor, &item.Status) == nil {
				item.ID = id
				item.CreatedAt = createdAt
				if fStatus == "accepted" {
					friends = append(friends, item)
				} else if fStatus == "pending" {
					if addrUser == uname {
						item.Direction = "incoming"
						incoming = append(incoming, item)
					} else {
						item.Direction = "outgoing"
						outgoing = append(outgoing, item)
					}
				}
			}
		}
		rows.Close()
	}

	brows, err := db.Query(`SELECT u.username, u.public_id, u.display_name, u.avatar_url, u.avatar_color
		FROM user_blocks b JOIN users u ON u.username = b.blocked
		WHERE b.blocker = ? ORDER BY b.created_at DESC`, uname)
	if err == nil {
		for brows.Next() {
			var bi model.BlockItem
			if brows.Scan(&bi.Username, &bi.PublicID, &bi.DisplayName, &bi.AvatarURL, &bi.AvatarColor) == nil {
				blocked = append(blocked, bi)
			}
		}
		brows.Close()
	}
	return map[string]any{"friends": friends, "incoming": incoming, "outgoing": outgoing, "blocked": blocked}
}

func handleFriendsList(w http.ResponseWriter, r *http.Request) {
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Arkadaşlarınızı görmek için giriş yapmalısınız.")
		return
	}
	writeJSON(w, http.StatusOK, getFriendsPayload(uname))
}

func handleFriendRequest(w http.ResponseWriter, r *http.Request) {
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
		Target string `json:"target"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	q := strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(req.Target), "@"), "#")
	if q == "" {
		writeErr(w, http.StatusBadRequest, "Kullanıcı adı veya 12 haneli ID girin.")
		return
	}
	var targetUsername, targetDisplay string
	if db.QueryRow("SELECT username, display_name FROM users WHERE username = ? OR public_id = ?", strings.ToLower(q), q).Scan(&targetUsername, &targetDisplay) != nil {
		writeErr(w, http.StatusNotFound, "Bu kullanıcı adı veya ID ile eşleşen kişi bulunamadı.")
		return
	}
	if targetUsername == me {
		writeErr(w, http.StatusBadRequest, "Kendinize arkadaşlık isteği gönderemezsiniz.")
		return
	}
	bMe, bPeer := isBlockedEitherWay(me, targetUsername)
	if bMe || bPeer {
		writeErr(w, http.StatusForbidden, "Engelleme nedeniyle arkadaşlık isteği gönderilemiyor.")
		return
	}

	var existingStatus, existingReq string
	err := db.QueryRow(`SELECT status, requester FROM friendships WHERE (requester=? AND addressee=?) OR (requester=? AND addressee=?) LIMIT 1`,
		me, targetUsername, targetUsername, me).Scan(&existingStatus, &existingReq)
	if err == nil {
		if existingStatus == "accepted" {
			writeErr(w, http.StatusConflict, "Bu kişiyle zaten arkadaşsınız.")
			return
		}
		if existingReq == targetUsername {
			_, _ = db.Exec("UPDATE friendships SET status = 'accepted' WHERE requester = ? AND addressee = ?", targetUsername, me)
			hub.SendToUsers([]string{me, targetUsername}, "friends_changed", nil)
			writeJSON(w, http.StatusOK, map[string]any{"status": "accepted", "friends_state": getFriendsPayload(me)})
			return
		}
		writeErr(w, http.StatusConflict, "Zaten bekleyen bir arkadaşlık isteğiniz var.")
		return
	}
	_, err = db.Exec("INSERT INTO friendships (requester, addressee, status) VALUES (?, ?, 'pending')", me, targetUsername)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "İstek gönderilemedi.")
		return
	}
	meUser, _ := fetchUserByUsername(me)
	hub.SendToUsers([]string{me, targetUsername}, "friends_changed", nil)
	hub.SendToUsers([]string{targetUsername}, "friend_request", map[string]any{
		"from_username": me, "from_display_name": meUser.DisplayName, "from_avatar_url": meUser.AvatarURL, "from_avatar_color": meUser.AvatarColor,
	})
	writeJSON(w, http.StatusOK, map[string]any{"status": "pending", "friends_state": getFriendsPayload(me), "target_display": targetDisplay})
}

func handleFriendRespond(w http.ResponseWriter, r *http.Request) {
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
		Username string `json:"username"`
		Action   string `json:"action"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Username))
	switch req.Action {
	case "accept":
		_, _ = db.Exec("UPDATE friendships SET status = 'accepted' WHERE requester = ? AND addressee = ? AND status = 'pending'", peer, me)
	case "decline":
		_, _ = db.Exec("DELETE FROM friendships WHERE requester = ? AND addressee = ? AND status = 'pending'", peer, me)
	case "cancel":
		_, _ = db.Exec("DELETE FROM friendships WHERE requester = ? AND addressee = ? AND status = 'pending'", me, peer)
	default:
		writeErr(w, http.StatusBadRequest, "Geçersiz işlem.")
		return
	}
	hub.SendToUsers([]string{me, peer}, "friends_changed", nil)
	writeJSON(w, http.StatusOK, map[string]any{"friends_state": getFriendsPayload(me)})
}

func handleFriendRemove(w http.ResponseWriter, r *http.Request) {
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
		Username string `json:"username"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Username))
	_, _ = db.Exec("DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)", me, peer, peer, me)
	hub.SendToUsers([]string{me, peer}, "friends_changed", nil)
	writeJSON(w, http.StatusOK, map[string]any{"friends_state": getFriendsPayload(me)})
}

func handleBlockUser(w http.ResponseWriter, r *http.Request) {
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
		Username string `json:"username"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Username))
	if peer == "" || peer == me {
		writeErr(w, http.StatusBadRequest, "Geçersiz kullanıcı.")
		return
	}
	_, _ = db.Exec("INSERT IGNORE INTO user_blocks (blocker, blocked) VALUES (?, ?)", me, peer)
	_, _ = db.Exec("DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)", me, peer, peer, me)
	hub.SendToUsers([]string{me, peer}, "friends_changed", nil)
	hub.SendToUsers([]string{me, peer}, "users_changed", nil)
	writeJSON(w, http.StatusOK, map[string]any{"friends_state": getFriendsPayload(me)})
}

func handleUnblockUser(w http.ResponseWriter, r *http.Request) {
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
		Username string `json:"username"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Username))
	_, _ = db.Exec("DELETE FROM user_blocks WHERE blocker = ? AND blocked = ?", me, peer)
	hub.SendToUsers([]string{me, peer}, "friends_changed", nil)
	writeJSON(w, http.StatusOK, map[string]any{"friends_state": getFriendsPayload(me)})
}

func touchDMThread(owner, peer string) {
	if owner == "" || peer == "" || owner == peer {
		return
	}
	_, _ = db.Exec(`INSERT INTO dm_threads (owner_username, peer_username, hidden, updated_at)
		VALUES (?, ?, 0, NOW())
		ON DUPLICATE KEY UPDATE hidden = 0, updated_at = NOW()`, owner, peer)
}

func buildDMConversations(me string) ([]model.ConversationSummary, error) {
	rows, err := db.Query(`SELECT u.username, u.public_id, u.display_name, u.avatar_url, u.avatar_color, COALESCE(u.active_avatar_decor, 'none'), COALESCE(u.active_nameplate, 'none'), COALESCE(u.name_font, 'default'), COALESCE(u.name_gradient, 'none'), u.status, COALESCE(u.dm_privacy, 'everyone'), COALESCE(u.is_bot, 0)
		FROM dm_threads dt
		JOIN users u ON u.username = dt.peer_username
		WHERE dt.owner_username = ? AND dt.hidden = 0 AND dt.peer_username <> ?
		ORDER BY dt.updated_at DESC`, me, me)
	if err != nil {
		return nil, err
	}
	var peers []model.ConversationSummary
	for rows.Next() {
		var s model.ConversationSummary
		if rows.Scan(&s.Username, &s.PublicID, &s.DisplayName, &s.AvatarURL, &s.AvatarColor, &s.ActiveAvatarDecor, &s.ActiveNameplate, &s.NameFont, &s.NameGradient, &s.Status, &s.DMPrivacy, &s.IsBot) == nil {
			peers = append(peers, s)
		}
	}
	rows.Close()

	unreadMap := make(map[string]int)
	if urows, err := db.Query("SELECT sender, COUNT(*) FROM messages WHERE receiver = ? AND is_read = 0 GROUP BY sender", me); err == nil {
		for urows.Next() {
			var s string
			var cnt int
			if urows.Scan(&s, &cnt) == nil {
				unreadMap[s] = cnt
			}
		}
		urows.Close()
	}
	lastMsgMap := make(map[string]model.Message)
	if mrows, err := db.Query(`SELECT sender, receiver, content, media_title, gif_url, COALESCE(attachment_name, ''), DATE_FORMAT(created_at, '%H:%i')
		FROM messages WHERE sender = ? OR receiver = ? ORDER BY id DESC LIMIT 300`, me, me); err == nil {
		for mrows.Next() {
			var m model.Message
			if mrows.Scan(&m.Sender, &m.Receiver, &m.Content, &m.MediaTitle, &m.GifURL, &m.AttachmentName, &m.CreatedAt) == nil {
				peer := m.Sender
				if peer == me {
					peer = m.Receiver
				}
				if _, exists := lastMsgMap[peer]; !exists {
					lastMsgMap[peer] = m
				}
			}
		}
		mrows.Close()
	}

	for i := range peers {
		u := peers[i]
		lm := lastMsgMap[u.Username]
		preview := lm.Content
		if preview == "" && lm.AttachmentName != "" {
			preview = "📎 " + lm.AttachmentName
		} else if preview == "" && lm.GifURL != "" {
			preview = "GIF"
		} else if preview == "" && lm.MediaTitle != "" {
			preview = "♫ " + lm.MediaTitle
		} else if preview == "" {
			preview = "@" + u.Username
		}
		bMe, bPeer := isBlockedEitherWay(me, u.Username)
		peers[i].IsFriend = areFriends(me, u.Username)
		peers[i].BlockedByMe = bMe
		peers[i].BlockedByPeer = bPeer
		peers[i].UnreadCount = unreadMap[u.Username]
		peers[i].LastMessage = preview
		peers[i].LastTime = lm.CreatedAt
	}
	if peers == nil {
		peers = []model.ConversationSummary{}
	}
	return peers, nil
}

func handleDMConversations(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	list, err := buildDMConversations(me)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func handleDMThreadsSubroute(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	action := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/dm/threads/"), "/")
	if action == "open" {
		var req struct {
			Query string `json:"query"`
			Peer  string `json:"peer"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		raw := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(req.Query), "@"))
		if raw == "" {
			raw = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(req.Peer), "@"))
		}
		if raw == "" {
			writeErr(w, http.StatusBadRequest, "Kullanıcı adı veya ID girin.")
			return
		}
		var targetUname string
		if db.QueryRow("SELECT username FROM users WHERE (LOWER(username) = ? OR UPPER(public_id) = ?) LIMIT 1",
			strings.ToLower(raw), strings.ToUpper(raw)).Scan(&targetUname) != nil {
			writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
			return
		}
		if targetUname == me {
			writeErr(w, http.StatusBadRequest, "Kendinizi DM listesine ekleyemezsiniz.")
			return
		}
		touchDMThread(me, targetUname)
		list, _ := buildDMConversations(me)
		var peerSum *model.ConversationSummary
		for i := range list {
			if list[i].Username == targetUname {
				peerSum = &list[i]
				break
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"peer": peerSum, "conversations": list})
		return
	}
	if action == "close" {
		var req struct {
			Peer string `json:"peer"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		peer := strings.ToLower(strings.TrimSpace(req.Peer))
		if peer == "" {
			writeErr(w, http.StatusBadRequest, "Geçersiz kullanıcı.")
			return
		}
		_, _ = db.Exec(`INSERT INTO dm_threads (owner_username, peer_username, hidden, updated_at)
			VALUES (?, ?, 1, NOW())
			ON DUPLICATE KEY UPDATE hidden = 1`, me, peer)
		list, _ := buildDMConversations(me)
		writeJSON(w, http.StatusOK, map[string]any{"status": "closed", "conversations": list})
		return
	}
	writeErr(w, http.StatusNotFound, "Bilinmeyen DM işlemi.")
}

func handleDMMessages(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	peer := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("peer")))
	if peer == "" {
		writeJSON(w, http.StatusOK, []model.Message{})
		return
	}
	beforeID, _ := strconv.Atoi(r.URL.Query().Get("before"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 35
	}
	q := `SELECT id, sender, receiver, content, media_id, media_title, media_author, media_thumb, gif_url,
		COALESCE(attachment_url, ''), COALESCE(attachment_name, ''), COALESCE(attachment_size, 0), COALESCE(attachment_type, ''),
		COALESCE(reply_to_id, 0), (edited_at IS NOT NULL), is_read,
		DATE_FORMAT(created_at, '%H:%i'), DATE_FORMAT(created_at, '%Y-%m-%d')
		FROM messages WHERE ((sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?))`
	args := []any{me, peer, peer, me}
	if beforeID > 0 {
		q += " AND id < ?"
		args = append(args, beforeID)
	}
	q += " ORDER BY id DESC LIMIT ?"
	args = append(args, limit)
	rows, err := db.Query(q, args...)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer rows.Close()
	var msgs []model.Message
	for rows.Next() {
		var m model.Message
		if rows.Scan(&m.ID, &m.Sender, &m.Receiver, &m.Content, &m.MediaID, &m.MediaTitle, &m.MediaAuthor, &m.MediaThumb, &m.GifURL,
			&m.AttachmentURL, &m.AttachmentName, &m.AttachmentSize, &m.AttachmentType, &m.ReplyToID, &m.IsEdited, &m.IsRead, &m.CreatedAt, &m.DateKey) == nil {
			msgs = append(msgs, m)
		}
	}
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	if msgs == nil {
		msgs = []model.Message{}
	}
	enrichDMMessagesReplies(msgs)
	writeJSON(w, http.StatusOK, msgs)
}

func handleDMMessagesSubroute(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	msgID, err := strconv.Atoi(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/dm/messages/"), "/"))
	if err != nil || msgID <= 0 {
		writeErr(w, http.StatusBadRequest, "Geçersiz mesaj ID.")
		return
	}
	if r.Method == http.MethodPatch || r.Method == http.MethodPut {
		handleDMMessageEdit(w, r, msgID, me)
		return
	}
	if r.Method != http.MethodDelete {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var sender, receiver string
	if db.QueryRow("SELECT sender, receiver FROM messages WHERE id = ?", msgID).Scan(&sender, &receiver) != nil {
		writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
		return
	}
	if sender != me {
		writeErr(w, http.StatusForbidden, "Yalnızca kendi mesajlarınızı silebilirsiniz.")
		return
	}
	_, _ = db.Exec("DELETE FROM messages WHERE id = ?", msgID)
	hub.SendToUsers([]string{me, receiver}, "dm_deleted", map[string]any{"id": msgID, "sender": sender, "receiver": receiver})
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func handleDMSend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Mesaj göndermek için giriş yapmalısınız.")
		return
	}
	if !allowUserRate("dm:"+me, 12, 5*time.Second) {
		writeErr(w, http.StatusTooManyRequests, "Çok hızlı mesaj gönderiyorsun. Birkaç saniye bekle.")
		return
	}
	var req struct {
		Receiver       string `json:"receiver"`
		Content        string `json:"content"`
		MediaID        string `json:"media_id"`
		MediaURL       string `json:"media_url"`
		GifURL         string `json:"gif_url"`
		AttachmentURL  string `json:"attachment_url"`
		AttachmentName string `json:"attachment_name"`
		AttachmentSize int64  `json:"attachment_size"`
		AttachmentType string `json:"attachment_type"`
		ReplyToID      int    `json:"reply_to_id"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz mesaj.")
		return
	}
	peer := strings.ToLower(strings.TrimSpace(req.Receiver))
	content := strings.TrimSpace(req.Content)
	gifURL := sanitizeGifURL(req.GifURL)
	attURL := strings.TrimSpace(req.AttachmentURL)
	if attURL != "" && !strings.HasPrefix(attURL, "/uploads/") {
		attURL = ""
	}
	attName := textutil.TruncateRunes(strings.TrimSpace(req.AttachmentName), 140)
	attType := textutil.TruncateRunes(strings.TrimSpace(req.AttachmentType), 70)
	attSize := req.AttachmentSize
	if attURL == "" {
		attName, attType, attSize = "", "", 0
	}
	vid := strings.TrimSpace(req.MediaID)
	if vid == "" && req.MediaURL != "" {
		vid = media.ExtractYouTubeID(req.MediaURL)
	}
	if peer == "" || peer == me || (content == "" && vid == "" && gifURL == "" && attURL == "") {
		writeErr(w, http.StatusBadRequest, "Mesaj içeriği, dosya, GIF veya medya gerekli.")
		return
	}
	if len([]rune(content)) > 2000 {
		writeErr(w, http.StatusBadRequest, "Mesaj en fazla 2000 karakter olabilir.")
		return
	}
	if !validateStickerMessagePermission(me, content) {
		writeErr(w, http.StatusForbidden, "Çıkartma göndermek için ZAYNORA Premium üyeliği gerekir.")
		return
	}
	bMe, bPeer := isBlockedEitherWay(me, peer)
	if bMe {
		writeErr(w, http.StatusForbidden, "Engellediğiniz bir kullanıcıya mesaj gönderemezsiniz.")
		return
	}
	if bPeer {
		writeErr(w, http.StatusForbidden, "Bu kullanıcı size mesaj erişimini kapatmış.")
		return
	}
	var peerPrivacy string
	var peerIsBot bool
	if db.QueryRow("SELECT COALESCE(dm_privacy, 'everyone'), COALESCE(is_bot, 0) FROM users WHERE username = ?", peer).Scan(&peerPrivacy, &peerIsBot) != nil {
		writeErr(w, http.StatusNotFound, "Alıcı kullanıcı bulunamadı.")
		return
	}
	if !peerIsBot {
		if peerPrivacy == "nobody" {
			writeErr(w, http.StatusForbidden, "Bu kullanıcı şu anda direkt mesaj kabul etmiyor.")
			return
		}
		if (peerPrivacy == "friends" || peerPrivacy == "friends_only") && !areFriends(me, peer) {
			writeErr(w, http.StatusForbidden, "Bu kullanıcı yalnızca arkadaşlarından mesaj kabul ediyor. Önce arkadaşlık isteği gönderin.")
			return
		}
	}
	var mTitle, mAuthor, mThumb string
	if vid != "" {
		meta := media.ResolveYouTubeMeta(vid)
		mTitle, mAuthor, mThumb = meta.Title, meta.Author, meta.Thumb
	}
	replyID := req.ReplyToID
	if replyID < 0 {
		replyID = 0
	}
	res, err := db.Exec(`INSERT INTO messages (sender, receiver, content, media_id, media_title, media_author, media_thumb, gif_url, attachment_url, attachment_name, attachment_size, attachment_type, reply_to_id, is_read)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`, me, peer, content, vid, mTitle, mAuthor, mThumb, gifURL, attURL, attName, attSize, attType, replyID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Mesaj gönderilemedi.")
		return
	}
	go func(a, b string) {
		touchDMThread(a, b)
		touchDMThread(b, a)
	}(me, peer)
	id, _ := res.LastInsertId()
	msg := model.Message{
		ID: int(id), Sender: me, Receiver: peer, Content: content,
		MediaID: vid, MediaTitle: mTitle, MediaAuthor: mAuthor, MediaThumb: mThumb,
		GifURL: gifURL, AttachmentURL: attURL, AttachmentName: attName, AttachmentSize: attSize, AttachmentType: attType,
		ReplyToID: replyID, IsRead: false, CreatedAt: time.Now().Format("15:04"), DateKey: time.Now().Format("2006-01-02"),
	}
	if replyID > 0 {
		arr := []model.Message{msg}
		enrichDMMessagesReplies(arr)
		msg = arr[0]
	}
	hub.SendToUsers([]string{me, peer}, "new_dm", msg)
	if peerIsBot && botGW != nil {
		uCard, _ := getUserCardCached(me)
		dmPayload := map[string]any{
			"id":          msg.ID,
			"is_dm":       true,
			"sender":      me,
			"receiver":    peer,
			"content":     content,
			"created_at":  msg.CreatedAt,
			"reply_to_id": msg.ReplyToID,
			"author": map[string]any{
				"username":     me,
				"display_name": uCard.DisplayName,
				"avatar_url":   uCard.AvatarURL,
				"avatar_color": uCard.AvatarColor,
				"is_bot":       false,
			},
		}
		botGW.DispatchToBot(peer, "DM_MESSAGE_CREATE", dmPayload)
		botGW.DispatchToBot(peer, "MESSAGE_CREATE", dmPayload)
	}
	writeJSON(w, http.StatusOK, msg)
}

func handleDMRead(w http.ResponseWriter, r *http.Request) {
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
		Peer string `json:"peer"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	peer := strings.ToLower(strings.TrimSpace(req.Peer))
	if peer != "" {
		_, _ = db.Exec("UPDATE messages SET is_read = 1 WHERE sender = ? AND receiver = ? AND is_read = 0", peer, me)
		hub.SendToUsers([]string{me, peer}, "dm_read", map[string]string{"reader": me, "peer": peer})
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleDMTyping(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		w.WriteHeader(http.StatusOK)
		return
	}
	var req struct {
		Peer string `json:"peer"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if peer := strings.ToLower(strings.TrimSpace(req.Peer)); peer != "" {
		hub.SendToUsers([]string{peer}, "dm_typing", map[string]string{"sender": me})
	}
	w.WriteHeader(http.StatusOK)
}
