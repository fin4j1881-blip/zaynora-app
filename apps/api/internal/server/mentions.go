package server

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"

	"wave/internal/model"
	"wave/internal/textutil"
)

var mentionRe = regexp.MustCompile(`@([a-zA-Z0-9._-]{2,32})`)

func recordMessageMentions(comm model.Community, channelID, msgID int, sender, content string) {
	if content == "" || comm.ID <= 0 || !strings.Contains(content, "@") {
		return
	}
	matches := mentionRe.FindAllStringSubmatch(content, 20)
	targets := []string{}
	seen := map[string]bool{}
	wantEveryone := false
	wantHere := false
	canMassMention := strings.EqualFold(comm.OwnerUsername, sender) || memberCanAccessChannel(comm, channelID, sender, model.PermMentionEveryone)

	for _, m := range matches {
		t := strings.ToLower(m[1])
		if t == "everyone" {
			wantEveryone = true
			continue
		}
		if t == "here" {
			wantHere = true
			continue
		}
		if t == "" || strings.EqualFold(t, sender) || seen[t] {
			continue
		}
		seen[t] = true
		targets = append(targets, t)
	}

	if canMassMention {
		if wantEveryone {
			if rows, err := db.Query("SELECT username FROM community_members WHERE community_id = ? LIMIT 300", comm.ID); err == nil {
				for rows.Next() {
					var u string
					if rows.Scan(&u) == nil {
						lu := strings.ToLower(u)
						if lu != "" && !strings.EqualFold(lu, sender) && !seen[lu] {
							seen[lu] = true
							targets = append(targets, lu)
						}
					}
				}
				rows.Close()
			}
		} else if wantHere {
			if rows, err := db.Query(`SELECT cm.username FROM community_members cm
				JOIN users u ON u.username = cm.username
				WHERE cm.community_id = ? AND u.status = 'online' LIMIT 300`, comm.ID); err == nil {
				for rows.Next() {
					var u string
					if rows.Scan(&u) == nil {
						lu := strings.ToLower(u)
						if lu != "" && !strings.EqualFold(lu, sender) && !seen[lu] {
							seen[lu] = true
							targets = append(targets, lu)
						}
					}
				}
				rows.Close()
			}
		}

		// Role mentions: match @RoleName or @role_name (case-insensitive)
		lowerContent := strings.ToLower(content)
		roles := fetchCommunityRoles(comm.ID)
		matchedRoleIDs := []int{}
		for _, r := range roles {
			if r.IsEveryone || strings.TrimSpace(r.Name) == "" {
				continue
			}
			rLow := strings.ToLower(strings.TrimSpace(r.Name))
			rUnder := strings.ReplaceAll(rLow, " ", "_")
			if strings.Contains(lowerContent, "@"+rLow) || (rUnder != rLow && strings.Contains(lowerContent, "@"+rUnder)) {
				matchedRoleIDs = append(matchedRoleIDs, r.ID)
			}
		}
		for _, rid := range matchedRoleIDs {
			if rows, err := db.Query("SELECT username FROM community_member_roles WHERE community_id = ? AND role_id = ? LIMIT 300", comm.ID, rid); err == nil {
				for rows.Next() {
					var u string
					if rows.Scan(&u) == nil {
						lu := strings.ToLower(u)
						if lu != "" && !strings.EqualFold(lu, sender) && !seen[lu] {
							seen[lu] = true
							targets = append(targets, lu)
						}
					}
				}
				rows.Close()
			}
		}
	}

	if len(targets) == 0 {
		return
	}
	for _, target := range targets {
		var realUser string
		if db.QueryRow("SELECT username FROM community_members WHERE community_id = ? AND LOWER(username) = ? LIMIT 1", comm.ID, target).Scan(&realUser) != nil || realUser == "" {
			continue
		}
		if !memberCanAccessChannel(comm, channelID, realUser, model.PermViewChannels) {
			continue
		}
		var muted, notifOn int
		_ = db.QueryRow("SELECT COUNT(*) FROM community_mutes WHERE community_id = ? AND username = ?", comm.ID, realUser).Scan(&muted)
		_ = db.QueryRow("SELECT COALESCE(notifications_enabled, 1) FROM users WHERE username = ?", realUser).Scan(&notifOn)
		if muted > 0 || notifOn == 0 {
			continue
		}
		_, _ = db.Exec("INSERT INTO user_mentions (username, community_id, channel_id, message_id) VALUES (?, ?, ?, ?)", realUser, comm.ID, channelID, msgID)
		var cnt, chCnt int
		_ = db.QueryRow("SELECT COUNT(*) FROM user_mentions WHERE username = ? AND community_id = ?", realUser, comm.ID).Scan(&cnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM user_mentions WHERE username = ? AND channel_id = ?", realUser, channelID).Scan(&chCnt)
		hub.SendToUsers([]string{realUser}, "mention_notify", map[string]any{
			"community_id":        comm.ID,
			"community_public_id": comm.PublicID,
			"community_name":      comm.Name,
			"channel_id":          channelID,
			"sender":              sender,
			"content":             textutil.TruncateRunes(content, 100),
			"count":               cnt,
			"channel_count":       chCnt,
		})
	}
}

func handleMyMentions(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, map[string]any{"counts": map[string]int{}, "channel_counts": map[int]int{}, "muted_communities": []string{}, "notifications_enabled": true})
		return
	}
	counts := map[string]int{}
	if rows, err := db.Query(`SELECT c.public_id, COUNT(*) FROM user_mentions um JOIN communities c ON c.id = um.community_id WHERE um.username = ? GROUP BY c.public_id`, me); err == nil {
		for rows.Next() {
			var pub string
			var cnt int
			if rows.Scan(&pub, &cnt) == nil {
				counts[pub] = cnt
			}
		}
		rows.Close()
	}
	chCounts := map[int]int{}
	if rows, err := db.Query(`SELECT channel_id, COUNT(*) FROM user_mentions WHERE username = ? GROUP BY channel_id`, me); err == nil {
		for rows.Next() {
			var cid, cnt int
			if rows.Scan(&cid, &cnt) == nil && cid > 0 {
				chCounts[cid] = cnt
			}
		}
		rows.Close()
	}
	muted := []string{}
	if rows, err := db.Query(`SELECT c.public_id FROM community_mutes cm JOIN communities c ON c.id = cm.community_id WHERE cm.username = ?`, me); err == nil {
		for rows.Next() {
			var pub string
			if rows.Scan(&pub) == nil {
				muted = append(muted, pub)
			}
		}
		rows.Close()
	}
	notifOn := true
	var nInt int
	if db.QueryRow("SELECT COALESCE(notifications_enabled, 1) FROM users WHERE username = ?", me).Scan(&nInt) == nil {
		notifOn = nInt != 0
	}
	writeJSON(w, http.StatusOK, map[string]any{"counts": counts, "channel_counts": chCounts, "muted_communities": muted, "notifications_enabled": notifOn})
}

