package server

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"path/filepath"
	"sort"
	"strings"

	"wave/internal/database"
	"wave/internal/model"
	"wave/internal/textutil"
)

func parseBotTags(raw string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		t := strings.TrimSpace(part)
		if t == "" {
			continue
		}
		if len([]rune(t)) > 24 {
			t = string([]rune(t)[:24])
		}
		low := strings.ToLower(t)
		if seen[low] {
			continue
		}
		seen[low] = true
		out = append(out, t)
		if len(out) >= 5 {
			break
		}
	}
	return out
}

func joinBotTags(tags []string) string {
	out := []string{}
	seen := map[string]bool{}
	for _, raw := range tags {
		t := strings.TrimSpace(strings.ReplaceAll(raw, ",", " "))
		if t == "" {
			continue
		}
		if len([]rune(t)) > 24 {
			t = string([]rune(t)[:24])
		}
		low := strings.ToLower(t)
		if seen[low] {
			continue
		}
		seen[low] = true
		out = append(out, t)
		if len(out) >= 5 {
			break
		}
	}
	return strings.Join(out, ",")
}

func enrichBotUser(u *model.User) {
	if u == nil || !u.IsBot {
		return
	}
	var pubID, owner, slug, disc, shortD, longD, tagsRaw string
	err := db.QueryRow(`SELECT public_id, owner_username, bot_slug, discriminator, short_description, COALESCE(long_description, ''), tags
		FROM bots WHERE bot_username = ?`, u.Username).
		Scan(&pubID, &owner, &slug, &disc, &shortD, &longD, &tagsRaw)
	if err != nil {
		return
	}
	u.BotPublicID = pubID
	u.BotOwnerUsername = owner
	if slug != "" && disc != "" {
		u.BotTag = slug + "#" + disc
	}
	u.ShortDescription = shortD
	u.LongDescription = longD
	u.BotTags = parseBotTags(tagsRaw)
	var gc int
	if db.QueryRow("SELECT COUNT(*) FROM community_members WHERE username = ?", u.Username).Scan(&gc) == nil {
		u.BotGuildsCount = gc
	}
	if botGW != nil && botGW.IsOnline(u.Username) {
		u.Status = "online"
	}
}

func serveDeveloperPortal(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	absPublic, _ := filepath.Abs(webRootDir)
	http.ServeFile(w, r, filepath.Join(absPublic, "developer.html"))
}

func generateBotToken(pubID string) (raw string, hash string, prefix string) {
	buf := make([]byte, 24)
	_, _ = rand.Read(buf)
	secret := base64.RawURLEncoding.EncodeToString(buf)
	raw = "SNR." + pubID + "." + secret
	hash = hashBotToken(raw)
	prefix = "SNR." + pubID + ".••••" + secret[len(secret)-4:]
	return raw, hash, prefix
}

func isHumanSessionUser(r *http.Request) (string, bool) {
	me := currentUsername(r)
	if me == "" {
		return "", false
	}
	var isBot bool
	if db.QueryRow("SELECT COALESCE(is_bot, 0) FROM users WHERE username = ?", me).Scan(&isBot) != nil || isBot {
		return "", false
	}
	return me, true
}

func fetchBotByPublicID(pubID string) (model.BotApp, error) {
	var b model.BotApp
	var tagsStr, redirStr string
	err := db.QueryRow(`SELECT b.id, b.public_id, b.bot_username, b.owner_username, b.token_prefix, b.is_public, COALESCE(b.is_verified, 0), b.default_permissions,
		b.bot_slug, b.discriminator, b.short_description, COALESCE(b.long_description, ''), b.tags, COALESCE(b.redirect_uris, ''),
		COALESCE(u.display_name, b.bot_username), COALESCE(u.bio, ''), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.banner_url, ''), COALESCE(u.status, 'offline')
		FROM bots b JOIN users u ON u.username = b.bot_username WHERE b.public_id = ?`, pubID).
		Scan(&b.ID, &b.PublicID, &b.BotUsername, &b.OwnerUsername, &b.TokenPrefix, &b.IsPublic, &b.IsVerified, &b.DefaultPerms,
			&b.BotSlug, &b.Discriminator, &b.ShortDescription, &b.LongDescription, &tagsStr, &redirStr,
			&b.DisplayName, &b.Bio, &b.AvatarURL, &b.AvatarColor, &b.BannerURL, &b.Status)
	if err == nil {
		b.Tags = parseBotTags(tagsStr)
		b.RedirectURIs = parseRedirectURIs(redirStr)
		if b.BotSlug != "" && b.Discriminator != "" {
			b.BotTag = b.BotSlug + "#" + b.Discriminator
		}
		b.IsOnlineWS = botGW != nil && botGW.IsOnline(b.BotUsername)
		if b.IsOnlineWS {
			b.Status = "online"
		}
		b.Guilds = botGW.fetchBotGuilds(b.BotUsername)
		b.GuildsCount = len(b.Guilds)
		b.Badges = fetchUserBadges(b.BotUsername)
	}
	return b, err
}

