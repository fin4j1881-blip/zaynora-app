package server

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
	"wave/internal/textutil"
)

var cmdNameRe = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)

type SlashOptionChoice struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

type SlashOption struct {
	Name        string              `json:"name"`
	Type        string              `json:"type"` // "string"|"number"|"integer"|"boolean"|"user"|"channel"|"role"|"url"|"file"
	Description string              `json:"description"`
	Required    bool                `json:"required"`
	Choices     []SlashOptionChoice `json:"choices,omitempty"`
}

type SlashCommand struct {
	ID            int           `json:"id"`
	BotPublicID   string        `json:"bot_public_id"`
	BotUsername   string        `json:"bot_username"`
	GuildPublicID string        `json:"guild_id,omitempty"`
	BotDisplay    string        `json:"bot_display,omitempty"`
	BotAvatar     string        `json:"bot_avatar,omitempty"`
	BotColor      string        `json:"bot_color,omitempty"`
	BotOnline     bool          `json:"bot_online"`
	Name          string        `json:"name"`
	Description   string        `json:"description"`
	Options       []SlashOption `json:"options"`
}

type pendingInteraction struct {
	ID          string
	BotUsername string
	Username    string
	CommunityID int
	ChannelID   int
	MessageID   int
	CreatedAt   time.Time
}

var (
	interMu sync.Mutex
	inters  = make(map[string]pendingInteraction)
)

func normalizeSlashOptions(raw []SlashOption) []SlashOption {
	validTypes := map[string]string{
		"string": "string", "text": "string", "3": "string", "number": "number", "float": "number", "10": "number",
		"integer": "integer", "int": "integer", "4": "integer", "boolean": "boolean", "bool": "boolean", "5": "boolean",
		"user": "user", "member": "user", "6": "user", "channel": "channel", "7": "channel",
		"role": "role", "8": "role", "url": "url", "file": "file", "attachment": "file", "11": "file",
	}
	clean := make([]SlashOption, 0, len(raw))
	for _, o := range raw {
		on := strings.ToLower(strings.TrimSpace(o.Name))
		ot := validTypes[strings.ToLower(strings.TrimSpace(o.Type))]
		if ot == "" {
			ot = "string"
		}
		if !cmdNameRe.MatchString(on) {
			continue
		}
		var choices []SlashOptionChoice
		for _, ch := range o.Choices {
			cn, cv := textutil.TruncateRunes(strings.TrimSpace(ch.Name), 60), textutil.TruncateRunes(strings.TrimSpace(ch.Value), 80)
			if cn != "" && cv != "" {
				choices = append(choices, SlashOptionChoice{Name: cn, Value: cv})
			}
			if len(choices) >= 25 {
				break
			}
		}
		clean = append(clean, SlashOption{Name: on, Type: ot, Description: textutil.TruncateRunes(strings.TrimSpace(o.Description), 100), Required: o.Required, Choices: choices})
		if len(clean) >= 12 {
			break
		}
	}
	return clean
}

func broadcastCommandsUpdated(botUsername, guildPubID string) {
	if guildPubID != "" {
		if comm, err := getCommunityByPublicIDFast(guildPubID, botUsername); err == nil {
			hub.BroadcastToCommunity(comm.ID, "commands_updated", map[string]string{"public_id": comm.PublicID})
		}
		return
	}
	rows, err := db.Query(`SELECT c.id, c.public_id FROM communities c
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = ?`, botUsername)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var pub string
		if rows.Scan(&cid, &pub) == nil {
			hub.BroadcastToCommunity(cid, "commands_updated", map[string]string{"public_id": pub})
		}
	}
}

