package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"wave/internal/database"
	"wave/internal/media"
	"wave/internal/model"
	"wave/internal/textutil"
)

func isSafeCommImageURL(raw string) bool {
	u := strings.TrimSpace(raw)
	return u == "" || strings.HasPrefix(u, "/uploads/") || strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://")
}

func isCommunityMember(commID int, uname string) bool {
	if uname == "" {
		return false
	}
	var c int
	return db.QueryRow("SELECT COUNT(*) FROM community_members WHERE community_id = ? AND username = ?", commID, uname).Scan(&c) == nil && c > 0
}

func isCommunityBanned(commID int, uname string) bool {
	if uname == "" {
		return false
	}
	var c int
	return db.QueryRow("SELECT COUNT(*) FROM community_bans WHERE community_id = ? AND username = ?", commID, uname).Scan(&c) == nil && c > 0
}

func fetchCommunitiesForUser(me string) (mine []model.Community, discover []model.Community) {
	const q = `SELECT c.id, c.public_id, c.invite_code, c.name, c.description, c.icon_color, c.icon_url, c.banner_url,
		c.owner_username, c.is_public, c.boost_count, c.show_boost_bar, c.welcome_channel_id, c.boost_channel_id, c.discover_status, c.discover_category,
		(SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id),
		EXISTS(SELECT 1 FROM community_members cm2 WHERE cm2.community_id = c.id AND cm2.username = ?)
		FROM communities c`

	mine = []model.Community{}
	discover = []model.Community{}
	if me != "" {
		if rows, err := db.Query(q+" JOIN community_members m ON m.community_id = c.id AND m.username = ? ORDER BY c.id DESC", me, me); err == nil {
			for rows.Next() {
				var c model.Community
				if rows.Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL,
					&c.OwnerUsername, &c.IsPublic, &c.BoostCount, &c.ShowBoostBar, &c.WelcomeChannelID, &c.BoostChannelID, &c.DiscoverStatus, &c.DiscoverCategory,
					&c.MembersCount, &c.IsMember) == nil {
					mine = append(mine, c)
				}
			}
			rows.Close()
		}
	}
	if rows, err := db.Query(q+" WHERE c.discover_status = 'approved' ORDER BY c.boost_count DESC, c.id DESC LIMIT 24", me); err == nil {
		for rows.Next() {
			var c model.Community
			if rows.Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL,
				&c.OwnerUsername, &c.IsPublic, &c.BoostCount, &c.ShowBoostBar, &c.WelcomeChannelID, &c.BoostChannelID, &c.DiscoverStatus, &c.DiscoverCategory,
				&c.MembersCount, &c.IsMember) == nil {
				discover = append(discover, c)
			}
		}
		rows.Close()
	}
	enrichCommunitiesBadges(mine)
	enrichCommunitiesBadges(discover)
	return mine, discover
}

func fetchCommunityByPublicID(pubID, viewer string) (model.Community, error) {
	var c model.Community
	err := db.QueryRow(`SELECT c.id, c.public_id, c.invite_code, c.name, c.description, c.icon_color, c.icon_url, c.banner_url,
		c.owner_username, c.is_public, c.boost_count, c.show_boost_bar, c.welcome_channel_id, c.boost_channel_id, c.discover_status, c.discover_category,
		COALESCE(c.guild_tag_text, ''), COALESCE(c.guild_tag_badge, 'bolt'), COALESCE(c.guild_tag_color, '#7C9BFF'),
		(SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id),
		EXISTS(SELECT 1 FROM community_members cm2 WHERE cm2.community_id = c.id AND cm2.username = ?)
		FROM communities c WHERE c.public_id = ?`, viewer, pubID).
		Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL,
			&c.OwnerUsername, &c.IsPublic, &c.BoostCount, &c.ShowBoostBar, &c.WelcomeChannelID, &c.BoostChannelID, &c.DiscoverStatus, &c.DiscoverCategory,
			&c.GuildTagText, &c.GuildTagBadge, &c.GuildTagColor,
			&c.MembersCount, &c.IsMember)
	if err == nil {
		applyCommunityComputed(&c)
		c.Badges = fetchCommunityBadges(c.ID)
	}
	return c, err
}

