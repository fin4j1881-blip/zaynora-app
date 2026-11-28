package server

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
	"wave/internal/textutil"
)

var (
	adminSessMu sync.RWMutex
	adminSess   = make(map[string]time.Time)
)

func getAdminPassword() string {
	pw := strings.TrimSpace(os.Getenv("ZAYNORA_ADMIN_PASSWORD"))
	if pw == "" {
		return "zaynora-admin-2026"
	}
	return pw
}

func serveAdminPanel(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	absPublic, _ := filepath.Abs(webRootDir)
	http.ServeFile(w, r, filepath.Join(absPublic, "admin.html"))
}

func requireAdmin(r *http.Request) bool {
	tok := strings.TrimSpace(r.Header.Get("X-Admin-Token"))
	if tok == "" {
		if c, err := r.Cookie("zaynora_admin_token"); err == nil {
			tok = strings.TrimSpace(c.Value)
		}
	}
	if tok == "" {
		return false
	}
	adminSessMu.RLock()
	exp, ok := adminSess[tok]
	adminSessMu.RUnlock()
	if !ok || time.Now().After(exp) {
		if ok {
			adminSessMu.Lock()
			delete(adminSess, tok)
			adminSessMu.Unlock()
		}
		return false
	}
	return true
}

func handleAdminLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek.")
		return
	}
	expected := getAdminPassword()
	if subtle.ConstantTimeCompare([]byte(req.Password), []byte(expected)) != 1 {
		writeErr(w, http.StatusUnauthorized, "Yönetici şifresi hatalı.")
		return
	}
	tok := generateToken()
	adminSessMu.Lock()
	adminSess[tok] = time.Now().Add(24 * time.Hour)
	adminSessMu.Unlock()
	http.SetCookie(w, &http.Cookie{
		Name: "zaynora_admin_token", Value: tok, Path: "/", HttpOnly: true,
		Secure: isHTTPSRequest(r), SameSite: http.SameSiteLaxMode, MaxAge: 86400,
	})
	recordAdminLog("system", "admin_login", "admin", r.RemoteAddr, "Yönetici paneline giriş yapıldı")
	writeJSON(w, http.StatusOK, map[string]string{"token": tok})
}