func handleBotV1Commands(w http.ResponseWriter, r *http.Request, bot model.BotApp, guildPubID, sub string) {
	scope := strings.ToUpper(strings.TrimSpace(guildPubID))
	if r.Method == http.MethodGet {
		rows, err := db.Query("SELECT id, guild_public_id, name, description, COALESCE(options_json, '[]') FROM bot_slash_commands WHERE bot_public_id = ? AND guild_public_id = ? ORDER BY name ASC", bot.PublicID, scope)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer rows.Close()
		out := []SlashCommand{}
		for rows.Next() {
			var sc SlashCommand
			var optRaw string
			if rows.Scan(&sc.ID, &sc.GuildPublicID, &sc.Name, &sc.Description, &optRaw) == nil {
				sc.BotPublicID = bot.PublicID
				sc.BotUsername = bot.BotUsername
				_ = json.Unmarshal([]byte(optRaw), &sc.Options)
				if sc.Options == nil {
					sc.Options = []SlashOption{}
				}
				out = append(out, sc)
			}
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if r.Method == http.MethodPut {
		// Discord-style atomic bulk sync: accepts `[...]` OR `{"commands": [...]}`
		var rawBody json.RawMessage
		if json.NewDecoder(r.Body).Decode(&rawBody) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz komut listesi.")
			return
		}
		type cmdIn struct {
			Name        string        `json:"name"`
			Description string        `json:"description"`
			Options     []SlashOption `json:"options"`
		}
		var list []cmdIn
		if json.Unmarshal(rawBody, &list) != nil {
			var wrap struct {
				Commands []cmdIn `json:"commands"`
			}
			if json.Unmarshal(rawBody, &wrap) != nil {
				writeErr(w, http.StatusBadRequest, "Komut listesi JSON dizisi ([...]) veya { commands: [...] } olmalıdır.")
				return
			}
			list = wrap.Commands
		}
		if len(list) > 50 {
			list = list[:50]
		}
		_, _ = db.Exec("DELETE FROM bot_slash_commands WHERE bot_public_id = ? AND guild_public_id = ?", bot.PublicID, scope)
		saved := []SlashCommand{}
		seen := map[string]bool{}
		for _, item := range list {
			name := strings.ToLower(strings.TrimSpace(item.Name))
			if !cmdNameRe.MatchString(name) || seen[name] {
				continue
			}
			seen[name] = true
			cleanOpts := normalizeSlashOptions(item.Options)
			optBytes, _ := json.Marshal(cleanOpts)
			desc := textutil.TruncateRunes(strings.TrimSpace(item.Description), 120)
			if desc == "" {
				desc = "Bot komutu"
			}
			res, err := db.Exec(`INSERT INTO bot_slash_commands (bot_public_id, bot_username, guild_public_id, name, description, options_json)
				VALUES (?, ?, ?, ?, ?, ?)`, bot.PublicID, bot.BotUsername, scope, name, desc, string(optBytes))
			if err == nil {
				id, _ := res.LastInsertId()
				saved = append(saved, SlashCommand{ID: int(id), BotPublicID: bot.PublicID, BotUsername: bot.BotUsername, GuildPublicID: scope, Name: name, Description: desc, Options: cleanOpts})
			}
		}
		go broadcastCommandsUpdated(bot.BotUsername, scope)
		writeJSON(w, http.StatusOK, saved)
		return
	}
	if r.Method == http.MethodPost {
		var req struct {
			Name        string        `json:"name"`
			Description string        `json:"description"`
			Options     []SlashOption `json:"options"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz komut verisi.")
			return
		}
		name := strings.ToLower(strings.TrimSpace(req.Name))
		if !cmdNameRe.MatchString(name) {
			writeErr(w, http.StatusBadRequest, "Komut adı 1-32 karakter (a-z, 0-9, -, _) olmalıdır.")
			return
		}
		cleanOpts := normalizeSlashOptions(req.Options)
		optBytes, _ := json.Marshal(cleanOpts)
		desc := textutil.TruncateRunes(strings.TrimSpace(req.Description), 120)
		if desc == "" {
			desc = "Bot komutu"
		}
		_, err := db.Exec(`INSERT INTO bot_slash_commands (bot_public_id, bot_username, guild_public_id, name, description, options_json)
			VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description), options_json = VALUES(options_json)`,
			bot.PublicID, bot.BotUsername, scope, name, desc, string(optBytes))
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Komut kaydedilemedi.")
			return
		}
		go broadcastCommandsUpdated(bot.BotUsername, scope)
		writeJSON(w, http.StatusCreated, SlashCommand{BotPublicID: bot.PublicID, BotUsername: bot.BotUsername, GuildPublicID: scope, Name: name, Description: desc, Options: cleanOpts})
		return
	}
	if r.Method == http.MethodDelete && sub != "" {
		_, _ = db.Exec("DELETE FROM bot_slash_commands WHERE bot_public_id = ? AND guild_public_id = ? AND name = ?", bot.PublicID, scope, strings.ToLower(strings.TrimSpace(sub)))
		go broadcastCommandsUpdated(bot.BotUsername, scope)
		writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleCommunityCommands(w http.ResponseWriter, r *http.Request, comm model.Community) {
	rows, err := db.Query(`SELECT c.id, c.bot_public_id, c.bot_username, c.guild_public_id,
		COALESCE(NULLIF(cm.nickname, ''), u.display_name, c.bot_username),
		COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#7C9BFF'),
		c.name, c.description, COALESCE(c.options_json, '[]')
		FROM bot_slash_commands c
		JOIN community_members cm ON cm.username = c.bot_username AND cm.community_id = ?
		LEFT JOIN users u ON u.username = c.bot_username
		WHERE c.guild_public_id = '' OR c.guild_public_id = ?
		ORDER BY c.guild_public_id DESC, c.name ASC`, comm.ID, comm.PublicID)
	if err != nil {
		writeJSON(w, http.StatusOK, []SlashCommand{})
		return
	}
	defer rows.Close()
	out := []SlashCommand{}
	seen := map[string]bool{}
	for rows.Next() {
		var sc SlashCommand
		var optRaw string
		if rows.Scan(&sc.ID, &sc.BotPublicID, &sc.BotUsername, &sc.GuildPublicID, &sc.BotDisplay, &sc.BotAvatar, &sc.BotColor, &sc.Name, &sc.Description, &optRaw) == nil {
			key := sc.BotPublicID + ":" + sc.Name
			if seen[key] {
				continue
			}
			seen[key] = true
			sc.BotOnline = botGW != nil && botGW.IsOnline(sc.BotUsername)
			_ = json.Unmarshal([]byte(optRaw), &sc.Options)
			if sc.Options == nil {
				sc.Options = []SlashOption{}
			}
			out = append(out, sc)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func handleInteractionInvoke(w http.ResponseWriter, r *http.Request) {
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
		Type        string         `json:"type"` // "SLASH_COMMAND" | "CHAT_INPUT" | "BUTTON" | "SELECT_MENU" | "MODAL_SUBMIT"
		BotUsername string         `json:"bot_username"`
		CommunityID int            `json:"community_id"`
		ChannelID   int            `json:"channel_id"`
		MessageID   int            `json:"message_id"`
		CommandName string         `json:"command_name"`
		CustomID    string         `json:"custom_id"`
		Options     map[string]any `json:"options"`
		Values      any            `json:"values"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.BotUsername == "" {
		writeErr(w, http.StatusBadRequest, "Geçersiz etkileşim isteği.")
		return
	}
	if botGW == nil || !botGW.IsOnline(req.BotUsername) {
		// Return clean non-error JSON so UI doesn't spam intrusive red toast notifications
		writeJSON(w, http.StatusOK, map[string]any{"status": "offline", "ok": false})
		return
	}
	interID := "int_" + generateToken()[:20]
	interMu.Lock()
	inters[interID] = pendingInteraction{
		ID: interID, BotUsername: req.BotUsername, Username: me,
		CommunityID: req.CommunityID, ChannelID: req.ChannelID, MessageID: req.MessageID, CreatedAt: time.Now(),
	}
	for k, v := range inters {
		if time.Since(v.CreatedAt) > 10*time.Minute {
			delete(inters, k)
		}
	}
	interMu.Unlock()

	u, _ := getUserCardCached(me)
	commPub := communityPublicIDByID(req.CommunityID)
	nick := getMemberNicknameCached(req.CommunityID, me)
	effDisp := u.DisplayName
	if nick != "" {
		effDisp = nick
	}
	interData := map[string]any{
		"id":                  interID,
		"interaction_id":      interID,
		"type":                req.Type,
		"guild_id":            commPub,
		"community_id":        req.CommunityID,
		"community_public_id": commPub,
		"channel_id":          req.ChannelID,
		"message_id":          req.MessageID,
		"command":             req.CommandName,
		"command_name":        req.CommandName,
		"custom_id":           req.CustomID,
		"options":             req.Options,
		"values":              req.Values,
		"username":            u.Username,
		"user": map[string]any{
			"username":     u.Username,
			"display_name": effDisp,
			"nickname":     nick,
			"public_id":    u.PublicID,
			"avatar_url":   u.AvatarURL,
		},
		"member": map[string]any{
			"username":     u.Username,
			"nickname":     nick,
			"display_name": effDisp,
		},
	}
	if !botGW.DispatchToBot(req.BotUsername, "INTERACTION_CREATE", interData) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "offline", "ok": false})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"interaction_id": interID, "status": "dispatched", "ok": true})
}

