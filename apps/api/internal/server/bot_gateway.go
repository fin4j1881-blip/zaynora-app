package server

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"

	"wave/internal/model"
)

const (
	GWOpDispatch       = 0
	GWOpHeartbeat      = 1
	GWOpIdentify       = 2
	GWOpPresenceUpdate = 3
	GWOpRequestGuilds  = 8
	GWOpHello          = 10
	GWOpHeartbeatAck   = 11
)

type BotSession struct {
	sessionID   string
	botUsername string
	botPublicID string
	conn        *websocket.Conn
	sendCh      chan []byte
	seq         atomic.Int64
	closeOnce   sync.Once
	closed      bool
	mu          sync.RWMutex
}

func newBotSession(botUsername, botPublicID string, conn *websocket.Conn) *BotSession {
	s := &BotSession{
		sessionID:   "ses_" + generateToken()[:16],
		botUsername: botUsername,
		botPublicID: botPublicID,
		conn:        conn,
		sendCh:      make(chan []byte, 512),
	}
	go s.writePump()
	return s
}

func (s *BotSession) writePump() {
	for raw := range s.sendCh {
		_ = s.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if err := s.conn.WriteMessage(websocket.TextMessage, raw); err != nil {
			s.close()
			return
		}
	}
}

func (s *BotSession) enqueueRaw(raw []byte) error {
	s.mu.RLock()
	if s.closed {
		s.mu.RUnlock()
		return http.ErrAbortHandler
	}
	select {
	case s.sendCh <- raw:
		s.mu.RUnlock()
		return nil
	default:
		// Slow bot consumer: drop frame rather than blocking platform goroutines.
		s.mu.RUnlock()
		return nil
	}
}

func (s *BotSession) writeJSON(payload any) error {
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return s.enqueueRaw(raw)
}

func (s *BotSession) sendDispatch(eventName string, data any) error {
	seq := s.seq.Add(1)
	return s.writeJSON(map[string]any{
		"op":    GWOpDispatch,
		"s":     seq,
		"t":     eventName,
		"d":     data,
		"event": eventName,
		"data":  data,
	})
}

func (s *BotSession) close() {
	s.closeOnce.Do(func() {
		s.mu.Lock()
		s.closed = true
		close(s.sendCh)
		s.mu.Unlock()
		_ = s.conn.Close()
	})
}

type tokenCacheItem struct {
	bot     model.BotApp
	expires time.Time
}

type commBotsCacheItem struct {
	bots    []string
	expires time.Time
}

type permCacheItem struct {
	allowed bool
	expires time.Time
}

type BotGateway struct {
	mu            sync.RWMutex
	db            *sql.DB
	hub           *Hub
	sessions      map[string]*BotSession
	rateMu        sync.Mutex
	rates         map[string][]time.Time
	cacheMu       sync.RWMutex
	tokenCache    map[string]tokenCacheItem
	commBotsCache map[int]commBotsCacheItem
	permCache     map[string]permCacheItem
}

var botWSUpgrader = websocket.Upgrader{
	ReadBufferSize:  8192,
	WriteBufferSize: 8192,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

func NewBotGateway(database *sql.DB, h *Hub) *BotGateway {
	return &BotGateway{
		db:            database,
		hub:           h,
		sessions:      make(map[string]*BotSession),
		rates:         make(map[string][]time.Time),
		tokenCache:    make(map[string]tokenCacheItem),
		commBotsCache: make(map[int]commBotsCacheItem),
		permCache:     make(map[string]permCacheItem),
	}
}

func hashBotToken(raw string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(raw)))
	return hex.EncodeToString(sum[:])
}

