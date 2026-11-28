package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"wave/internal/model"
	"wave/internal/textutil"
)

func enrichCommMessagesReplies(msgs []model.CommunityMessage) {
	if len(msgs) == 0 {
		return
	}
	idSet := map[int]bool{}
	ids := []int{}
	for _, m := range msgs {
		if m.ReplyToID > 0 && !idSet[m.ReplyToID] {
			idSet[m.ReplyToID] = true
			ids = append(ids, m.ReplyToID)
		}
	}
	if len(ids) == 0 {
		return
	}
	ph := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		ph[i] = "?"
		args[i] = id
	}
	type ref struct{ sender, display, content string }
	refs := map[int]ref{}
	rows, err := db.Query(`SELECT m.id, m.sender,
		COALESCE(NULLIF(cm.nickname, ''), u.display_name, m.sender),
		COALESCE(NULLIF(m.content, ''), IF(m.attachment_name != '', CONCAT('[Dosya: ', m.attachment_name, ']'), IF(m.gif_url != '', '[GIF]', '[Medya]')))
		FROM community_messages m
		LEFT JOIN community_members cm ON cm.community_id = m.community_id AND cm.username = m.sender
		LEFT JOIN users u ON u.username = m.sender
		WHERE m.id IN (`+strings.Join(ph, ",")+`)`, args...)
	if err == nil {
		for rows.Next() {
			var id int
			var r ref
			if rows.Scan(&id, &r.sender, &r.display, &r.content) == nil {
				r.content = textutil.TruncateRunes(strings.ReplaceAll(r.content, "\n", " "), 120)
				refs[id] = r
			}
		}
		rows.Close()
	}
	for i := range msgs {
		if msgs[i].ReplyToID > 0 {
			if r, ok := refs[msgs[i].ReplyToID]; ok {
				msgs[i].ReplySender = r.sender
				msgs[i].ReplyDisplay = r.display
				msgs[i].ReplyContent = r.content
			} else {
				msgs[i].ReplyContent = "Silinmiş mesaj"
			}
		}
	}
}

func enrichDMMessagesReplies(msgs []model.Message) {
	if len(msgs) == 0 {
		return
	}
	idSet := map[int]bool{}
	ids := []int{}
	for _, m := range msgs {
		if m.ReplyToID > 0 && !idSet[m.ReplyToID] {
			idSet[m.ReplyToID] = true
			ids = append(ids, m.ReplyToID)
		}
	}
	if len(ids) == 0 {
		return
	}
	ph := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		ph[i] = "?"
		args[i] = id
	}
	type ref struct{ sender, display, content string }
	refs := map[int]ref{}
	rows, err := db.Query(`SELECT m.id, m.sender, COALESCE(u.display_name, m.sender),
		COALESCE(NULLIF(m.content, ''), IF(m.attachment_name != '', CONCAT('[Dosya: ', m.attachment_name, ']'), IF(m.gif_url != '', '[GIF]', '[Medya]')))
		FROM messages m LEFT JOIN users u ON u.username = m.sender
		WHERE m.id IN (`+strings.Join(ph, ",")+`)`, args...)
	if err == nil {
		for rows.Next() {
			var id int
			var r ref
			if rows.Scan(&id, &r.sender, &r.display, &r.content) == nil {
				r.content = textutil.TruncateRunes(strings.ReplaceAll(r.content, "\n", " "), 120)
				refs[id] = r
			}
		}
		rows.Close()
	}
	for i := range msgs {
		if msgs[i].ReplyToID > 0 {
			if r, ok := refs[msgs[i].ReplyToID]; ok {
				msgs[i].ReplySender = r.sender
				msgs[i].ReplyDisplay = r.display
				msgs[i].ReplyContent = r.content
			} else {
				msgs[i].ReplyContent = "Silinmiş mesaj"
			}
		}
	}
}

func handleCommunityMessageEdit(w http.ResponseWriter, r *http.Request, comm model.Community, msgID int, me string) {
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	var sender string
	var chID int
	if db.QueryRow("SELECT sender, channel_id FROM community_messages WHERE id = ? AND community_id = ?", msgID, comm.ID).Scan(&sender, &chID) != nil {
		writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
		return
	}
	if sender != me {
		writeErr(w, http.StatusForbidden, "Yalnızca kendi mesajlarınızı düzenleyebilirsiniz.")
		return
	}
	var req struct {
		Content string `json:"content"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz düzenleme verisi.")
		return
	}
	content := sanitizeTextInput(req.Content, 2000)
	if content == "" {
		writeErr(w, http.StatusBadRequest, "Mesaj metni boş olamaz.")
		return
	}
	_, _ = db.Exec("UPDATE community_messages SET content = ?, edited_at = NOW(), is_edited = 1 WHERE id = ?", content, msgID)
	payload := map[string]any{
		"community_id": comm.ID,
		"channel_id":   chID,
		"id":           msgID,
		"content":      content,
		"is_edited":    true,
	}
	hub.BroadcastToCommunity(comm.ID, "community_msg_updated", payload)
	if botGW != nil {
		botGW.DispatchCommunityEvent(comm.ID, chID, "MESSAGE_UPDATE", payload)
	}
	writeJSON(w, http.StatusOK, payload)
}

func handleDMMessageEdit(w http.ResponseWriter, r *http.Request, msgID int, me string) {
	var sender, receiver string
	if db.QueryRow("SELECT sender, receiver FROM messages WHERE id = ?", msgID).Scan(&sender, &receiver) != nil {
		writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
		return
	}
	if sender != me {
		writeErr(w, http.StatusForbidden, "Yalnızca kendi mesajlarınızı düzenleyebilirsiniz.")
		return
	}
	var req struct {
		Content string `json:"content"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz düzenleme verisi.")
		return
	}
	content := sanitizeTextInput(req.Content, 2000)
	if content == "" {
		writeErr(w, http.StatusBadRequest, "Mesaj metni boş olamaz.")
		return
	}
	_, _ = db.Exec("UPDATE messages SET content = ?, edited_at = NOW(), is_edited = 1 WHERE id = ?", content, msgID)
	payload := map[string]any{
		"id":        msgID,
		"sender":    sender,
		"receiver":  receiver,
		"content":   content,
		"is_edited": true,
	}
	hub.SendToUsers([]string{me, receiver}, "dm_updated", payload)
	writeJSON(w, http.StatusOK, payload)
}

func parsePositiveInt(s string) int {
	v, _ := strconv.Atoi(strings.TrimSpace(s))
	if v < 0 {
		return 0
	}
	return v
}
