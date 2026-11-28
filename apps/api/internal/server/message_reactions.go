package server

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"

	"wave/internal/model"
	"wave/internal/textutil"
)

func fetchReactionsForMessages(msgIDs []int) map[int][]model.MessageReaction {
	out := make(map[int][]model.MessageReaction)
	if len(msgIDs) == 0 {
		return out
	}
	placeholders := make([]string, len(msgIDs))
	args := make([]any, len(msgIDs))
	for i, id := range msgIDs {
		placeholders[i] = "?"
		args[i] = id
	}
	q := `SELECT r.message_id, r.emoji, r.username,
		COALESCE(NULLIF(cm.nickname, ''), u.display_name, r.username),
		COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'),
		DATE_FORMAT(r.created_at, '%d.%m.%Y %H:%i')
		FROM community_message_reactions r
		LEFT JOIN community_members cm ON cm.community_id = r.community_id AND cm.username = r.username
		LEFT JOIN users u ON u.username = r.username
		WHERE r.message_id IN (` + strings.Join(placeholders, ",") + `)
		ORDER BY r.id DESC`
	rows, err := db.Query(q, args...)
	if err != nil {
		return out
	}
	defer rows.Close()

	type agg struct {
		emoji string
		order int
		users []model.ReactionUser
	}
	byMsg := make(map[int]map[string]*agg)
	orderSeq := 0
	for rows.Next() {
		var mid int
		var emoji string
		var ru model.ReactionUser
		if rows.Scan(&mid, &emoji, &ru.Username, &ru.DisplayName, &ru.AvatarURL, &ru.AvatarColor, &ru.ReactedAt) == nil {
			if byMsg[mid] == nil {
				byMsg[mid] = make(map[string]*agg)
			}
			a := byMsg[mid][emoji]
			if a == nil {
				orderSeq++
				a = &agg{emoji: emoji, order: orderSeq}
				byMsg[mid][emoji] = a
			}
			a.users = append(a.users, ru)
		}
	}
	for mid, emap := range byMsg {
		list := make([]*agg, 0, len(emap))
		for _, a := range emap {
			list = append(list, a)
		}
		sort.Slice(list, func(i, j int) bool {
			if len(list[i].users) != len(list[j].users) {
				return len(list[i].users) > len(list[j].users)
			}
			return list[i].order < list[j].order
		})
		res := make([]model.MessageReaction, 0, len(list))
		for _, a := range list {
			res = append(res, model.MessageReaction{Emoji: a.emoji, Count: len(a.users), Users: a.users})
		}
		out[mid] = res
	}
	return out
}

func enrichMessagesWithReactions(msgs []model.CommunityMessage) {
	if len(msgs) == 0 {
		return
	}
	ids := make([]int, len(msgs))
	for i := range msgs {
		ids[i] = msgs[i].ID
	}
	rmap := fetchReactionsForMessages(ids)
	for i := range msgs {
		if list := rmap[msgs[i].ID]; len(list) > 0 {
			msgs[i].Reactions = list
		}
	}
}

func handleCommunityMessageReactions(w http.ResponseWriter, r *http.Request, comm model.Community, msgID int, me string) {
	var chID int
	if db.QueryRow("SELECT channel_id FROM community_messages WHERE id = ? AND community_id = ?", msgID, comm.ID).Scan(&chID) != nil {
		writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
		return
	}
	if r.Method == http.MethodGet {
		if me != "" && !memberCanAccessChannel(comm, chID, me, model.PermViewChannels) {
			writeErr(w, http.StatusForbidden, "Bu kanalı görüntüleme izniniz yok.")
			return
		}
		rmap := fetchReactionsForMessages([]int{msgID})
		list := rmap[msgID]
		if list == nil {
			list = []model.MessageReaction{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"message_id": msgID, "reactions": list})
		return
	}
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Tepki vermek için giriş yapmalısınız.")
		return
	}
	var req struct {
		Emoji string `json:"emoji"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz tepki verisi.")
		return
	}
	emoji := textutil.TruncateRunes(strings.TrimSpace(req.Emoji), 160)
	if emoji == "" {
		writeErr(w, http.StatusBadRequest, "Emoji boş olamaz.")
		return
	}
	var existingID int
	errEx := db.QueryRow("SELECT id FROM community_message_reactions WHERE message_id = ? AND emoji = ? AND username = ?", msgID, emoji, me).Scan(&existingID)
	if errEx == nil && existingID > 0 {
		_, _ = db.Exec("DELETE FROM community_message_reactions WHERE id = ?", existingID)
	} else {
		if !memberCanAccessChannel(comm, chID, me, model.PermViewChannels|model.PermAddReactions) {
			writeErr(w, http.StatusForbidden, "Bu kanalda 'Tepki Ekle' iznine sahip değilsiniz.")
			return
		}
		var distinctCnt int
		_ = db.QueryRow("SELECT COUNT(DISTINCT emoji) FROM community_message_reactions WHERE message_id = ?", msgID).Scan(&distinctCnt)
		var alreadyEmoji int
		_ = db.QueryRow("SELECT COUNT(*) FROM community_message_reactions WHERE message_id = ? AND emoji = ?", msgID, emoji).Scan(&alreadyEmoji)
		if alreadyEmoji == 0 && distinctCnt >= 20 {
			writeErr(w, http.StatusBadRequest, "Bir mesaja en fazla 20 farklı tepki eklenebilir.")
			return
		}
		_, _ = db.Exec("INSERT IGNORE INTO community_message_reactions (message_id, community_id, channel_id, emoji, username) VALUES (?, ?, ?, ?, ?)",
			msgID, comm.ID, chID, emoji, me)
	}
	rmap := fetchReactionsForMessages([]int{msgID})
	list := rmap[msgID]
	if list == nil {
		list = []model.MessageReaction{}
	}
	payload := map[string]any{
		"community_id": comm.ID,
		"channel_id":   chID,
		"message_id":   msgID,
		"reactions":    list,
	}
	hub.BroadcastToCommunity(comm.ID, "community_msg_reactions", payload)
	writeJSON(w, http.StatusOK, payload)
}