func (g *BotGateway) AllowRate(key string, limit int, window time.Duration) bool {
	g.rateMu.Lock()
	defer g.rateMu.Unlock()
	now := time.Now()
	list := g.rates[key]
	kept := list[:0]
	for _, ts := range list {
		if now.Sub(ts) < window {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= limit {
		g.rates[key] = kept
		return false
	}
	kept = append(kept, now)
	g.rates[key] = kept
	if len(g.rates) > 4000 {
		for k, arr := range g.rates {
			if len(arr) == 0 || now.Sub(arr[len(arr)-1]) > time.Minute {
				delete(g.rates, k)
			}
		}
	}
	return true
}

func (g *BotGateway) InvalidateBotCaches(botUsername string, commID int) {
	g.cacheMu.Lock()
	if botUsername != "" {
		for th, item := range g.tokenCache {
			if item.bot.BotUsername == botUsername {
				delete(g.tokenCache, th)
			}
		}
	}
	if commID > 0 {
		delete(g.commBotsCache, commID)
		prefix := strconv.Itoa(commID) + ":"
		for k := range g.permCache {
			if strings.HasPrefix(k, prefix) {
				delete(g.permCache, k)
			}
		}
	}
	g.cacheMu.Unlock()
}

func (g *BotGateway) leaveAllBotVoiceAndBroadcast(botUsername string) {
	if g.hub == nil || botUsername == "" {
		return
	}
	for _, pair := range g.hub.LeaveAllVoice(botUsername) {
		cID, chID := pair[0], pair[1]
		if chID > 0 {
			botAudioRelay.StopForBot(chID, botUsername)
			g.hub.BroadcastToCommunity(cID, "voice_bot_stop", map[string]any{"community_id": cID, "channel_id": chID, "bot_username": botUsername})
			g.hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": g.hub.GetChannelVoice(chID)})
		}
	}
}

func (g *BotGateway) KickBot(botUsername string) {
	if botUsername == "" {
		return
	}
	g.InvalidateBotCaches(botUsername, 0)
	g.mu.Lock()
	sess, ok := g.sessions[botUsername]
	if ok {
		delete(g.sessions, botUsername)
	}
	g.mu.Unlock()
	if ok && sess != nil {
		_ = sess.writeJSON(map[string]any{"op": "ERROR", "code": 4004, "message": "Token sıfırlandı veya bot kaldırıldı"})
		time.AfterFunc(80*time.Millisecond, sess.close)
	}
	if g.db != nil {
		g.leaveAllBotVoiceAndBroadcast(botUsername)
		_, _ = db.Exec("UPDATE users SET status = 'offline', media_title = '' WHERE username = ?", botUsername)
		g.hub.Broadcast("bot_presence", map[string]string{"username": botUsername, "status": "offline"})
	}
}

func (g *BotGateway) IsOnline(botUsername string) bool {
	g.mu.RLock()
	defer g.mu.RUnlock()
	_, ok := g.sessions[botUsername]
	return ok
}

func (g *BotGateway) DispatchToBot(botUsername, eventName string, data any) bool {
	g.mu.RLock()
	sess := g.sessions[botUsername]
	g.mu.RUnlock()
	if sess == nil {
		return false
	}
	return sess.sendDispatch(eventName, data) == nil
}

func (g *BotGateway) lookupBotByToken(rawToken string) (model.BotApp, error) {
	tok := strings.TrimSpace(rawToken)
	if tok == "" {
		return model.BotApp{}, sql.ErrNoRows
	}
	th := hashBotToken(tok)
	now := time.Now()
	g.cacheMu.RLock()
	if cached, ok := g.tokenCache[th]; ok && now.Before(cached.expires) {
		g.cacheMu.RUnlock()
		return cached.bot, nil
	}
	g.cacheMu.RUnlock()

	var b model.BotApp
	err := g.db.QueryRow(`SELECT b.id, b.public_id, b.bot_username, b.owner_username, b.token_prefix, b.is_public, b.default_permissions,
		b.bot_slug, b.discriminator,
		COALESCE(u.display_name, b.bot_username), COALESCE(u.bio, ''), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.banner_url, ''), COALESCE(u.status, 'offline')
		FROM bots b JOIN users u ON u.username = b.bot_username
		WHERE b.token_hash = ? AND COALESCE(u.is_bot, 0) = 1`, th).
		Scan(&b.ID, &b.PublicID, &b.BotUsername, &b.OwnerUsername, &b.TokenPrefix, &b.IsPublic, &b.DefaultPerms,
			&b.BotSlug, &b.Discriminator,
			&b.DisplayName, &b.Bio, &b.AvatarURL, &b.AvatarColor, &b.BannerURL, &b.Status)
	if err == nil {
		if b.BotSlug != "" && b.Discriminator != "" {
			b.BotTag = b.BotSlug + "#" + b.Discriminator
		}
		g.cacheMu.Lock()
		g.tokenCache[th] = tokenCacheItem{bot: b, expires: now.Add(15 * time.Second)}
		g.cacheMu.Unlock()
	}
	return b, err
}

func (g *BotGateway) fetchBotGuilds(botUsername string) []model.BotGuildRef {
	guilds := []model.BotGuildRef{}
	rows, err := g.db.Query(`SELECT c.public_id, c.name, c.members_cnt FROM (
		SELECT c.id, c.public_id, c.name, (SELECT COUNT(*) FROM community_members cm2 WHERE cm2.community_id = c.id) AS members_cnt
		FROM communities c JOIN community_members cm ON cm.community_id = c.id WHERE cm.username = ?
	) c ORDER BY c.id DESC`, botUsername)
	if err != nil {
		return guilds
	}
	defer rows.Close()
	for rows.Next() {
		var gr model.BotGuildRef
		if rows.Scan(&gr.PublicID, &gr.Name, &gr.MembersCount) == nil {
			guilds = append(guilds, gr)
		}
	}
	return guilds
}

func (g *BotGateway) fetchRichBotGuilds(botUsername string) []map[string]any {
	guilds, _ := fetchBotGuildsAndStats(botUsername)
	out := make([]map[string]any, 0, len(guilds))
	for _, item := range guilds {
		pub, _ := item["public_id"].(string)
		cid, _ := item["id"].(int)
		chList := []map[string]any{}
		if rows, err := g.db.Query("SELECT id, name, kind, COALESCE(category_id, 0), COALESCE(position, 0) FROM community_channels WHERE community_id = ? ORDER BY position ASC, id ASC", cid); err == nil {
			for rows.Next() {
				var id, catID, pos int
				var name, kind string
				if rows.Scan(&id, &name, &kind, &catID, &pos) == nil {
					chList = append(chList, map[string]any{"id": id, "name": name, "kind": kind, "type": kind, "category_id": catID, "position": pos})
				}
			}
			rows.Close()
		}
		out = append(out, map[string]any{
			"id":            pub,
			"public_id":     pub,
			"numeric_id":    cid,
			"name":          item["name"],
			"description":   item["description"],
			"icon_url":      item["icon_url"],
			"member_count":  item["members_count"],
			"members_count": item["members_count"],
			"channel_count": len(chList),
			"channels":      chList,
		})
	}
	return out
}

func (g *BotGateway) getCommunityBotUsernames(commID int) []string {
	now := time.Now()
	g.cacheMu.RLock()
	if c, ok := g.commBotsCache[commID]; ok && now.Before(c.expires) {
		g.cacheMu.RUnlock()
		return c.bots
	}
	g.cacheMu.RUnlock()

	rows, err := g.db.Query(`SELECT b.bot_username FROM bots b
		JOIN community_members cm ON cm.community_id = ? AND cm.username = b.bot_username`, commID)
	if err != nil {
		return nil
	}
	var bots []string
	for rows.Next() {
		var bu string
		if rows.Scan(&bu) == nil {
			bots = append(bots, bu)
		}
	}
	rows.Close()

	g.cacheMu.Lock()
	g.commBotsCache[commID] = commBotsCacheItem{bots: bots, expires: now.Add(6 * time.Second)}
	g.cacheMu.Unlock()
	return bots
}

func (g *BotGateway) canBotViewChannelCached(commID, chID int, botUsername string) bool {
	if chID <= 0 {
		return true
	}
	key := strconv.Itoa(commID) + ":" + strconv.Itoa(chID) + ":" + botUsername
	now := time.Now()
	g.cacheMu.RLock()
	if item, ok := g.permCache[key]; ok && now.Before(item.expires) {
		g.cacheMu.RUnlock()
		return item.allowed
	}
	g.cacheMu.RUnlock()

	comm, err := fetchCommunityByID(commID)
	if err != nil {
		return false
	}
	ok := memberCanAccessChannel(comm, chID, botUsername, model.PermViewChannels)
	g.cacheMu.Lock()
	g.permCache[key] = permCacheItem{allowed: ok, expires: now.Add(6 * time.Second)}
	g.cacheMu.Unlock()
	return ok
}

func enrichMessagePayloadForBot(commID int, cm model.CommunityMessage) map[string]any {
	pubID := communityPublicIDByID(commID)
	var embeds any = []any{}
	if cm.EmbedsJSON != "" {
		var parsed any
		if json.Unmarshal([]byte(cm.EmbedsJSON), &parsed) == nil {
			embeds = parsed
		}
	}
	var comps any = []any{}
	if cm.ComponentsJSON != "" {
		var parsed any
		if json.Unmarshal([]byte(cm.ComponentsJSON), &parsed) == nil {
			comps = parsed
		}
	}
	attachments := []map[string]any{}
	if cm.AttachmentURL != "" {
		attachments = append(attachments, map[string]any{
			"url": cm.AttachmentURL, "name": cm.AttachmentName, "size": cm.AttachmentSize, "content_type": cm.AttachmentType,
		})
	}
	return map[string]any{
		"id":                  cm.ID,
		"guild_id":            pubID,
		"community_public_id": pubID,
		"community_id":        cm.CommunityID,
		"channel_id":          cm.ChannelID,
		"content":             cm.Content,
		"sender":              cm.Sender,
		"display_name":        cm.DisplayName,
		"is_bot":              cm.IsBot,
		"bot_tag":             cm.BotTag,
		"reply_to_id":         cm.ReplyToID,
		"is_edited":           cm.IsEdited,
		"created_at":          cm.CreatedAt,
		"attachment_url":      cm.AttachmentURL,
		"attachments":         attachments,
		"embeds":              embeds,
		"components":          comps,
		"author": map[string]any{
			"username":     cm.Sender,
			"display_name": cm.DisplayName,
			"avatar_url":   cm.AvatarURL,
			"avatar_color": cm.AvatarColor,
			"is_bot":       cm.IsBot,
			"bot_tag":      cm.BotTag,
		},
	}
}

// DispatchCommunityEvent delivers normalized events asynchronously to all online bots in a server.
func (g *BotGateway) DispatchCommunityEvent(commID int, channelID int, eventName string, payload any) {
	if g == nil || commID <= 0 || g.db == nil {
		return
	}
	if eventName == "MESSAGE_CREATE" {
		if cm, ok := payload.(model.CommunityMessage); ok && cm.IsBot {
			if !g.AllowRate("botecho:"+strconv.Itoa(channelID), 8, 5*time.Second) {
				return
			}
		}
	}
	g.mu.RLock()
	hasAny := len(g.sessions) > 0
	g.mu.RUnlock()
	if !hasAny {
		return
	}

	go func() {
		botNames := g.getCommunityBotUsernames(commID)
		if len(botNames) == 0 {
			return
		}
		var targets []*BotSession
		g.mu.RLock()
		for _, bu := range botNames {
			if s, ok := g.sessions[bu]; ok {
				targets = append(targets, s)
			}
		}
		g.mu.RUnlock()
		if len(targets) == 0 {
			return
		}

		finalPayload := payload
		if eventName == "MESSAGE_CREATE" {
			if cm, ok := payload.(model.CommunityMessage); ok {
				finalPayload = enrichMessagePayloadForBot(commID, cm)
			}
		}

		raw, err := json.Marshal(map[string]any{
			"op":    GWOpDispatch,
			"t":     eventName,
			"d":     finalPayload,
			"event": eventName,
			"data":  finalPayload,
		})
		if err != nil {
			return
		}
		for _, s := range targets {
			if channelID > 0 && !g.canBotViewChannelCached(commID, channelID, s.botUsername) {
				continue
			}
			_ = s.enqueueRaw(raw)
		}
	}()
}

func fetchCommunityByID(commID int) (model.Community, error) {
	var c model.Community
	err := db.QueryRow(`SELECT id, public_id, invite_code, name, description, icon_color, icon_url, banner_url, owner_username, is_public
		FROM communities WHERE id = ?`, commID).
		Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL, &c.OwnerUsername, &c.IsPublic)
	return c, err
}

func parseGatewayOp(raw json.RawMessage) string {
	s := strings.TrimSpace(string(raw))
	if s == "" || s == "null" {
		return ""
	}
	if strings.HasPrefix(s, "\"") {
		var str string
		if json.Unmarshal(raw, &str) == nil {
			return strings.ToUpper(strings.TrimSpace(str))
		}
	}
	var num int
	if json.Unmarshal(raw, &num) == nil {
		switch num {
		case GWOpHeartbeat:
			return "HEARTBEAT"
		case GWOpIdentify:
			return "IDENTIFY"
		case GWOpPresenceUpdate:
			return "PRESENCE_UPDATE"
		case GWOpRequestGuilds:
			return "REQUEST_GUILDS"
		}
	}
	return fmt.Sprintf("%s", s)
}

func handleBotGatewayWS(w http.ResponseWriter, r *http.Request) {
	conn, err := botWSUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()

	helloPkt := map[string]any{
		"op":                    GWOpHello,
		"t":                     "HELLO",
		"d":                     map[string]any{"heartbeat_interval": 25000, "api_version": 2},
		"heartbeat_interval_ms": 25000,
		"version":               2,
	}
	if conn.WriteJSON(helloPkt) != nil {
		return
	}

	_ = conn.SetReadDeadline(time.Now().Add(15 * time.Second))
	_, rawMsg, err := conn.ReadMessage()
	if err != nil {
		return
	}
	var ident struct {
		Op    json.RawMessage `json:"op"`
		Token string          `json:"token"`
		D     struct {
			Token    string `json:"token"`
			Presence *struct {
				Status       string `json:"status"`
				ActivityType string `json:"activity_type"`
				Activity     string `json:"activity"`
				Text         string `json:"text"`
			} `json:"presence"`
		} `json:"d"`
		Presence *struct {
			Status       string `json:"status"`
			ActivityType string `json:"activity_type"`
			Activity     string `json:"activity"`
			Text         string `json:"text"`
		} `json:"presence"`
	}
	if json.Unmarshal(rawMsg, &ident) != nil || parseGatewayOp(ident.Op) != "IDENTIFY" {
		_ = conn.WriteJSON(map[string]any{"op": "ERROR", "code": 4002, "message": "Önce IDENTIFY (op: 2) paketi gönderilmelidir."})
		return
	}
	tok := strings.TrimSpace(ident.Token)
	if tok == "" {
		tok = strings.TrimSpace(ident.D.Token)
	}
	bot, err := botGW.lookupBotByToken(tok)
	if err != nil {
		_ = conn.WriteJSON(map[string]any{"op": "ERROR", "code": 4004, "message": "Geçersiz bot tokeni."})
		return
	}

	sess := newBotSession(bot.BotUsername, bot.PublicID, conn)
	botGW.mu.Lock()
	prev := botGW.sessions[bot.BotUsername]
	botGW.sessions[bot.BotUsername] = sess
	botGW.mu.Unlock()
	if prev != nil {
		prev.close()
	}

	initPres := ident.Presence
	if initPres == nil {
		initPres = ident.D.Presence
	}
	if initPres != nil {
		act := initPres.Activity
		if act == "" {
			act = initPres.Text
		}
		applyBotPresence(bot.BotUsername, initPres.Status, initPres.ActivityType, act)
	} else {
		_, _ = db.Exec("UPDATE users SET status = 'online' WHERE username = ?", bot.BotUsername)
	}
	hub.Broadcast("bot_presence", map[string]string{"username": bot.BotUsername, "status": "online"})

	botObj := map[string]any{
		"id":            bot.PublicID,
		"public_id":     bot.PublicID,
		"username":      bot.BotUsername,
		"bot_slug":      bot.BotSlug,
		"discriminator": bot.Discriminator,
		"tag":           bot.BotTag,
		"bot_tag":       bot.BotTag,
		"display_name":  bot.DisplayName,
		"avatar_url":    bot.AvatarURL,
		"is_bot":        true,
	}
	richGuilds := botGW.fetchRichBotGuilds(bot.BotUsername)
	readyData := map[string]any{
		"api_version": 2,
		"session_id":  sess.sessionID,
		"user":        botObj,
		"bot":         botObj,
		"guilds":      richGuilds,
	}
	_ = sess.writeJSON(map[string]any{
		"op":     GWOpDispatch,
		"s":      sess.seq.Add(1),
		"t":      "READY",
		"d":      readyData,
		"event":  "READY",
		"data":   readyData,
		"bot":    botObj,
		"guilds": richGuilds,
	})

	defer func() {
		sess.close()
		shouldMarkOffline := false
		botGW.mu.Lock()
		if cur, ok := botGW.sessions[bot.BotUsername]; ok && cur == sess {
			delete(botGW.sessions, bot.BotUsername)
			shouldMarkOffline = true
		}
		botGW.mu.Unlock()
		if shouldMarkOffline {
			botGW.leaveAllBotVoiceAndBroadcast(bot.BotUsername)
			_, _ = db.Exec("UPDATE users SET status = 'offline', media_title = '' WHERE username = ?", bot.BotUsername)
			hub.Broadcast("bot_presence", map[string]string{"username": bot.BotUsername, "status": "offline"})
		}
	}()

	for {
		_ = conn.SetReadDeadline(time.Now().Add(75 * time.Second))
		_, data, err := conn.ReadMessage()
		if err != nil {
			return
		}
		var frame struct {
			Op           json.RawMessage `json:"op"`
			Status       string          `json:"status"`
			ActivityType string          `json:"activity_type"`
			Type         string          `json:"type"`
			Activity     string          `json:"activity"`
			Text         string          `json:"text"`
			CustomStatus string          `json:"custom_status"`
			D            struct {
				Status       string `json:"status"`
				ActivityType string `json:"activity_type"`
				Type         string `json:"type"`
				Activity     string `json:"activity"`
				Text         string `json:"text"`
				CustomStatus string `json:"custom_status"`
			} `json:"d"`
		}
		if json.Unmarshal(data, &frame) != nil {
			continue
		}
		switch parseGatewayOp(frame.Op) {
		case "HEARTBEAT":
			ts := time.Now().UnixMilli()
			_ = sess.writeJSON(map[string]any{"op": GWOpHeartbeatAck, "t": "HEARTBEAT_ACK", "d": map[string]any{"ts": ts}, "ts": ts})
		case "PRESENCE_UPDATE":
			st := firstNonEmpty(frame.D.Status, frame.Status, "online")
			at := firstNonEmpty(frame.D.ActivityType, frame.D.Type, frame.ActivityType, frame.Type)
			act := firstNonEmpty(frame.D.Activity, frame.D.Text, frame.D.CustomStatus, frame.Activity, frame.Text, frame.CustomStatus)
			applyBotPresence(bot.BotUsername, st, at, act)
		case "REQUEST_GUILDS":
			_ = sess.sendDispatch("GUILDS_SYNC", map[string]any{"guilds": botGW.fetchRichBotGuilds(bot.BotUsername)})
		}
	}
}
