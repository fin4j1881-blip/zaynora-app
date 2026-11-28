package server

import "strings"

func applyBotPresence(botUsername, status, activityType, rawActivity string) {
	st := "online"
	if strings.EqualFold(strings.TrimSpace(status), "dnd") {
		st = "dnd"
	} else if strings.EqualFold(strings.TrimSpace(status), "offline") {
		st = "offline"
	}
	act := sanitizeTextInput(strings.ReplaceAll(rawActivity, "\n", " "), 100)
	at := strings.ToLower(strings.TrimSpace(activityType))
	customText := ""
	mediaTitle := ""
	if act != "" {
		switch at {
		case "playing":
			customText = "Oynuyor: " + act
		case "watching":
			customText = "İzliyor: " + act
		case "listening":
			mediaTitle = act
			customText = "Dinliyor: " + act
		default:
			// Plain custom status (just like a regular user, no forced prefix!)
			customText = act
		}
	}
	_, _ = db.Exec("UPDATE users SET status = ?, custom_status = ?, media_title = ? WHERE username = ?",
		st, customText, mediaTitle, botUsername)
	// Broadcast ONLY lightweight bot_presence (bots are excluded from /api/users, so never trigger a global /api/users thundering herd!)
	hub.Broadcast("bot_presence", map[string]any{
		"username":      botUsername,
		"status":        st,
		"activity_type": at,
		"activity":      act,
		"custom_status": customText,
	})
}

func fetchBotGuildsAndStats(botUsername string) (guilds []map[string]any, stats map[string]int) {
	guilds = []map[string]any{}
	totalMembers := 0
	totalChannels := 0
	commIDs := []int{}

	rows, err := db.Query(`SELECT c.id, c.public_id, c.name, c.description, c.icon_url, c.boost_count,
		(SELECT COUNT(*) FROM community_members x WHERE x.community_id = c.id) AS mcnt,
		(SELECT COUNT(*) FROM community_channels ch WHERE ch.community_id = c.id) AS ccnt
		FROM communities c
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = ?
		ORDER BY c.id ASC`, botUsername)
	if err == nil {
		for rows.Next() {
			var id, boost, mcnt, ccnt int
			var pub, name, desc, icon string
			if rows.Scan(&id, &pub, &name, &desc, &icon, &boost, &mcnt, &ccnt) == nil {
				commIDs = append(commIDs, id)
				totalMembers += mcnt
				totalChannels += ccnt
				chList := []map[string]any{}
				if cr, cerr := db.Query("SELECT id, name, kind, category_id, position FROM community_channels WHERE community_id = ? ORDER BY position ASC, id ASC", id); cerr == nil {
					for cr.Next() {
						var cid, catID, pos int
						var cname, ckind string
						if cr.Scan(&cid, &cname, &ckind, &catID, &pos) == nil {
							chList = append(chList, map[string]any{
								"id": cid, "name": cname, "kind": ckind, "category_id": catID, "position": pos,
							})
						}
					}
					cr.Close()
				}
				guilds = append(guilds, map[string]any{
					"id":             id,
					"public_id":      pub,
					"name":           name,
					"description":    desc,
					"icon_url":       icon,
					"boost_count":    boost,
					"members_count":  mcnt,
					"channels_count": ccnt,
					"channels":       chList,
				})
			}
		}
		rows.Close()
	}

	uniqueUsers := 0
	if len(commIDs) > 0 {
		ph := make([]string, len(commIDs))
		args := make([]any, len(commIDs))
		for i, id := range commIDs {
			ph[i] = "?"
			args[i] = id
		}
		_ = db.QueryRow("SELECT COUNT(DISTINCT username) FROM community_members WHERE community_id IN ("+strings.Join(ph, ",")+")", args...).Scan(&uniqueUsers)
	}
	stats = map[string]int{
		"guilds_count":   len(guilds),
		"total_members":  totalMembers,
		"unique_users":   uniqueUsers,
		"total_channels": totalChannels,
	}
	return guilds, stats
}