func handleBotV1InteractionRespond(w http.ResponseWriter, r *http.Request, bot model.BotApp, interID string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	interMu.Lock()
	pi, ok := inters[interID]
	interMu.Unlock()
	if !ok || pi.BotUsername != bot.BotUsername {
		writeErr(w, http.StatusNotFound, "Etkileşim bulunamadı veya süresi doldu.")
		return
	}
	var req struct {
		Type       string          `json:"type"` // "MESSAGE" | "UPDATE" | "MODAL" | "DEFER"
		Content    string          `json:"content"`
		Embed      json.RawMessage `json:"embed"`
		Embeds     json.RawMessage `json:"embeds"`
		Components json.RawMessage `json:"components"`
		Modal      json.RawMessage `json:"modal"`
		Ephemeral  bool            `json:"ephemeral"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz yanıt.")
		return
	}
	rType := strings.ToUpper(strings.TrimSpace(req.Type))
	if rType == "DEFER" {
		writeJSON(w, http.StatusOK, map[string]string{"status": "deferred", "interaction_id": interID})
		return
	}
	if rType == "MODAL" && len(req.Modal) > 2 {
		botDisp := bot.DisplayName
		if n := getMemberNicknameCached(pi.CommunityID, bot.BotUsername); n != "" {
			botDisp = n
		}
		hub.SendToUsers([]string{pi.Username}, "bot_modal", map[string]any{
			"interaction_id": interID,
			"bot_username":   bot.BotUsername,
			"bot_display":    botDisp,
			"community_id":   pi.CommunityID,
			"channel_id":     pi.ChannelID,
			"modal":          req.Modal,
		})
		writeJSON(w, http.StatusOK, map[string]string{"status": "modal_sent"})
		return
	}
	compStr := normalizeComponentsJSON(req.Components)
	embedsStr := sanitizeEmbedsJSON(req.Embed, req.Embeds)
	content := textutil.TruncateRunes(strings.TrimSpace(req.Content), 2000)

	if rType == "UPDATE" && pi.MessageID > 0 {
		var sender string
		if db.QueryRow("SELECT sender FROM community_messages WHERE id = ? AND community_id = ?", pi.MessageID, pi.CommunityID).Scan(&sender) == nil && sender == bot.BotUsername {
			_, _ = db.Exec("UPDATE community_messages SET content = ?, embeds_json = ?, components_json = ?, is_edited = 1 WHERE id = ?",
				content, embedsStr, compStr, pi.MessageID)
			payload := map[string]any{
				"community_id": pi.CommunityID, "channel_id": pi.ChannelID, "id": pi.MessageID,
				"content": content, "embeds_json": embedsStr, "components_json": compStr, "is_edited": true,
			}
			hub.BroadcastToCommunity(pi.CommunityID, "community_msg_updated", payload)
			writeJSON(w, http.StatusOK, payload)
			return
		}
	}

	if content == "" && compStr == "" && embedsStr == "" {
		writeErr(w, http.StatusBadRequest, "Mesaj içeriği, embed veya bileşen gerekli.")
		return
	}
	botDisp := bot.DisplayName
	if n := getMemberNicknameCached(pi.CommunityID, bot.BotUsername); n != "" {
		botDisp = n
	}
	if req.Ephemeral {
		epMsg := map[string]any{
			"id": -int(time.Now().UnixMilli() % 100000000), "channel_id": pi.ChannelID, "community_id": pi.CommunityID,
			"sender": bot.BotUsername, "display_name": botDisp, "avatar_url": bot.AvatarURL, "avatar_color": bot.AvatarColor,
			"is_bot": true, "bot_tag": bot.BotTag, "ephemeral": true,
			"content": content, "components_json": compStr, "embeds_json": embedsStr,
			"created_at": time.Now().Format("15:04"), "date_key": time.Now().Format("2006-01-02"),
		}
		hub.SendToUsers([]string{pi.Username}, "bot_ephemeral", epMsg)
		writeJSON(w, http.StatusOK, epMsg)
		return
	}
	res, err := db.Exec("INSERT INTO community_messages (channel_id, community_id, sender, content, components_json, embeds_json) VALUES (?, ?, ?, ?, ?, ?)",
		pi.ChannelID, pi.CommunityID, bot.BotUsername, content, compStr, embedsStr)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Yanıt gönderilemedi.")
		return
	}
	id, _ := res.LastInsertId()
	msg := model.CommunityMessage{
		ID: int(id), ChannelID: pi.ChannelID, CommunityID: pi.CommunityID, Sender: bot.BotUsername,
		DisplayName: botDisp, AvatarURL: bot.AvatarURL, AvatarColor: bot.AvatarColor,
		IsBot: true, BotTag: bot.BotTag, Content: content, ComponentsJSON: compStr, EmbedsJSON: embedsStr,
		CreatedAt: time.Now().Format("15:04"), DateKey: time.Now().Format("2006-01-02"),
	}
	hub.BroadcastToCommunity(pi.CommunityID, "community_message", msg)
	writeJSON(w, http.StatusOK, msg)
}