func fetchCommunityDetail(pubID, viewer string) (map[string]any, error) {
	c, err := getCommunityByPublicIDFast(pubID, viewer)
	if err != nil {
		return nil, err
	}
	if !c.IsPublic && !c.IsMember {
		return nil, errors.New("bu topluluk gizlidir")
	}

	if !c.IsMember {
		c.InviteCode = ""
		return map[string]any{
			"community":      c,
			"categories":     []model.CommunityCategory{},
			"channels":       []model.CommunityChannel{},
			"roles":          []model.CommunityRole{},
			"members":        []model.CommunityMember{},
			"bans":           []model.CommunityBan{},
			"emojis":         []model.CommunityEmoji{},
			"my_permissions": int64(0),
			"voice":          map[int][]model.VoiceParticipant{},
		}, nil
	}

	pCtx := getCommunityPermsCtxCached(c)
	categories := fetchCommunityCategories(c.ID)
	channels := []model.CommunityChannel{}
	var voiceIDs []int
	if rows, err := db.Query("SELECT id, community_id, COALESCE(category_id, 0), COALESCE(position, 0), name, kind FROM community_channels WHERE community_id = ? ORDER BY position ASC, id ASC", c.ID); err == nil {
		for rows.Next() {
			var ch model.CommunityChannel
			if rows.Scan(&ch.ID, &ch.CommunityID, &ch.CategoryID, &ch.Position, &ch.Name, &ch.Kind) == nil {
				if viewer != c.OwnerUsername && (pCtx.channelPerms(ch.ID, viewer, true)&model.PermViewChannels) == 0 {
					continue
				}
				ch.Overwrites = pCtx.overwrites[ch.ID]
				ch.UserOverwrites = pCtx.userOverwrites[ch.ID]
				channels = append(channels, ch)
				if ch.Kind == "voice" {
					voiceIDs = append(voiceIDs, ch.ID)
				}
			}
		}
		rows.Close()
	}

	members := []model.CommunityMember{}
	if rows, err := db.Query(`SELECT u.username, u.public_id, COALESCE(NULLIF(cm.nickname, ''), u.display_name), COALESCE(cm.nickname, ''),
		COALESCE(IF(u.custom_status_expires_at IS NOT NULL AND u.custom_status_expires_at < NOW(), '', u.custom_status), ''),
		u.avatar_url, u.avatar_color, u.active_avatar_decor,
		COALESCE(u.active_nameplate, 'none'), COALESCE(u.name_font, 'default'), COALESCE(u.name_gradient, 'none'), u.status, cm.role, COALESCE(u.is_bot, 0),
		GREATEST(COALESCE(b.is_verified, 0), EXISTS(SELECT 1 FROM user_badges ub JOIN badges bg ON bg.id = ub.badge_id WHERE ub.username = u.username AND bg.slug = 'verified_bot')),
		COALESCE(u.media_title, ''), COALESCE(u.current_room_id, 0),
		COALESCE(CONCAT(NULLIF(b.bot_slug, ''), '#', b.discriminator), '')
		FROM community_members cm JOIN users u ON u.username = cm.username
		LEFT JOIN bots b ON b.bot_username = u.username
		WHERE cm.community_id = ? ORDER BY FIELD(cm.role, 'owner', 'member'), FIELD(u.status, 'online', 'dnd', 'offline')`, c.ID); err == nil {
		for rows.Next() {
			var m model.CommunityMember
			if rows.Scan(&m.Username, &m.PublicID, &m.DisplayName, &m.Nickname, &m.CustomStatus, &m.AvatarURL, &m.AvatarColor, &m.ActiveAvatarDecor, &m.ActiveNameplate, &m.NameFont, &m.NameGradient, &m.Status, &m.Role, &m.IsBot, &m.IsVerified, &m.MediaTitle, &m.CurrentRoomID, &m.BotTag) == nil {
				_, rids, topCol, hoistID := pCtx.memberPerms(m.Username, true)
				if rids == nil {
					rids = []int{}
				}
				m.RoleIDs = rids
				m.TopRoleColor = topCol
				m.HoistRoleID = hoistID
				members = append(members, m)
			}
		}
		rows.Close()
	}
	enrichMembersGuildTags(members)

	myPerms, _, _, _ := pCtx.memberPerms(viewer, true)
	bans := []model.CommunityBan{}
	if viewer == c.OwnerUsername || (myPerms&model.PermBanMembers) != 0 {
		if rows, err := db.Query(`SELECT u.username, u.public_id, u.display_name, u.avatar_url, u.avatar_color, cb.reason, DATE_FORMAT(cb.created_at, '%d.%m.%Y')
			FROM community_bans cb JOIN users u ON u.username = cb.username WHERE cb.community_id = ? ORDER BY cb.created_at DESC`, c.ID); err == nil {
			for rows.Next() {
				var b model.CommunityBan
				if rows.Scan(&b.Username, &b.PublicID, &b.DisplayName, &b.AvatarURL, &b.AvatarColor, &b.Reason, &b.CreatedAt) == nil {
					bans = append(bans, b)
				}
			}
			rows.Close()
		}
	}

	var discApp *model.CommunityDiscoverApp
	if viewer == c.OwnerUsername {
		discApp = fetchCommunityDiscoverApp(c.ID)
	}
	return map[string]any{
		"community":  c,
		"categories": categories,
		"channels":   channels,
		"roles":      pCtx.roles,
		"members":    members,
		"bans":       bans,
		"emojis":     fetchCommunityEmojis(c.ID), "stickers": fetchCommunityStickers(c.ID),
		"discover_app":   discApp,
		"my_permissions": myPerms,
		"voice":          hub.GetCommunityVoice(voiceIDs), "voice_started": hub.GetCommunityVoiceStarted(voiceIDs),
	}, nil
}