func handleNotificationsSetting(w http.ResponseWriter, r *http.Request) {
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
		Enabled bool `json:"enabled"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	_, _ = db.Exec("UPDATE users SET notifications_enabled = ? WHERE username = ?", req.Enabled, me)
	writeJSON(w, http.StatusOK, map[string]any{"notifications_enabled": req.Enabled})
}

func handleCommunityRead(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş gerekli")
		return
	}
	var req struct {
		ChannelID int `json:"channel_id"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.ChannelID > 0 {
		_, _ = db.Exec("DELETE FROM user_mentions WHERE username = ? AND community_id = ? AND channel_id = ?", me, comm.ID, req.ChannelID)
	} else {
		_, _ = db.Exec("DELETE FROM user_mentions WHERE username = ? AND community_id = ?", me, comm.ID)
	}
	var rem int
	_ = db.QueryRow("SELECT COUNT(*) FROM user_mentions WHERE username = ? AND community_id = ?", me, comm.ID).Scan(&rem)
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "remaining": rem})
}

func handleCommunityMute(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş gerekli")
		return
	}
	var cnt int
	_ = db.QueryRow("SELECT COUNT(*) FROM community_mutes WHERE username = ? AND community_id = ?", me, comm.ID).Scan(&cnt)
	muted := false
	if cnt > 0 {
		_, _ = db.Exec("DELETE FROM community_mutes WHERE username = ? AND community_id = ?", me, comm.ID)
	} else {
		_, _ = db.Exec("INSERT IGNORE INTO community_mutes (username, community_id) VALUES (?, ?)", me, comm.ID)
		_, _ = db.Exec("DELETE FROM user_mentions WHERE username = ? AND community_id = ?", me, comm.ID)
		muted = true
	}
	writeJSON(w, http.StatusOK, map[string]any{"muted": muted, "public_id": comm.PublicID})
}