func fetchOwnedBots(owner string) []model.BotApp {
	list := []model.BotApp{}
	rows, err := db.Query(`SELECT b.id, b.public_id, b.bot_username, b.owner_username, b.token_prefix, b.is_public, COALESCE(b.is_verified, 0), b.default_permissions,
		b.bot_slug, b.discriminator, b.short_description, COALESCE(b.long_description, ''), b.tags, COALESCE(b.redirect_uris, ''),
		COALESCE(u.display_name, b.bot_username), COALESCE(u.bio, ''), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.banner_url, ''), COALESCE(u.status, 'offline')
		FROM bots b JOIN users u ON u.username = b.bot_username WHERE b.owner_username = ? ORDER BY b.id DESC`, owner)
	if err != nil {
		return list
	}
	defer rows.Close()
	for rows.Next() {
		var b model.BotApp
		var tagsStr, redirStr string
		if rows.Scan(&b.ID, &b.PublicID, &b.BotUsername, &b.OwnerUsername, &b.TokenPrefix, &b.IsPublic, &b.IsVerified, &b.DefaultPerms,
			&b.BotSlug, &b.Discriminator, &b.ShortDescription, &b.LongDescription, &tagsStr, &redirStr,
			&b.DisplayName, &b.Bio, &b.AvatarURL, &b.AvatarColor, &b.BannerURL, &b.Status) == nil {
			b.Tags = parseBotTags(tagsStr)
			b.RedirectURIs = parseRedirectURIs(redirStr)
			if b.BotSlug != "" && b.Discriminator != "" {
				b.BotTag = b.BotSlug + "#" + b.Discriminator
			}
			b.IsOnlineWS = botGW != nil && botGW.IsOnline(b.BotUsername)
			if b.IsOnlineWS {
				b.Status = "online"
			}
			b.Guilds = botGW.fetchBotGuilds(b.BotUsername)
			b.GuildsCount = len(b.Guilds)
			b.Badges = fetchUserBadges(b.BotUsername)
			list = append(list, b)
		}
	}
	return list
}

func handlePublicBotsDiscover(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	qFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	tagFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("tag")))
	rows, err := db.Query(`SELECT b.id, b.public_id, b.bot_username, b.owner_username, b.is_public, COALESCE(b.is_verified, 0), b.default_permissions,
		b.bot_slug, b.discriminator, b.short_description, COALESCE(b.long_description, ''), b.tags,
		COALESCE(u.display_name, b.bot_username), COALESCE(u.bio, ''), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.banner_url, ''), COALESCE(u.status, 'offline'),
		(SELECT COUNT(*) FROM community_members cm WHERE cm.username = b.bot_username) AS guilds_cnt
		FROM bots b JOIN users u ON u.username = b.bot_username
		WHERE COALESCE(u.is_bot, 0) = 1
		  AND (
			COALESCE(b.is_verified, 0) = 1
			OR EXISTS(SELECT 1 FROM user_badges ub JOIN badges bg ON bg.id = ub.badge_id WHERE ub.username = b.bot_username AND bg.slug = 'verified_bot')
		  )
		ORDER BY guilds_cnt DESC, b.id DESC`)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Botlar yüklenemedi.")
		return
	}
	defer rows.Close()
	list := []model.BotApp{}
	for rows.Next() {
		var b model.BotApp
		var tagsStr string
		if rows.Scan(&b.ID, &b.PublicID, &b.BotUsername, &b.OwnerUsername, &b.IsPublic, &b.IsVerified, &b.DefaultPerms,
			&b.BotSlug, &b.Discriminator, &b.ShortDescription, &b.LongDescription, &tagsStr,
			&b.DisplayName, &b.Bio, &b.AvatarURL, &b.AvatarColor, &b.BannerURL, &b.Status, &b.GuildsCount) == nil {
			b.Tags = parseBotTags(tagsStr)
			if b.BotSlug != "" && b.Discriminator != "" {
				b.BotTag = b.BotSlug + "#" + b.Discriminator
			}
			b.IsOnlineWS = botGW != nil && botGW.IsOnline(b.BotUsername)
			if b.IsOnlineWS {
				b.Status = "online"
			}
			b.Guilds = []model.BotGuildRef{}
			if tagFilter != "" && tagFilter != "all" {
				matched := false
				for _, t := range b.Tags {
					if strings.EqualFold(t, tagFilter) {
						matched = true
						break
					}
				}
				if !matched {
					continue
				}
			}
			if qFilter != "" {
				hay := strings.ToLower(b.DisplayName + " " + b.BotTag + " " + b.ShortDescription + " " + b.LongDescription + " " + tagsStr + " " + b.OwnerUsername)
				if !strings.Contains(hay, qFilter) {
					continue
				}
			}
			b.Badges = fetchUserBadges(b.BotUsername)
			list = append(list, b)
		}
	}
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].IsOnlineWS != list[j].IsOnlineWS {
			return list[i].IsOnlineWS
		}
		return list[i].GuildsCount > list[j].GuildsCount
	})
	writeJSON(w, http.StatusOK, list)
}