func handleCommunitiesRoot(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if r.Method == http.MethodGet {
		mine, discover := fetchCommunitiesForUser(me)
		writeJSON(w, http.StatusOK, map[string]any{"mine": mine, "discover": discover})
		return
	}
	if r.Method == http.MethodPost {
		if me == "" {
			writeErr(w, http.StatusUnauthorized, "Topluluk oluşturmak için giriş yapmalısınız.")
			return
		}
		var req struct {
			Name        string `json:"name"`
			Description string `json:"description"`
			IconColor   string `json:"icon_color"`
			IsPublic    *bool  `json:"is_public"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz topluluk verisi.")
			return
		}
		name := strings.TrimSpace(req.Name)
		if len(name) < 2 {
			writeErr(w, http.StatusBadRequest, "Topluluk adı en az 2 karakter olmalıdır.")
			return
		}
		color := strings.TrimSpace(req.IconColor)
		if color == "" {
			color = "#5B76E8"
		}
		isPub := true
		if req.IsPublic != nil {
			isPub = *req.IsPublic
		}
		pubID := database.GenerateCommunityPublicID(db)
		invite := generateCode("", 8)
		res, err := db.Exec("INSERT INTO communities (public_id, invite_code, name, description, icon_color, owner_username, is_public) VALUES (?, ?, ?, ?, ?, ?, ?)",
			pubID, invite, name, strings.TrimSpace(req.Description), color, me, isPub)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Topluluk oluşturulamadı.")
			return
		}
		cid, _ := res.LastInsertId()
		_ = ensureEveryoneRole(int(cid))
		_, _ = db.Exec("INSERT INTO community_members (community_id, username, role) VALUES (?, ?, 'owner')", cid, me)
		ch1 := database.GenerateChannelID(db)
		ch2 := database.GenerateChannelID(db)
		ch3 := database.GenerateChannelID(db)
		_, _ = db.Exec("INSERT INTO community_channels (id, community_id, category_id, position, name, kind) VALUES (?, ?, 0, 0, 'Genel Sohbet', 'text'), (?, ?, 0, 1, 'Müzik Paylaşımı', 'text'), (?, ?, 0, 2, 'Sesli Salon', 'voice')", ch1, cid, ch2, cid, ch3, cid)
		detail, _ := fetchCommunityDetail(pubID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleCommunityInviteJoin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Topluluğa katılmak için giriş yapmalısınız.")
		return
	}
	var req struct {
		Code string `json:"code"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	if idx := strings.LastIndex(code, "/"); idx >= 0 {
		code = code[idx+1:]
	}
	if code == "" {
		writeErr(w, http.StatusBadRequest, "Davet kodu veya topluluk ID girin.")
		return
	}
	var cid int
	var pubID string
	if db.QueryRow("SELECT id, public_id FROM communities WHERE invite_code = ? OR public_id = ?", code, code).Scan(&cid, &pubID) != nil {
		writeErr(w, http.StatusNotFound, "Geçerli bir topluluk veya davet kodu bulunamadı.")
		return
	}
	if isCommunityBanned(cid, me) {
		writeErr(w, http.StatusForbidden, "Bu topluluktan yasaklandınız.")
		return
	}
	resJoin, _ := db.Exec("INSERT IGNORE INTO community_members (community_id, username, role) VALUES (?, ?, 'member')", cid, me)
	if aff, _ := resJoin.RowsAffected(); aff > 0 {
		var wCh int
		_ = db.QueryRow("SELECT welcome_channel_id FROM communities WHERE id = ?", cid).Scan(&wCh)
		if wCh > 0 {
			u, _ := fetchUserByUsername(me)
			postCommunitySystemMessage(cid, wCh, fmt.Sprintf("👋 %s aramıza katıldı! Topluluğa hoş geldin!", u.DisplayName))
		}
	}
	hub.BroadcastToCommunity(cid, "community_changed", map[string]string{"public_id": pubID})
	detail, _ := fetchCommunityDetail(pubID, me)
	writeJSON(w, http.StatusOK, detail)
}

func handleCommunitiesSubroute(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/communities/"), "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		writeErr(w, http.StatusNotFound, "Topluluk bulunamadı.")
		return
	}
	pubID := strings.ToUpper(strings.TrimSpace(parts[0]))
	me := currentUsername(r)
	comm, err := getCommunityByPublicIDFast(pubID, me)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Topluluk bulunamadı.")
		return
	}
	if _, isBan := getCommunityMemberAndBanStatusCached(comm.ID, me); isBan {
		writeErr(w, http.StatusForbidden, "Bu topluluktan yasaklandınız.")
		return
	}

	action := ""
	if len(parts) > 1 {
		action = parts[1]
	}

	switch action {
	case "":
		if r.Method == http.MethodGet {
			detail, err := fetchCommunityDetail(pubID, me)
			if err != nil {
				writeErr(w, http.StatusForbidden, "Bu topluluk gizlidir.")
				return
			}
			writeJSON(w, http.StatusOK, detail)
			return
		}
		if r.Method == http.MethodDelete {
			if me == "" || comm.OwnerUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu kapatabilir.")
				return
			}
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
			_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id IN (SELECT id FROM community_channels WHERE community_id = ?)", comm.ID)
			_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id IN (SELECT id FROM community_channels WHERE community_id = ?)", comm.ID)
			_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_roles WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_categories WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_messages WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_channels WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_bans WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_emojis WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_stickers WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("UPDATE user_boosts SET community_id = 0, last_moved_at = NULL WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_boosts WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_audit_logs WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_badges WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM community_discover_apps WHERE community_id = ?", comm.ID)
			_, _ = db.Exec("DELETE FROM communities WHERE id = ?", comm.ID)
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}

	case "join":
		if me == "" {
			writeErr(w, http.StatusUnauthorized, "Katılmak için giriş yapmalısınız.")
			return
		}
		if !comm.IsPublic {
			writeErr(w, http.StatusForbidden, "Gizli topluluklara davet koduyla katılabilirsiniz.")
			return
		}
		resJoin, _ := db.Exec("INSERT IGNORE INTO community_members (community_id, username, role) VALUES (?, ?, 'member')", comm.ID, me)
		if aff, _ := resJoin.RowsAffected(); aff > 0 && comm.WelcomeChannelID > 0 {
			u, _ := fetchUserByUsername(me)
			postCommunitySystemMessage(comm.ID, comm.WelcomeChannelID, fmt.Sprintf("👋 %s aramıza katıldı! Topluluğa hoş geldin!", u.DisplayName))
		}
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		if botGW != nil {
			botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_JOIN", map[string]string{"community_id": pubID, "username": me})
		}
		detail, _ := fetchCommunityDetail(pubID, me)
		writeJSON(w, http.StatusOK, detail)
		return

	case "leave":
		if me == "" || comm.OwnerUsername == me {
			writeErr(w, http.StatusBadRequest, "Kurucu topluluktan ayrılamaz; topluluğu silebilirsiniz.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, me)
		_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, me)
		if cID, chID := hub.LeaveVoice(me); chID > 0 {
			hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
		}
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		if botGW != nil {
			botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_LEAVE", map[string]string{"community_id": pubID, "username": me})
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "left"})
		return

	case "invite-rotate":
		if me == "" || comm.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yetkisiz.")
			return
		}
		newCode := generateCode("", 8)
		_, _ = db.Exec("UPDATE communities SET invite_code = ? WHERE id = ?", newCode, comm.ID)
		writeJSON(w, http.StatusOK, map[string]string{"invite_code": newCode})
		return

	case "settings":
		if r.Method != http.MethodPost && r.Method != http.MethodPut {
			writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
			return
		}
		if me == "" || comm.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu ayarları değiştirebilir.")
			return
		}
		var req struct {
			Name             string  `json:"name"`
			Description      string  `json:"description"`
			IconColor        string  `json:"icon_color"`
			IconURL          *string `json:"icon_url"`
			BannerURL        *string `json:"banner_url"`
			IsPublic         *bool   `json:"is_public"`
			ShowBoostBar     *bool   `json:"show_boost_bar"`
			WelcomeChannelID *int    `json:"welcome_channel_id"`
			BoostChannelID   *int    `json:"boost_channel_id"`
			VanityInvite     *string `json:"vanity_invite"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz ayar verisi.")
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" {
			name = comm.Name
		}
		if len([]rune(name)) < 2 || len([]rune(name)) > 80 {
			writeErr(w, http.StatusBadRequest, "Topluluk adı 2-80 karakter arasında olmalıdır.")
			return
		}
		desc := strings.TrimSpace(req.Description)
		if len([]rune(desc)) > 260 {
			desc = string([]rune(desc)[:260])
		}
		color := strings.TrimSpace(req.IconColor)
		if color == "" {
			color = comm.IconColor
		}
		iconURL := comm.IconURL
		if req.IconURL != nil {
			if !isSafeCommImageURL(*req.IconURL) {
				writeErr(w, http.StatusBadRequest, "Geçersiz logo görsel adresi.")
				return
			}
			nextIcon := strings.TrimSpace(*req.IconURL)
			if nextIcon != "" && nextIcon != comm.IconURL && strings.HasSuffix(strings.ToLower(nextIcon), ".gif") && comm.BoostLevel < 2 {
				writeErr(w, http.StatusForbidden, "Hareketli GIF logo için 2. Seviye (14 Takviye) gereklidir.")
				return
			}
			iconURL = nextIcon
		}
		bannerURL := comm.BannerURL
		if req.BannerURL != nil {
			if !isSafeCommImageURL(*req.BannerURL) {
				writeErr(w, http.StatusBadRequest, "Geçersiz banner görsel adresi.")
				return
			}
			nextBanner := strings.TrimSpace(*req.BannerURL)
			if nextBanner != "" && nextBanner != comm.BannerURL && comm.BoostLevel < 1 {
				writeErr(w, http.StatusForbidden, "Sunucu bannerı yüklemek için 1. Seviye (7 Takviye) gereklidir.")
				return
			}
			bannerURL = nextBanner
		}
		isPub := comm.IsPublic
		if req.IsPublic != nil {
			isPub = *req.IsPublic
		}
		showBoostBar := comm.ShowBoostBar
		if req.ShowBoostBar != nil {
			showBoostBar = *req.ShowBoostBar
		}
		welcomeCh := comm.WelcomeChannelID
		if req.WelcomeChannelID != nil {
			welcomeCh = *req.WelcomeChannelID
			if welcomeCh > 0 {
				var okCh int
				if db.QueryRow("SELECT COUNT(*) FROM community_channels WHERE id = ? AND community_id = ? AND kind = 'text'", welcomeCh, comm.ID).Scan(&okCh) != nil || okCh == 0 {
					welcomeCh = 0
				}
			}
		}
		boostCh := comm.BoostChannelID
		if req.BoostChannelID != nil {
			boostCh = *req.BoostChannelID
			if boostCh > 0 {
				var okCh int
				if db.QueryRow("SELECT COUNT(*) FROM community_channels WHERE id = ? AND community_id = ? AND kind = 'text'", boostCh, comm.ID).Scan(&okCh) != nil || okCh == 0 {
					boostCh = 0
				}
			}
		}
		inviteCode := comm.InviteCode
		if req.VanityInvite != nil {
			v := strings.TrimSpace(*req.VanityInvite)
			if v != "" && !strings.EqualFold(v, comm.InviteCode) {
				if comm.BoostLevel < 3 {
					writeErr(w, http.StatusForbidden, "Özel davet kodu belirlemek için 3. Seviye (21 Takviye) gereklidir.")
					return
				}
				if !vanityCodeRe.MatchString(v) {
					writeErr(w, http.StatusBadRequest, "Özel davet kodu 3-20 karakter (harf, rakam, _, -) olmalıdır.")
					return
				}
				var dup int
				if db.QueryRow("SELECT COUNT(*) FROM communities WHERE invite_code = ? AND id != ?", v, comm.ID).Scan(&dup) == nil && dup > 0 {
					writeErr(w, http.StatusConflict, "Bu özel davet kodu başka bir sunucu tarafından kullanılıyor.")
					return
				}
				inviteCode = strings.ToUpper(v)
			}
		}
		if _, err := db.Exec("UPDATE communities SET name=?, description=?, icon_color=?, icon_url=?, banner_url=?, is_public=?, show_boost_bar=?, welcome_channel_id=?, boost_channel_id=?, invite_code=? WHERE id=?",
			name, desc, color, iconURL, bannerURL, isPub, showBoostBar, welcomeCh, boostCh, inviteCode, comm.ID); err != nil {
			writeErr(w, http.StatusInternalServerError, "Topluluk ayarları kaydedilemedi.")
			return
		}
		writeAuditLog(comm.ID, me, "community_update", name, "")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		detail, _ := fetchCommunityDetail(pubID, me)
		writeJSON(w, http.StatusOK, detail)
		return

	case "channels":
		if len(parts) >= 3 && parts[2] != "" {
			chID, _ := strconv.Atoi(parts[2])
			sub := ""
			if len(parts) > 3 {
				sub = parts[3]
			}
			if sub == "messages" {
				if r.Method == http.MethodGet {
					if !memberCanAccessChannel(comm, chID, me, model.PermViewChannels) {
						writeErr(w, http.StatusForbidden, "Bu kanalı görüntüleme yetkiniz yok.")
						return
					}
					beforeID, _ := strconv.Atoi(r.URL.Query().Get("before"))
					limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
					msgs, err := fetchChannelMessagesPage(comm.ID, chID, beforeID, limit)
					if err != nil {
						writeErr(w, http.StatusInternalServerError, err.Error())
						return
					}
					writeJSON(w, http.StatusOK, msgs)
					return
				}
				if r.Method == http.MethodPost {
					if me == "" || !memberCanAccessChannel(comm, chID, me, model.PermViewChannels|model.PermSendMessages) {
						writeErr(w, http.StatusForbidden, "Bu kanala mesaj gönderme yetkiniz yok.")
						return
					}
					if !allowUserRate("cmsg:"+me, 12, 5*time.Second) {
						writeErr(w, http.StatusTooManyRequests, "Çok hızlı mesaj gönderiyorsun. Birkaç saniye bekle.")
						return
					}
					var req struct {
						Content        string          `json:"content"`
						GifURL         string          `json:"gif_url"`
						MediaID        string          `json:"media_id"`
						AttachmentURL  string          `json:"attachment_url"`
						AttachmentName string          `json:"attachment_name"`
						AttachmentSize int64           `json:"attachment_size"`
						AttachmentType string          `json:"attachment_type"`
						ReplyToID      int             `json:"reply_to_id"`
						Embed          json.RawMessage `json:"embed"`
						Embeds         json.RawMessage `json:"embeds"`
					}
					_ = json.NewDecoder(r.Body).Decode(&req)
					content, gifURL, vid := strings.TrimSpace(req.Content), sanitizeGifURL(req.GifURL), strings.TrimSpace(req.MediaID)
					embedsStr := sanitizeEmbedsJSON(req.Embed, req.Embeds)
					attURL, attName, attType, attSize := strings.TrimSpace(req.AttachmentURL), textutil.TruncateRunes(strings.TrimSpace(req.AttachmentName), 180), textutil.TruncateRunes(strings.TrimSpace(req.AttachmentType), 90), req.AttachmentSize
					if attURL != "" && (!strings.HasPrefix(attURL, "/uploads/") || !memberCanAccessChannel(comm, chID, me, model.PermViewChannels|model.PermSendMessages|model.PermAttachFiles)) {
						writeErr(w, http.StatusForbidden, "Bu kanala dosya ekleme yetkiniz yok.")
						return
					}
					if content == "" && gifURL == "" && vid == "" && attURL == "" && embedsStr == "" {
						writeErr(w, http.StatusBadRequest, "Mesaj içeriği, embed veya dosya gerekli.")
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
					var mTitle, mThumb string
					if vid != "" {
						meta := media.ResolveYouTubeMeta(vid)
						mTitle, mThumb = meta.Title, meta.Thumb
					}
					replyID := max(req.ReplyToID, 0)
					res, err := db.Exec(`INSERT INTO community_messages (channel_id, community_id, sender, content, gif_url, media_id, media_title, media_thumb, attachment_url, attachment_name, attachment_size, attachment_type, embeds_json, reply_to_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
						chID, comm.ID, me, content, gifURL, vid, mTitle, mThumb, attURL, attName, attSize, attType, embedsStr, replyID)
					if err != nil {
						writeErr(w, http.StatusInternalServerError, "Mesaj gönderilemedi.")
						return
					}
					id, _ := res.LastInsertId()
					u, _ := getUserCardCached(me)
					dispName := u.DisplayName
					if nick := getMemberNicknameCached(comm.ID, me); nick != "" {
						dispName = nick
					}
					msg := model.CommunityMessage{
						ID: int(id), ChannelID: chID, CommunityID: comm.ID, Sender: me, DisplayName: dispName,
						AvatarURL: u.AvatarURL, AvatarColor: u.AvatarColor, ActiveAvatarDecor: u.ActiveAvatarDecor, NameFont: u.NameFont, NameGradient: u.NameGradient, IsBot: u.IsBot, BotTag: u.BotTag,
						Content: content, GifURL: gifURL, MediaID: vid, MediaTitle: mTitle, MediaThumb: mThumb,
						AttachmentURL: attURL, AttachmentName: attName, AttachmentSize: attSize, AttachmentType: attType,
						EmbedsJSON: embedsStr, ReplyToID: replyID, CreatedAt: time.Now().Format("15:04"), DateKey: time.Now().Format("2006-01-02"),
					}
					if replyID > 0 {
						arr := []model.CommunityMessage{msg}
						enrichCommMessagesReplies(arr)
						msg = arr[0]
					}
					hub.BroadcastToCommunity(comm.ID, "community_message", msg)
					go recordMessageMentions(comm, chID, int(id), me, content)
					if botGW != nil {
						botGW.DispatchCommunityEvent(comm.ID, chID, "MESSAGE_CREATE", msg)
					}
					writeJSON(w, http.StatusOK, msg)
					return
				}
			}
			if r.Method == http.MethodPost && sub == "sync" {
				handleChannelSyncCategory(w, r, comm, chID, me)
				return
			}
			if (r.Method == http.MethodPut || r.Method == http.MethodPatch) && sub == "" {
				handleCommunityChannelUpdate(w, r, comm, chID, me)
				return
			}
			if r.Method == http.MethodDelete && sub == "" {
				if !memberHasPerm(comm, me, model.PermManageChannels) {
					writeErr(w, http.StatusForbidden, "Kanal silmek için 'Kanalları Yönet' yetkisi gerekir.")
					return
				}
				var chName string
				_ = db.QueryRow("SELECT name FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID).Scan(&chName)
				_, evicted := hub.EvictVoiceChannel(chID)
				hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": chID, "participants": []model.VoiceParticipant{}})
				hub.SendToUsers(evicted, "voice_channel_deleted", map[string]any{"community_id": comm.ID, "channel_id": chID})
				_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ?", chID)
				_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ?", chID)
				_, _ = db.Exec("DELETE FROM community_messages WHERE channel_id = ? AND community_id = ?", chID, comm.ID)
				_, _ = db.Exec("DELETE FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID)
				writeAuditLog(comm.ID, me, "channel_delete", chName, "")
				hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
				if botGW != nil {
					botGW.DispatchCommunityEvent(comm.ID, 0, "CHANNEL_DELETE", map[string]any{"community_id": pubID, "channel_id": chID})
				}
				writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
				return
			}
		}
		if r.Method == http.MethodPost {
			if !memberHasPerm(comm, me, model.PermManageChannels) {
				writeErr(w, http.StatusForbidden, "Kanal eklemek için 'Kanalları Yönet' yetkisi gerekir.")
				return
			}
			var req struct {
				Name       string `json:"name"`
				Kind       string `json:"kind"`
				CategoryID int    `json:"category_id"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			name := normalizeChannelName(req.Name)
			kind := strings.TrimSpace(req.Kind)
			if len([]rune(name)) < 2 || (kind != "text" && kind != "voice") {
				writeErr(w, http.StatusBadRequest, "Geçerli kanal adı ve türü girin.")
				return
			}
			catID := req.CategoryID
			if catID != 0 {
				var catOk int
				if db.QueryRow("SELECT COUNT(*) FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID).Scan(&catOk) != nil || catOk == 0 {
					catID = 0
				}
			}
			var maxPos int
			_ = db.QueryRow("SELECT COALESCE(MAX(position), -1) FROM community_channels WHERE community_id = ?", comm.ID).Scan(&maxPos)
			newChID := database.GenerateChannelID(db)
			_, _ = db.Exec("INSERT INTO community_channels (id, community_id, category_id, position, name, kind) VALUES (?, ?, ?, ?, ?, ?)", newChID, comm.ID, catID, maxPos+1, name, kind)
			writeAuditLog(comm.ID, me, "channel_create", name, kind)
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
			if botGW != nil {
				botGW.DispatchCommunityEvent(comm.ID, 0, "CHANNEL_CREATE", map[string]any{"id": int(newChID), "guild_id": pubID, "community_id": pubID, "name": name, "kind": kind})
			}
			detail, _ := fetchCommunityDetail(pubID, me)
			writeJSON(w, http.StatusCreated, detail)
			return
		}

	case "categories":
		handleCommunityCategoriesRoute(w, r, comm, parts, me)
		return

	case "layout":
		handleCommunityLayoutReorder(w, r, comm, me)
		return

	case "roles":
		handleCommunityRolesRoute(w, r, comm, parts, me)
		return

	case "members":
		if len(parts) == 4 && parts[3] == "nickname" {
			handleMemberNickname(w, r, comm, parts[2], me, false)
			return
		}
		handleCommunityMemberRolesRoute(w, r, comm, parts, me)
		return
	case "read":
		handleCommunityRead(w, r, comm, me)
		return
	case "mute":
		handleCommunityMute(w, r, comm, me)
		return
	case "voice-kick":
		handleCommunityVoiceKick(w, r, comm, me)
		return
	case "voice-move":
		handleCommunityVoiceMove(w, r, comm, me)
		return
	case "voice-moderate":
		handleVoiceModerate(w, r, comm, me)
		return
	case "commands":
		handleCommunityCommands(w, r, comm)
		return
	case "guild-tag":
		handleCommunityGuildTag(w, r, comm, me)
		return
	case "card":
		handleCommunityPublicCard(w, r, comm, me)
		return

	case "messages":
		if len(parts) == 4 && parts[3] == "reactions" {
			msgID, _ := strconv.Atoi(parts[2])
			handleCommunityMessageReactions(w, r, comm, msgID, me)
			return
		}
		if (r.Method == http.MethodPatch || r.Method == http.MethodPut) && len(parts) == 3 {
			msgID, _ := strconv.Atoi(parts[2])
			handleCommunityMessageEdit(w, r, comm, msgID, me)
			return
		}
		if r.Method == http.MethodDelete && len(parts) == 3 {
			msgID, _ := strconv.Atoi(parts[2])
			var sender string
			var msgCh int
			if db.QueryRow("SELECT sender, channel_id FROM community_messages WHERE id = ? AND community_id = ?", msgID, comm.ID).Scan(&sender, &msgCh) != nil {
				writeErr(w, http.StatusNotFound, "Mesaj bulunamadı.")
				return
			}
			if me == "" || (sender != me && !memberHasPerm(comm, me, model.PermManageMessages)) {
				writeErr(w, http.StatusForbidden, "Bu mesajı silme yetkiniz yok.")
				return
			}
			_, _ = db.Exec("DELETE FROM community_messages WHERE id = ?", msgID)
			hub.BroadcastToCommunity(comm.ID, "community_msg_deleted", map[string]any{"community_id": comm.ID, "id": msgID})
			if botGW != nil {
				botGW.DispatchCommunityEvent(comm.ID, msgCh, "MESSAGE_DELETE", map[string]any{"community_id": comm.ID, "channel_id": msgCh, "id": msgID})
			}
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}

	case "kick":
		if !memberHasPerm(comm, me, model.PermKickMembers) {
			writeErr(w, http.StatusForbidden, "Üye atmak için 'Kullanıcıyı Sunucudan At' yetkisi gerekir.")
			return
		}
		var req struct {
			Username string `json:"username"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		target := strings.ToLower(strings.TrimSpace(req.Username))
		if target == "" || target == me || target == comm.OwnerUsername {
			writeErr(w, http.StatusBadRequest, "Geçersiz üye.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, target)
		_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, target)
		if cID, chID := hub.LeaveVoice(target); chID > 0 {
			hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
			hub.SendToUsers([]string{target}, "voice_channel_deleted", map[string]any{"community_id": cID, "channel_id": chID})
		}
		writeAuditLog(comm.ID, me, "member_kick", target, "Topluluktan atıldı")
		hub.SendToUsers([]string{target}, "community_removed", map[string]string{"public_id": pubID, "name": comm.Name, "kind": "kick"})
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		if botGW != nil {
			botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_LEAVE", map[string]string{"community_id": pubID, "username": target})
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "kicked"})
		return

	case "ban":
		if !memberHasPerm(comm, me, model.PermBanMembers) {
			writeErr(w, http.StatusForbidden, "Üye yasaklamak için 'Kullanıcı Yasakla' yetkisi gerekir.")
			return
		}
		var req struct {
			Username string `json:"username"`
			Reason   string `json:"reason"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		target := strings.ToLower(strings.TrimSpace(req.Username))
		if target == "" || target == me || target == comm.OwnerUsername {
			writeErr(w, http.StatusBadRequest, "Geçersiz üye.")
			return
		}
		reason := strings.TrimSpace(req.Reason)
		_, _ = db.Exec("INSERT IGNORE INTO community_bans (community_id, username, reason) VALUES (?, ?, ?)", comm.ID, target, reason)
		_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, target)
		_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, target)
		if cID, chID := hub.LeaveVoice(target); chID > 0 {
			hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
			hub.SendToUsers([]string{target}, "voice_channel_deleted", map[string]any{"community_id": cID, "channel_id": chID})
		}
		writeAuditLog(comm.ID, me, "member_ban", target, reason)
		hub.SendToUsers([]string{target}, "community_removed", map[string]string{"public_id": pubID, "name": comm.Name, "kind": "ban"})
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		if botGW != nil {
			botGW.DispatchCommunityEvent(comm.ID, 0, "MEMBER_LEAVE", map[string]string{"community_id": pubID, "username": target})
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "banned"})
		return

	case "unban":
		if !memberHasPerm(comm, me, model.PermBanMembers) {
			writeErr(w, http.StatusForbidden, "Yasak kaldırmak için 'Kullanıcı Yasakla' yetkisi gerekir.")
			return
		}
		var req struct {
			Username string `json:"username"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		target := strings.ToLower(strings.TrimSpace(req.Username))
		_, _ = db.Exec("DELETE FROM community_bans WHERE community_id = ? AND username = ?", comm.ID, target)
		writeAuditLog(comm.ID, me, "member_unban", target, "")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		writeJSON(w, http.StatusOK, map[string]string{"status": "unbanned"})
		return

	case "boost":
		handleCommunityBoost(w, r, comm, me)
		return

	case "emojis":
		handleCommunityEmojis(w, r, comm, parts, me)
		return
	case "stickers":
		handleCommunityStickers(w, r, comm, parts, me)
		return

	case "audit-logs":
		handleCommunityAuditLogs(w, r, comm, me)
		return

	case "upload":
		handleCommunityUpload(w, r, comm, me)
		return

	case "discover-apply":
		handleCommunityDiscoverApply(w, r, comm, me)
		return
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen topluluk uç noktası.")
}

func communityPublicIDByID(commID int) string {
	var pub string
	_ = db.QueryRow("SELECT public_id FROM communities WHERE id = ?", commID).Scan(&pub)
	return pub
}