func handleAdminSubroute(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(r) {
		writeErr(w, http.StatusUnauthorized, "Admin oturumu geçersiz veya süresi dolmuş.")
		return
	}
	p := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/admin/"), "/")
	parts := strings.Split(p, "/")
	res := parts[0]

	switch res {
	case "upload":
		handleAdminUpload(w, r)
		return

	case "traffic":
		handleAdminTraffic(w, r, parts)
		return

	case "logs":
		handleAdminLogs(w, r)
		return

	case "incidents":
		handleAdminIncidents(w, r, parts)
		return

	case "store-items":
		handleAdminStoreItems(w, r, parts)
		return
	case "payment-settings":
		handleAdminPaymentSettings(w, r)
		return
	case "credits":
		handleAdminGrantCredits(w, r)
		return

	case "guild-tag-icons":
		handleAdminGuildTagIcons(w, r, parts)
		return

	case "overview":
		var uCnt, cCnt, bCnt, appCnt, botVerCnt, badgeCnt, boostSum int
		_ = db.QueryRow("SELECT COUNT(*) FROM users WHERE COALESCE(is_bot, 0) = 0").Scan(&uCnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM communities").Scan(&cCnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM bots").Scan(&bCnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM community_discover_apps WHERE status = 'pending'").Scan(&appCnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM bot_verification_requests WHERE status = 'pending'").Scan(&botVerCnt)
		_ = db.QueryRow("SELECT COUNT(*) FROM badges").Scan(&badgeCnt)
		_ = db.QueryRow("SELECT COALESCE(SUM(boost_count), 0) FROM communities").Scan(&boostSum)
		writeJSON(w, http.StatusOK, map[string]int{
			"users": uCnt, "communities": cCnt, "bots": bCnt,
			"pending_apps": appCnt, "pending_bot_verifications": botVerCnt, "badges": badgeCnt, "total_boosts": boostSum,
		})
		return

	case "bot-verifications":
		handleAdminBotVerifications(w, r, parts)
		return

	case "users":
		if len(parts) == 1 && r.Method == http.MethodGet {
			users, _ := fetchAllUsers()
			enrichUsersBadges(users)
			writeJSON(w, http.StatusOK, users)
			return
		}
		if len(parts) == 2 {
			target := strings.ToLower(strings.TrimSpace(parts[1]))
			if r.Method == http.MethodPut || r.Method == http.MethodPatch {
				var req struct {
					DisplayName string `json:"display_name"`
					Bio         string `json:"bio"`
					Credits     *int   `json:"credits"`
					Status      string `json:"status"`
					BadgeIDs    *[]int `json:"badge_ids"`
				}
				if json.NewDecoder(r.Body).Decode(&req) != nil {
					writeErr(w, http.StatusBadRequest, "Geçersiz kullanıcı verisi.")
					return
				}
				u, err := fetchUserByUsername(target)
				if err != nil {
					writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
					return
				}
				disp := strings.TrimSpace(req.DisplayName)
				if disp == "" {
					disp = u.DisplayName
				}
				credits := u.Credits
				if req.Credits != nil && *req.Credits >= 0 {
					credits = *req.Credits
				}
				st := u.Status
				if model.IsValidStatus(req.Status) {
					st = req.Status
				}
				_, _ = db.Exec("UPDATE users SET display_name=?, bio=?, credits=?, status=?, preferred_status=? WHERE username=?",
					disp, textutil.TruncateRunes(req.Bio, 180), credits, st, st, target)
				if req.BadgeIDs != nil {
					_, _ = db.Exec("DELETE FROM user_badges WHERE username = ?", target)
					for _, bid := range *req.BadgeIDs {
						_, _ = db.Exec("INSERT IGNORE INTO user_badges (username, badge_id) VALUES (?, ?)", target, bid)
					}
				}
				if credits != u.Credits {
					recordAdminLog("credit", "credits_updated", "admin", "@"+target, "Kredi: "+strconv.Itoa(u.Credits)+" → "+strconv.Itoa(credits))
				}
				recordAdminLog("user", "user_edited", "admin", "@"+target, "Ad: "+disp+" | Kredi: "+strconv.Itoa(credits))
				hub.Broadcast("users_changed", map[string]string{"username": target})
				updated, _ := fetchUserByUsername(target)
				writeJSON(w, http.StatusOK, updated)
				return
			}
			if r.Method == http.MethodDelete {
				if cid, chid := hub.LeaveVoice(target); chid > 0 {
					hub.BroadcastToCommunity(cid, "voice_roster", map[string]any{"community_id": cid, "channel_id": chid, "participants": hub.GetChannelVoice(chid)})
				}
				_, _ = db.Exec("DELETE FROM sessions WHERE username = ?", target)
				_, _ = db.Exec("DELETE FROM user_badges WHERE username = ?", target)
				_, _ = db.Exec("DELETE FROM friendships WHERE requester = ? OR addressee = ?", target, target)
				_, _ = db.Exec("DELETE FROM user_blocks WHERE blocker = ? OR blocked = ?", target, target)
				_, _ = db.Exec("DELETE FROM community_member_roles WHERE username = ?", target)
				_, _ = db.Exec("DELETE FROM community_members WHERE username = ?", target)
				_, _ = db.Exec("DELETE FROM user_boosts WHERE username = ?", target)
				_, _ = db.Exec("DELETE FROM dm_threads WHERE owner_username = ? OR peer_username = ?", target, target)
				_, _ = db.Exec("DELETE FROM messages WHERE sender = ? OR receiver = ?", target, target)
				_, _ = db.Exec("DELETE FROM bots WHERE owner_username = ?", target)
				_, _ = db.Exec("DELETE FROM users WHERE username = ? AND COALESCE(is_bot, 0) = 0", target)
				recordAdminLog("user", "user_deleted", "admin", "@"+target, "Kullanıcı hesabı kalıcı olarak silindi")
				hub.Broadcast("users_changed", map[string]string{"username": target})
				writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
				return
			}
		}

	case "communities":
		if len(parts) == 1 && r.Method == http.MethodGet {
			rows, err := db.Query(`SELECT id, public_id, invite_code, name, description, icon_color, icon_url, banner_url,
				owner_username, is_public, boost_count, show_boost_bar, welcome_channel_id, boost_channel_id, discover_status, discover_category,
				(SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = communities.id)
				FROM communities ORDER BY id DESC`)
			if err != nil {
				writeErr(w, http.StatusInternalServerError, err.Error())
				return
			}
			comms := []model.Community{}
			for rows.Next() {
				var c model.Community
				if rows.Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL,
					&c.OwnerUsername, &c.IsPublic, &c.BoostCount, &c.ShowBoostBar, &c.WelcomeChannelID, &c.BoostChannelID, &c.DiscoverStatus, &c.DiscoverCategory, &c.MembersCount) == nil {
					comms = append(comms, c)
				}
			}
			rows.Close()
			enrichCommunitiesBadges(comms)
			writeJSON(w, http.StatusOK, comms)
			return
		}
		if len(parts) == 2 {
			pubID := strings.ToUpper(strings.TrimSpace(parts[1]))
			comm, err := fetchCommunityByPublicID(pubID, "")
			if err != nil {
				writeErr(w, http.StatusNotFound, "Topluluk bulunamadı.")
				return
			}
			if r.Method == http.MethodPut || r.Method == http.MethodPatch {
				var req struct {
					Name             string  `json:"name"`
					Description      string  `json:"description"`
					IsPublic         *bool   `json:"is_public"`
					BoostCount       *int    `json:"boost_count"`
					DiscoverStatus   string  `json:"discover_status"`
					DiscoverCategory string  `json:"discover_category"`
					BannerURL        *string `json:"banner_url"`
					BadgeIDs         *[]int  `json:"badge_ids"`
				}
				if json.NewDecoder(r.Body).Decode(&req) != nil {
					writeErr(w, http.StatusBadRequest, "Geçersiz topluluk verisi.")
					return
				}
				name := strings.TrimSpace(req.Name)
				if name == "" {
					name = comm.Name
				}
				desc := textutil.TruncateRunes(strings.TrimSpace(req.Description), 260)
				isPub := comm.IsPublic
				if req.IsPublic != nil {
					isPub = *req.IsPublic
				}
				boosts := comm.BoostCount
				if req.BoostCount != nil && *req.BoostCount >= 0 {
					boosts = *req.BoostCount
				}
				dStatus := comm.DiscoverStatus
				if req.DiscoverStatus == "none" || req.DiscoverStatus == "pending" || req.DiscoverStatus == "approved" || req.DiscoverStatus == "rejected" {
					dStatus = req.DiscoverStatus
				}
				dCat := comm.DiscoverCategory
				if strings.TrimSpace(req.DiscoverCategory) != "" {
					dCat = textutil.TruncateRunes(req.DiscoverCategory, 48)
				}
				banner := comm.BannerURL
				if req.BannerURL != nil && isSafeCommImageURL(*req.BannerURL) {
					banner = strings.TrimSpace(*req.BannerURL)
				}
				_, _ = db.Exec("UPDATE communities SET name=?, description=?, is_public=?, boost_count=?, discover_status=?, discover_category=?, banner_url=? WHERE id=?",
					name, desc, isPub, boosts, dStatus, dCat, banner, comm.ID)
				if req.BadgeIDs != nil {
					_, _ = db.Exec("DELETE FROM community_badges WHERE community_id = ?", comm.ID)
					for _, bid := range *req.BadgeIDs {
						_, _ = db.Exec("INSERT IGNORE INTO community_badges (community_id, badge_id) VALUES (?, ?)", comm.ID, bid)
					}
				}
				recordAdminLog("community", "community_edited", "admin", name+" ("+pubID+")", "Boost: "+strconv.Itoa(boosts)+" | Keşfet: "+dStatus)
				hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
				hub.Broadcast("communities_discover_changed", map[string]string{"public_id": pubID})
				updated, _ := fetchCommunityByPublicID(pubID, "")
				writeJSON(w, http.StatusOK, updated)
				return
			}
			if r.Method == http.MethodDelete {
				if rows, qErr := db.Query("SELECT id FROM community_channels WHERE community_id = ? AND kind = 'voice'", comm.ID); qErr == nil {
					for rows.Next() {
						var vch int
						if rows.Scan(&vch) == nil {
							_, evicted := hub.EvictVoiceChannel(vch)
							hub.SendToUsers(evicted, "voice_channel_deleted", map[string]any{"community_id": comm.ID, "channel_id": vch})
						}
					}
					rows.Close()
				}
				hub.BroadcastToCommunity(comm.ID, "community_deleted", map[string]string{"public_id": pubID})
				for _, q := range []string{
					"DELETE FROM community_channel_overwrites WHERE channel_id IN (SELECT id FROM community_channels WHERE community_id = ?)",
					"DELETE FROM community_member_roles WHERE community_id = ?",
					"DELETE FROM community_roles WHERE community_id = ?",
					"DELETE FROM community_categories WHERE community_id = ?",
					"DELETE FROM community_messages WHERE community_id = ?",
					"DELETE FROM community_channels WHERE community_id = ?",
					"DELETE FROM community_bans WHERE community_id = ?",
					"DELETE FROM community_members WHERE community_id = ?",
					"DELETE FROM community_emojis WHERE community_id = ?",
					"UPDATE user_boosts SET community_id = 0, last_moved_at = NULL WHERE community_id = ?",
					"DELETE FROM community_boosts WHERE community_id = ?",
					"DELETE FROM community_audit_logs WHERE community_id = ?",
					"DELETE FROM community_badges WHERE community_id = ?",
					"DELETE FROM community_discover_apps WHERE community_id = ?",
					"DELETE FROM communities WHERE id = ?",
				} {
					_, _ = db.Exec(q, comm.ID)
				}
				recordAdminLog("community", "community_deleted", "admin", comm.Name+" ("+pubID+")", "Topluluk admin tarafından silindi")
				writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
				return
			}
		}

	case "bots":
		if len(parts) == 1 && r.Method == http.MethodGet {
			rows, err := db.Query(`SELECT b.id, b.public_id, b.bot_username, b.owner_username, b.is_public, b.default_permissions,
				b.bot_slug, b.discriminator, b.short_description, COALESCE(b.long_description, ''), b.tags,
				COALESCE(u.display_name, b.bot_username), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.status, 'offline'),
				(SELECT COUNT(*) FROM community_members cm WHERE cm.username = b.bot_username)
				FROM bots b JOIN users u ON u.username = b.bot_username ORDER BY b.id DESC`)
			if err != nil {
				writeErr(w, http.StatusInternalServerError, err.Error())
				return
			}
			defer rows.Close()
			list := []model.BotApp{}
			for rows.Next() {
				var b model.BotApp
				var tagsStr string
				if rows.Scan(&b.ID, &b.PublicID, &b.BotUsername, &b.OwnerUsername, &b.IsPublic, &b.DefaultPerms,
					&b.BotSlug, &b.Discriminator, &b.ShortDescription, &b.LongDescription, &tagsStr,
					&b.DisplayName, &b.AvatarURL, &b.AvatarColor, &b.Status, &b.GuildsCount) == nil {
					b.Tags = parseBotTags(tagsStr)
					if b.BotSlug != "" && b.Discriminator != "" {
						b.BotTag = b.BotSlug + "#" + b.Discriminator
					}
					b.IsOnlineWS = botGW != nil && botGW.IsOnline(b.BotUsername)
					b.Badges = fetchUserBadges(b.BotUsername)
					list = append(list, b)
				}
			}
			writeJSON(w, http.StatusOK, list)
			return
		}
		if len(parts) == 2 {
			pubID := strings.ToUpper(strings.TrimSpace(parts[1]))
			bot, err := fetchBotByPublicID(pubID)
			if err != nil {
				writeErr(w, http.StatusNotFound, "Bot bulunamadı.")
				return
			}
			if r.Method == http.MethodPut || r.Method == http.MethodPatch {
				var req struct {
					DisplayName      string `json:"display_name"`
					ShortDescription string `json:"short_description"`
					LongDescription  string `json:"long_description"`
					IsPublic         *bool  `json:"is_public"`
					BadgeIDs         *[]int `json:"badge_ids"`
				}
				_ = json.NewDecoder(r.Body).Decode(&req)
				disp := strings.TrimSpace(req.DisplayName)
				if disp == "" {
					disp = bot.DisplayName
				}
				sd := textutil.TruncateRunes(strings.TrimSpace(req.ShortDescription), 160)
				ld := textutil.TruncateRunes(strings.TrimSpace(req.LongDescription), 2500)
				isPub := bot.IsPublic
				if req.IsPublic != nil {
					isPub = *req.IsPublic
				}
				_, _ = db.Exec("UPDATE users SET display_name = ?, bio = ? WHERE username = ?", disp, sd, bot.BotUsername)
				_, _ = db.Exec("UPDATE bots SET short_description = ?, long_description = ?, is_public = ? WHERE id = ?", sd, ld, isPub, bot.ID)
				if req.BadgeIDs != nil {
					_, _ = db.Exec("DELETE FROM user_badges WHERE username = ?", bot.BotUsername)
					for _, bid := range *req.BadgeIDs {
						_, _ = db.Exec("INSERT IGNORE INTO user_badges (username, badge_id) VALUES (?, ?)", bot.BotUsername, bid)
					}
				}
				recordAdminLog("bot", "bot_edited", "admin", disp+" ("+pubID+")", "Bot profili/rozetleri güncellendi")
				hub.Broadcast("users_changed", map[string]string{"username": bot.BotUsername})
				updated, _ := fetchBotByPublicID(pubID)
				writeJSON(w, http.StatusOK, updated)
				return
			}
			if r.Method == http.MethodDelete {
				botGW.KickBot(bot.BotUsername)
				_, _ = db.Exec("DELETE FROM user_badges WHERE username = ?", bot.BotUsername)
				_, _ = db.Exec("DELETE FROM community_member_roles WHERE username = ?", bot.BotUsername)
				_, _ = db.Exec("DELETE FROM community_members WHERE username = ?", bot.BotUsername)
				_, _ = db.Exec("DELETE FROM community_messages WHERE sender = ?", bot.BotUsername)
				_, _ = db.Exec("DELETE FROM bots WHERE id = ?", bot.ID)
				_, _ = db.Exec("DELETE FROM users WHERE username = ?", bot.BotUsername)
				recordAdminLog("bot", "bot_deleted", "admin", bot.DisplayName+" ("+pubID+")", "Bot admin tarafından kalıcı silindi")
				hub.Broadcast("users_changed", map[string]string{"username": bot.BotUsername})
				writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
				return
			}
		}

	case "discover-apps":
		if len(parts) == 1 && r.Method == http.MethodGet {
			rows, err := db.Query(`SELECT a.id, a.community_id, c.public_id, c.name, c.owner_username,
				a.category, a.summary, COALESCE(a.reason, ''), a.status, a.admin_note,
				DATE_FORMAT(a.created_at, '%d.%m.%Y %H:%i'), COALESCE(DATE_FORMAT(a.reviewed_at, '%d.%m.%Y %H:%i'), '')
				FROM community_discover_apps a JOIN communities c ON c.id = a.community_id ORDER BY FIELD(a.status, 'pending', 'approved', 'rejected'), a.id DESC`)
			if err != nil {
				writeErr(w, http.StatusInternalServerError, err.Error())
				return
			}
			defer rows.Close()
			apps := []model.CommunityDiscoverApp{}
			for rows.Next() {
				var a model.CommunityDiscoverApp
				if rows.Scan(&a.ID, &a.CommunityID, &a.CommunityPublicID, &a.CommunityName, &a.OwnerUsername,
					&a.Category, &a.Summary, &a.Reason, &a.Status, &a.AdminNote, &a.CreatedAt, &a.ReviewedAt) == nil {
					apps = append(apps, a)
				}
			}
			writeJSON(w, http.StatusOK, apps)
			return
		}
		if len(parts) == 3 && parts[2] == "review" && r.Method == http.MethodPost {
			appID, _ := strconv.Atoi(parts[1])
			var commID int
			var commPub, cat string
			if db.QueryRow(`SELECT a.community_id, c.public_id, a.category FROM community_discover_apps a JOIN communities c ON c.id = a.community_id WHERE a.id = ?`, appID).
				Scan(&commID, &commPub, &cat) != nil {
				writeErr(w, http.StatusNotFound, "Başvuru bulunamadı.")
				return
			}
			var req struct {
				Decision  string `json:"decision"`
				AdminNote string `json:"admin_note"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if req.Decision != "approved" && req.Decision != "rejected" {
				writeErr(w, http.StatusBadRequest, "Karar approved veya rejected olmalıdır.")
				return
			}
			note := textutil.TruncateRunes(strings.TrimSpace(req.AdminNote), 240)
			_, _ = db.Exec("UPDATE community_discover_apps SET status=?, admin_note=?, reviewed_at=NOW() WHERE id=?", req.Decision, note, appID)
			if req.Decision == "approved" {
				_, _ = db.Exec("UPDATE communities SET discover_status='approved', discover_category=?, is_public=1 WHERE id=?", cat, commID)
				grantCommunityBadgeIfExists(commID, "discover_partner")
			} else {
				_, _ = db.Exec("UPDATE communities SET discover_status='rejected' WHERE id=?", commID)
			}
			writeAuditLog(commID, "admin", "discover_"+req.Decision, commPub, note)
			recordAdminLog("community", "discover_"+req.Decision, "admin", commPub, "Keşfet başvurusu: "+req.Decision+" | "+note)
			hub.BroadcastToCommunity(commID, "community_changed", map[string]string{"public_id": commPub})
			hub.Broadcast("communities_discover_changed", map[string]string{"public_id": commPub})
			writeJSON(w, http.StatusOK, map[string]string{"status": req.Decision})
			return
		}

	case "badges":
		if len(parts) == 1 && r.Method == http.MethodGet {
			rows, err := db.Query("SELECT id, slug, name, description, icon, COALESCE(image_url, ''), color, COALESCE(no_bg, 0), target_type FROM badges ORDER BY target_type ASC, id ASC")
			if err != nil {
				writeErr(w, http.StatusInternalServerError, err.Error())
				return
			}
			defer rows.Close()
			list := []model.Badge{}
			for rows.Next() {
				var b model.Badge
				if rows.Scan(&b.ID, &b.Slug, &b.Name, &b.Description, &b.Icon, &b.ImageURL, &b.Color, &b.NoBg, &b.TargetType) == nil {
					list = append(list, b)
				}
			}
			writeJSON(w, http.StatusOK, list)
			return
		}
		if len(parts) == 1 && r.Method == http.MethodPost {
			var req model.Badge
			if json.NewDecoder(r.Body).Decode(&req) != nil {
				writeErr(w, http.StatusBadRequest, "Geçersiz rozet verisi.")
				return
			}
			req.Slug = model.SlugifyBotName(req.Slug)
			if req.Slug == "bot" && strings.TrimSpace(req.Name) != "" {
				req.Slug = model.SlugifyBotName(req.Name)
			}
			req.Name = textutil.TruncateRunes(strings.TrimSpace(req.Name), 60)
			req.Description = textutil.TruncateRunes(strings.TrimSpace(req.Description), 200)
			if req.Icon == "" {
				req.Icon = "verified"
			}
			if req.Color == "" {
				req.Color = "#7C9BFF"
			}
			if req.TargetType != "community" && req.TargetType != "bot" {
				req.TargetType = "user"
			}
			imgURL := strings.TrimSpace(req.ImageURL)
			if imgURL != "" && !isSafeCommImageURL(imgURL) {
				imgURL = ""
			}
			req.ImageURL = imgURL
			if len([]rune(req.Name)) < 2 {
				writeErr(w, http.StatusBadRequest, "Rozet adı en az 2 karakter olmalıdır.")
				return
			}
			res, err := db.Exec("INSERT INTO badges (slug, name, description, icon, image_url, color, no_bg, target_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
				req.Slug, req.Name, req.Description, req.Icon, req.ImageURL, req.Color, req.NoBg, req.TargetType)
			if err != nil {
				writeErr(w, http.StatusConflict, "Bu slug ile bir rozet zaten mevcut.")
				return
			}
			lid, _ := res.LastInsertId()
			req.ID = int(lid)
			recordAdminLog("credit", "badge_created", "admin", req.Name+" ("+req.Slug+")", "Hedef: "+req.TargetType)
			writeJSON(w, http.StatusCreated, req)
			return
		}
		if len(parts) == 2 {
			bid, _ := strconv.Atoi(parts[1])
			if r.Method == http.MethodPut || r.Method == http.MethodPatch {
				var req model.Badge
				_ = json.NewDecoder(r.Body).Decode(&req)
				imgURL := strings.TrimSpace(req.ImageURL)
				if imgURL != "" && !isSafeCommImageURL(imgURL) {
					imgURL = ""
				}
				_, _ = db.Exec("UPDATE badges SET name=?, description=?, icon=?, image_url=?, color=?, no_bg=? WHERE id=?",
					textutil.TruncateRunes(req.Name, 60), textutil.TruncateRunes(req.Description, 200), req.Icon, imgURL, req.Color, req.NoBg, bid)
				recordAdminLog("credit", "badge_updated", "admin", req.Name, "Arkaplan kapalı: "+strconv.FormatBool(req.NoBg))
				hub.Broadcast("users_changed", nil)
				writeJSON(w, http.StatusOK, map[string]string{"status": "updated"})
				return
			}
			if r.Method == http.MethodDelete {
				_, _ = db.Exec("DELETE FROM user_badges WHERE badge_id = ?", bid)
				_, _ = db.Exec("DELETE FROM community_badges WHERE badge_id = ?", bid)
				_, _ = db.Exec("DELETE FROM badges WHERE id = ?", bid)
				recordAdminLog("credit", "badge_deleted", "admin", "Badge #"+strconv.Itoa(bid), "Rozet silindi")
				hub.Broadcast("users_changed", nil)
				writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
				return
			}
		}
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen admin uç noktası.")
}