func handleDevBotsRoot(w http.ResponseWriter, r *http.Request) {
	me, ok := isHumanSessionUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Bot yönetimi için kullanıcı girişi gereklidir.")
		return
	}
	if r.Method == http.MethodGet {
		ownedComms := []model.Community{}
		if rows, err := db.Query(`SELECT id, public_id, invite_code, name, description, icon_color, icon_url, banner_url, owner_username, is_public,
			(SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = communities.id), 1
			FROM communities WHERE owner_username = ? ORDER BY id DESC`, me); err == nil {
			for rows.Next() {
				var c model.Community
				if rows.Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL, &c.OwnerUsername, &c.IsPublic, &c.MembersCount, &c.IsMember) == nil {
					ownedComms = append(ownedComms, c)
				}
			}
			rows.Close()
		}
		writeJSON(w, http.StatusOK, map[string]any{"bots": fetchOwnedBots(me), "owned_communities": ownedComms})
		return
	}
	if r.Method == http.MethodPost {
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM bots WHERE owner_username = ?", me).Scan(&cnt) == nil && cnt >= 10 {
			writeErr(w, http.StatusConflict, "En fazla 10 bot oluşturabilirsiniz.")
			return
		}
		var req struct {
			DisplayName      string   `json:"display_name"`
			BotSlug          string   `json:"bot_slug"`
			Bio              string   `json:"bio"`
			ShortDescription string   `json:"short_description"`
			LongDescription  string   `json:"long_description"`
			Tags             []string `json:"tags"`
			IsPublic         *bool    `json:"is_public"`
			DefaultPerms     *int64   `json:"default_permissions"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz bot verisi.")
			return
		}
		disp := sanitizeTextInput(strings.ReplaceAll(req.DisplayName, "\n", " "), 0)
		if len([]rune(disp)) < 2 || len([]rune(disp)) > 28 {
			writeErr(w, http.StatusBadRequest, "Bot adı 2-28 karakter olmalıdır.")
			return
		}
		slugSrc := strings.TrimSpace(req.BotSlug)
		if slugSrc == "" {
			slugSrc = disp
		}
		botSlug := model.SlugifyBotName(slugSrc)
		disc := database.GenerateBotDiscriminator(db, botSlug)
		shortD := textutil.TruncateRunes(strings.TrimSpace(req.ShortDescription), 160)
		if shortD == "" {
			shortD = textutil.TruncateRunes(strings.TrimSpace(req.Bio), 160)
		}
		if shortD == "" {
			shortD = "ZAYNORA Topluluk Botu"
		}
		longD := textutil.TruncateRunes(strings.TrimSpace(req.LongDescription), 2500)
		if longD == "" {
			longD = strings.TrimSpace(req.Bio)
		}
		if longD == "" {
			longD = shortD
		}
		tagsStr := joinBotTags(req.Tags)
		bio := shortD
		isPub := true
		if req.IsPublic != nil {
			isPub = *req.IsPublic
		}
		defPerms := model.PermViewChannels | model.PermSendMessages
		if req.DefaultPerms != nil {
			defPerms = (*req.DefaultPerms) & model.PermAll
		}
		pubID := generateCode("BOT-", 6)
		botUname := "bot_" + strings.ToLower(generateToken()[:8])
		userPubID := database.GenerateUserPublicID(db)
		rawTok, tokHash, tokPrefix := generateBotToken(pubID)

		tx, err := db.Begin()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Bot oluşturulamadı.")
			return
		}
		_, err1 := tx.Exec(`INSERT INTO users (username, public_id, display_name, password_hash, bio, avatar_color, accent_color, status, preferred_status, dm_privacy, share_activity, auto_open_video, credits, active_effect, active_avatar_decor, owned_effects, is_bot)
			VALUES (?, ?, ?, 'BOT_NO_LOGIN', ?, '#5865F2', '#5865F2', 'offline', 'online', 'nobody', 1, 0, 0, 'none', 'none', 'none', 1)`,
			botUname, userPubID, disp, bio)
		_, err2 := tx.Exec(`INSERT INTO bots (public_id, bot_username, owner_username, token_hash, token_prefix, is_public, default_permissions, bot_slug, discriminator, short_description, long_description, tags)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, pubID, botUname, me, tokHash, tokPrefix, isPub, defPerms, botSlug, disc, shortD, longD, tagsStr)
		if err1 != nil || err2 != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Bot veritabanına kaydedilemedi.")
			return
		}
		_ = tx.Commit()
		b, _ := fetchBotByPublicID(pubID)
		writeJSON(w, http.StatusCreated, map[string]any{"bot": b, "token": rawTok})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleDevBotsSubroute(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/dev/bots/"), "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		writeErr(w, http.StatusNotFound, "Bot bulunamadı.")
		return
	}
	pubID := strings.ToUpper(strings.TrimSpace(parts[0]))
	bot, err := fetchBotByPublicID(pubID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Bot bulunamadı.")
		return
	}
	action := ""
	if len(parts) > 1 {
		action = parts[1]
	}

	if action == "public" && r.Method == http.MethodGet {
		me := currentUsername(r)
		if !bot.IsPublic && bot.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Bu bot yalnızca geliştiricisi tarafından eklenebilir.")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"public_id":           bot.PublicID,
			"bot_username":        bot.BotUsername,
			"bot_slug":            bot.BotSlug,
			"discriminator":       bot.Discriminator,
			"bot_tag":             bot.BotTag,
			"display_name":        bot.DisplayName,
			"bio":                 bot.Bio,
			"short_description":   bot.ShortDescription,
			"long_description":    bot.LongDescription,
			"tags":                bot.Tags,
			"avatar_url":          bot.AvatarURL,
			"banner_url":          bot.BannerURL,
			"avatar_color":        bot.AvatarColor,
			"is_public":           bot.IsPublic,
			"is_online_ws":        bot.IsOnlineWS,
			"status":              bot.Status,
			"default_permissions": bot.DefaultPerms,
			"owner_username":      bot.OwnerUsername,
			"guilds_count":        bot.GuildsCount,
			"badges":              bot.Badges,
		})
		return
	}

	me, ok := isHumanSessionUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Kullanıcı girişi gereklidir.")
		return
	}

	switch action {
	case "":
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			if bot.OwnerUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca bot sahibi düzenleyebilir.")
				return
			}
			var req struct {
				DisplayName      string    `json:"display_name"`
				BotSlug          *string   `json:"bot_slug"`
				Bio              *string   `json:"bio"`
				ShortDescription *string   `json:"short_description"`
				LongDescription  *string   `json:"long_description"`
				Tags             *[]string `json:"tags"`
				AvatarURL        *string   `json:"avatar_url"`
				BannerURL        *string   `json:"banner_url"`
				AvatarColor      string    `json:"avatar_color"`
				IsPublic         *bool     `json:"is_public"`
				DefaultPerms     *int64    `json:"default_permissions"`
				RedirectURIs     *[]string `json:"redirect_uris"`
			}
			if json.NewDecoder(r.Body).Decode(&req) != nil {
				writeErr(w, http.StatusBadRequest, "Geçersiz güncelleme verisi.")
				return
			}
			disp := sanitizeTextInput(strings.ReplaceAll(req.DisplayName, "\n", " "), 0)
			if disp == "" {
				disp = bot.DisplayName
			}
			if len([]rune(disp)) < 2 || len([]rune(disp)) > 28 {
				writeErr(w, http.StatusBadRequest, "Bot adı 2-28 karakter olmalıdır.")
				return
			}
			botSlug := bot.BotSlug
			disc := bot.Discriminator
			if req.BotSlug != nil && strings.TrimSpace(*req.BotSlug) != "" {
				botSlug = model.SlugifyBotName(*req.BotSlug)
			} else if botSlug == "" {
				botSlug = model.SlugifyBotName(disp)
			}
			var clash int
			if disc == "" || (db.QueryRow("SELECT COUNT(*) FROM bots WHERE bot_slug = ? AND discriminator = ? AND id != ?", botSlug, disc, bot.ID).Scan(&clash) == nil && clash > 0) {
				disc = database.GenerateBotDiscriminator(db, botSlug)
			}
			shortD := bot.ShortDescription
			if req.ShortDescription != nil {
				shortD = textutil.TruncateRunes(strings.TrimSpace(*req.ShortDescription), 160)
			} else if req.Bio != nil {
				shortD = textutil.TruncateRunes(strings.TrimSpace(*req.Bio), 160)
			}
			longD := bot.LongDescription
			if req.LongDescription != nil {
				longD = textutil.TruncateRunes(strings.TrimSpace(*req.LongDescription), 2500)
			} else if req.Bio != nil && longD == "" {
				longD = textutil.TruncateRunes(strings.TrimSpace(*req.Bio), 2500)
			}
			tagsStr := joinBotTags(bot.Tags)
			if req.Tags != nil {
				tagsStr = joinBotTags(*req.Tags)
			}
			bio := shortD
			if bio == "" {
				bio = textutil.TruncateRunes(longD, 160)
			}
			avURL := bot.AvatarURL
			if req.AvatarURL != nil && isSafeCommImageURL(*req.AvatarURL) {
				avURL = strings.TrimSpace(*req.AvatarURL)
			}
			bnURL := bot.BannerURL
			if req.BannerURL != nil && isSafeCommImageURL(*req.BannerURL) {
				bnURL = strings.TrimSpace(*req.BannerURL)
			}
			col := strings.TrimSpace(req.AvatarColor)
			if col == "" {
				col = bot.AvatarColor
			}
			isPub := bot.IsPublic
			if req.IsPublic != nil {
				isPub = *req.IsPublic
			}
			defPerms := bot.DefaultPerms
			if req.DefaultPerms != nil {
				defPerms = (*req.DefaultPerms) & model.PermAll
			}
			redirStr := joinRedirectURIs(bot.RedirectURIs)
			if req.RedirectURIs != nil {
				redirStr = joinRedirectURIs(*req.RedirectURIs)
			}
			_, _ = db.Exec("UPDATE users SET display_name=?, bio=?, avatar_url=?, banner_url=?, avatar_color=?, accent_color=? WHERE username=?",
				disp, bio, avURL, bnURL, col, col, bot.BotUsername)
			_, _ = db.Exec("UPDATE bots SET is_public=?, default_permissions=?, bot_slug=?, discriminator=?, short_description=?, long_description=?, tags=?, redirect_uris=? WHERE id=?",
				isPub, defPerms, botSlug, disc, shortD, longD, tagsStr, redirStr, bot.ID)
			hub.Broadcast("users_changed", map[string]string{"username": bot.BotUsername})
			updated, _ := fetchBotByPublicID(pubID)
			writeJSON(w, http.StatusOK, map[string]any{"bot": updated})
			return
		}
		if r.Method == http.MethodDelete {
			if bot.OwnerUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca bot sahibi silebilir.")
				return
			}
			botGW.KickBot(bot.BotUsername)
			_, _ = db.Exec("DELETE FROM user_badges WHERE username = ?", bot.BotUsername)
			_, _ = db.Exec("DELETE FROM community_member_roles WHERE username = ?", bot.BotUsername)
			_, _ = db.Exec("DELETE FROM community_members WHERE username = ?", bot.BotUsername)
			_, _ = db.Exec("DELETE FROM community_messages WHERE sender = ?", bot.BotUsername)
			_, _ = db.Exec("DELETE FROM bots WHERE id = ?", bot.ID)
			_, _ = db.Exec("DELETE FROM users WHERE username = ?", bot.BotUsername)
			hub.Broadcast("users_changed", map[string]string{"username": bot.BotUsername})
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}

	case "verify-request":
		handleBotVerifyRequest(w, r, bot, me)
		return

	case "reset-token":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
			return
		}
		if bot.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca bot sahibi tokeni sıfırlayabilir.")
			return
		}
		rawTok, tokHash, tokPrefix := generateBotToken(pubID)
		_, _ = db.Exec("UPDATE bots SET token_hash = ?, token_prefix = ? WHERE id = ?", tokHash, tokPrefix, bot.ID)
		botGW.KickBot(bot.BotUsername)
		updated, _ := fetchBotByPublicID(pubID)
		writeJSON(w, http.StatusOK, map[string]any{"bot": updated, "token": rawTok})
		return

	case "install":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
			return
		}
		if !bot.IsPublic && bot.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Özel bot yalnızca sahibi tarafından sunuculara eklenebilir.")
			return
		}
		var req struct {
			CommunityPublicID string `json:"community_public_id"`
			Permissions       *int64 `json:"permissions"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		commPubID := strings.ToUpper(strings.TrimSpace(req.CommunityPublicID))
		comm, err := fetchCommunityByPublicID(commPubID, me)
		if err != nil || comm.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca kendi kurucusu olduğunuz sunuculara bot ekleyebilirsiniz.")
			return
		}
		perms := bot.DefaultPerms
		if req.Permissions != nil {
			perms = (*req.Permissions) & model.PermAll
		}
		_, _ = db.Exec("DELETE FROM community_bans WHERE community_id = ? AND username = ?", comm.ID, bot.BotUsername)
		_, _ = db.Exec("INSERT IGNORE INTO community_members (community_id, username, role) VALUES (?, ?, 'member')", comm.ID, bot.BotUsername)
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), 0) FROM community_roles WHERE community_id = ?", comm.ID).Scan(&maxPos)
		var roleID int
		if db.QueryRow(`SELECT r.id FROM community_roles r JOIN community_member_roles cmr ON cmr.role_id = r.id
			WHERE r.community_id = ? AND cmr.username = ? AND r.name = ? LIMIT 1`, comm.ID, bot.BotUsername, bot.DisplayName).Scan(&roleID) == nil && roleID > 0 {
			_, _ = db.Exec("UPDATE community_roles SET permissions = ? WHERE id = ?", perms, roleID)
		} else {
			res, errR := db.Exec("INSERT INTO community_roles (community_id, name, color, hoist, position, permissions, is_everyone) VALUES (?, ?, '#8B9CFF', 0, ?, ?, 0)",
				comm.ID, bot.DisplayName, maxPos+1, perms)
			if errR == nil {
				lid, _ := res.LastInsertId()
				_, _ = db.Exec("INSERT IGNORE INTO community_member_roles (community_id, username, role_id) VALUES (?, ?, ?)", comm.ID, bot.BotUsername, lid)
			}
		}
		botGW.InvalidateBotCaches(bot.BotUsername, comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": commPubID})
		updated, _ := fetchBotByPublicID(pubID)
		writeJSON(w, http.StatusOK, map[string]any{"bot": updated, "community_public_id": commPubID})
		return

	case "uninstall":
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
			return
		}
		var req struct {
			CommunityPublicID string `json:"community_public_id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		commPubID := strings.ToUpper(strings.TrimSpace(req.CommunityPublicID))
		comm, err := fetchCommunityByPublicID(commPubID, me)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Sunucu bulunamadı.")
			return
		}
		if comm.OwnerUsername != me && bot.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Botu çıkarmak için sunucu veya bot sahibi olmalısınız.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, bot.BotUsername)
		_, _ = db.Exec("DELETE FROM community_members WHERE community_id = ? AND username = ?", comm.ID, bot.BotUsername)
		if _, ch := hub.LeaveVoiceInCommunity(bot.BotUsername, comm.ID); ch > 0 {
			botAudioRelay.StopForBot(ch, bot.BotUsername)
			hub.BroadcastToCommunity(comm.ID, "voice_bot_stop", map[string]any{"community_id": comm.ID, "channel_id": ch, "bot_username": bot.BotUsername})
			hub.BroadcastToCommunity(comm.ID, "voice_roster", map[string]any{"community_id": comm.ID, "channel_id": ch, "participants": hub.GetChannelVoice(ch)})
		}
		botGW.InvalidateBotCaches(bot.BotUsername, comm.ID)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": commPubID})
		updated, _ := fetchBotByPublicID(pubID)
		writeJSON(w, http.StatusOK, map[string]any{"bot": updated})
		return
	}
	writeErr(w, http.StatusNotFound, "Bilinmeyen geliştirici uç noktası.")
}
