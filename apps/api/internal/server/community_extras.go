package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"wave/internal/database"
	"wave/internal/model"
	"wave/internal/textutil"
)

var (
	userRateMu   sync.Mutex
	userRates    = make(map[string][]time.Time)
	vanityCodeRe = regexp.MustCompile(`^[A-Za-z0-9_-]{3,20}$`)
)

func allowUserRate(key string, limit int, window time.Duration) bool {
	userRateMu.Lock()
	defer userRateMu.Unlock()
	now := time.Now()
	list := userRates[key]
	kept := list[:0]
	for _, ts := range list {
		if now.Sub(ts) < window {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= limit {
		userRates[key] = kept
		return false
	}
	kept = append(kept, now)
	userRates[key] = kept
	return true
}

func computeBoostPerks(boostCount int) (level, emojiLimit, uploadLimitMB int) {
	switch {
	case boostCount >= 14:
		return 3, 100, 50
	case boostCount >= 7:
		return 2, 60, 25
	case boostCount >= 2:
		return 1, 30, 15
	default:
		return 0, 10, 5
	}
}

func applyCommunityComputed(c *model.Community) {
	if c == nil {
		return
	}
	lvl, elim, ulim := computeBoostPerks(c.BoostCount)
	c.BoostLevel = lvl
	c.EmojiLimit = elim
	c.StickerLimit = computeStickerLimit(c.BoostCount)
	c.UploadLimitMB = ulim
}

func writeAuditLog(commID int, actor, action, target, reason string) {
	if commID <= 0 || action == "" {
		return
	}
	_, _ = db.Exec("INSERT INTO community_audit_logs (community_id, actor_username, action, target, reason) VALUES (?, ?, ?, ?, ?)",
		commID, actor, action, textutil.TruncateRunes(target, 120), textutil.TruncateRunes(reason, 250))
}

func postCommunitySystemMessage(commID, channelID int, text string) {
	if commID <= 0 || channelID <= 0 || strings.TrimSpace(text) == "" {
		return
	}
	var cnt int
	if db.QueryRow("SELECT COUNT(*) FROM community_channels WHERE id = ? AND community_id = ? AND kind = 'text'", channelID, commID).Scan(&cnt) != nil || cnt == 0 {
		return
	}
	res, err := db.Exec("INSERT INTO community_messages (channel_id, community_id, sender, content, is_system) VALUES (?, ?, 'system', ?, 1)",
		channelID, commID, text)
	if err != nil {
		return
	}
	id, _ := res.LastInsertId()
	msg := model.CommunityMessage{
		ID: int(id), ChannelID: channelID, CommunityID: commID, Sender: "system",
		DisplayName: "ZAYNORA Sistem", AvatarColor: "#7C9BFF", IsSystem: true,
		Content: text, CreatedAt: time.Now().Format("15:04"),
	}
	hub.BroadcastToCommunity(commID, "community_message", msg)
}

func grantBadgeIfExists(username, slug string) {
	var bid int
	if db.QueryRow("SELECT id FROM badges WHERE slug = ? AND target_type IN ('user', 'bot') LIMIT 1", slug).Scan(&bid) == nil && bid > 0 {
		_, _ = db.Exec("INSERT IGNORE INTO user_badges (username, badge_id) VALUES (?, ?)", username, bid)
	}
}

func grantCommunityBadgeIfExists(commID int, slug string) {
	var bid int
	if db.QueryRow("SELECT id FROM badges WHERE slug = ? AND target_type = 'community' LIMIT 1", slug).Scan(&bid) == nil && bid > 0 {
		_, _ = db.Exec("INSERT IGNORE INTO community_badges (community_id, badge_id) VALUES (?, ?)", commID, bid)
	}
}

func fetchUserBadges(username string) []model.Badge {
	out := []model.Badge{}
	rows, err := db.Query(`SELECT b.id, b.slug, b.name, b.description, b.icon, b.color, b.target_type, COALESCE(b.image_url, ''), COALESCE(b.no_bg, 0)
		FROM user_badges ub JOIN badges b ON b.id = ub.badge_id WHERE ub.username = ? ORDER BY b.id ASC`, username)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var b model.Badge
		if rows.Scan(&b.ID, &b.Slug, &b.Name, &b.Description, &b.Icon, &b.Color, &b.TargetType, &b.ImageURL, &b.NoBg) == nil {
			out = append(out, b)
		}
	}
	return out
}

func fetchCommunityBadges(commID int) []model.Badge {
	out := []model.Badge{}
	rows, err := db.Query(`SELECT b.id, b.slug, b.name, b.description, b.icon, b.color, b.target_type, COALESCE(b.image_url, ''), COALESCE(b.no_bg, 0)
		FROM community_badges cb JOIN badges b ON b.id = cb.badge_id WHERE cb.community_id = ? ORDER BY b.id ASC`, commID)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var b model.Badge
		if rows.Scan(&b.ID, &b.Slug, &b.Name, &b.Description, &b.Icon, &b.Color, &b.TargetType, &b.ImageURL, &b.NoBg) == nil {
			out = append(out, b)
		}
	}
	return out
}

func enrichUsersBadges(users []model.User) {
	if len(users) == 0 {
		return
	}
	byUser := make(map[string][]model.Badge)
	if rows, err := db.Query(`SELECT ub.username, b.id, b.slug, b.name, b.description, b.icon, b.color, b.target_type, COALESCE(b.image_url, ''), COALESCE(b.no_bg, 0)
		FROM user_badges ub JOIN badges b ON b.id = ub.badge_id ORDER BY b.id ASC`); err == nil {
		for rows.Next() {
			var uname string
			var b model.Badge
			if rows.Scan(&uname, &b.ID, &b.Slug, &b.Name, &b.Description, &b.Icon, &b.Color, &b.TargetType, &b.ImageURL, &b.NoBg) == nil {
				byUser[uname] = append(byUser[uname], b)
			}
		}
		rows.Close()
	}
	for i := range users {
		if b := byUser[users[i].Username]; b != nil {
			users[i].Badges = b
		}
	}
}

func enrichCommunitiesBadges(comms []model.Community) {
	if len(comms) == 0 {
		return
	}
	byComm := make(map[int][]model.Badge)
	if rows, err := db.Query(`SELECT cb.community_id, b.id, b.slug, b.name, b.description, b.icon, b.color, b.target_type, COALESCE(b.image_url, ''), COALESCE(b.no_bg, 0)
		FROM community_badges cb JOIN badges b ON b.id = cb.badge_id ORDER BY b.id ASC`); err == nil {
		for rows.Next() {
			var cid int
			var b model.Badge
			if rows.Scan(&cid, &b.ID, &b.Slug, &b.Name, &b.Description, &b.Icon, &b.Color, &b.TargetType, &b.ImageURL, &b.NoBg) == nil {
				byComm[cid] = append(byComm[cid], b)
			}
		}
		rows.Close()
	}
	for i := range comms {
		applyCommunityComputed(&comms[i])
		if b := byComm[comms[i].ID]; b != nil {
			comms[i].Badges = b
		}
	}
}

func fetchCommunityDiscoverApp(commID int) *model.CommunityDiscoverApp {
	var a model.CommunityDiscoverApp
	err := db.QueryRow(`SELECT id, community_id, category, summary, COALESCE(reason, ''), status, admin_note,
		DATE_FORMAT(created_at, '%d.%m.%Y %H:%i'), COALESCE(DATE_FORMAT(reviewed_at, '%d.%m.%Y %H:%i'), '')
		FROM community_discover_apps WHERE community_id = ? LIMIT 1`, commID).
		Scan(&a.ID, &a.CommunityID, &a.Category, &a.Summary, &a.Reason, &a.Status, &a.AdminNote, &a.CreatedAt, &a.ReviewedAt)
	if err != nil {
		return nil
	}
	return &a
}

func handleCommunityBoost(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || !comm.IsMember {
		writeErr(w, http.StatusForbidden, "Takviye yapmak için topluluk üyesi olmalısınız.")
		return
	}
	var req struct {
		Mode     string `json:"mode"`     // "idle" | "buy"
		Quantity int    `json:"quantity"` // 1..21
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	qty := req.Quantity
	if qty < 1 {
		qty = 1
	}
	if qty > 21 {
		qty = 21
	}

	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Takviye başlatılamadı.")
		return
	}

	usedIdle := 0
	bought := 0
	if strings.TrimSpace(req.Mode) == "idle" {
		rows, qerr := tx.Query(`SELECT id FROM user_boosts WHERE username = ? AND community_id = 0
			AND (last_moved_at IS NULL OR TIMESTAMPDIFF(SECOND, last_moved_at, NOW()) >= ?)
			ORDER BY id ASC LIMIT ? FOR UPDATE`, me, boostCooldownSecs, qty)
		var slotIDs []int
		if qerr == nil {
			for rows.Next() {
				var sid int
				if rows.Scan(&sid) == nil && sid > 0 {
					slotIDs = append(slotIDs, sid)
				}
			}
			rows.Close()
		}
		if len(slotIDs) == 0 {
			_ = tx.Rollback()
			var maxWait int
			_ = db.QueryRow(`SELECT COALESCE(MAX(GREATEST(0, ? - TIMESTAMPDIFF(SECOND, last_moved_at, NOW()))), 0)
				FROM user_boosts WHERE username = ? AND community_id = 0`, boostCooldownSecs, me).Scan(&maxWait)
			if maxWait > 0 {
				writeJSON(w, http.StatusTooManyRequests, map[string]any{
					"error":           fmt.Sprintf("Boştaki takviyeniz bekleme süresinde (%d sn kaldı).", maxWait),
					"retry_after_sec": maxWait,
				})
				return
			}
			writeErr(w, http.StatusBadRequest, "Boşta kullanılabilir takviyeniz yok.")
			return
		}
		for _, sid := range slotIDs {
			_, _ = tx.Exec("UPDATE user_boosts SET community_id = ?, last_moved_at = NOW() WHERE id = ?", comm.ID, sid)
		}
		usedIdle = len(slotIDs)
		qty = usedIdle
	} else {
		totalCost := boostCostCredits * qty
		res, err := tx.Exec("UPDATE users SET credits = credits - ? WHERE username = ? AND credits >= ?", totalCost, me, totalCost)
		if err != nil {
			_ = tx.Rollback()
			writeErr(w, http.StatusInternalServerError, "Bakiye güncellenemedi.")
			return
		}
		if aff, _ := res.RowsAffected(); aff == 0 {
			_ = tx.Rollback()
			writeErr(w, http.StatusBadRequest, fmt.Sprintf("Yetersiz kredi! %d Takviye için %d Kredi gerekir.", qty, totalCost))
			return
		}
		for i := 0; i < qty; i++ {
			_, _ = tx.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, ?, NOW())", me, comm.ID)
		}
		_, _ = tx.Exec("INSERT INTO community_boosts (community_id, username, amount) VALUES (?, ?, ?)", comm.ID, me, qty)
		bought = qty
	}

	_, _ = tx.Exec("UPDATE communities SET boost_count = boost_count + ? WHERE id = ?", qty, comm.ID)
	if err := tx.Commit(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Takviye tamamlanamadı.")
		return
	}
	if bought > 0 {
		database.LogCredit(db, me, -(boostCostCredits * bought), fmt.Sprintf("%dx Topluluk takviyesi: %s", bought, comm.Name))
	}
	grantBadgeIfExists(me, "server_booster")
	grantBadgeIfExists(me, "booster")
	u, _ := fetchUserByUsername(me)
	writeAuditLog(comm.ID, me, "boost_add", comm.Name, fmt.Sprintf("+%d Takviye", qty))
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	if cObj, ok := detail["community"].(model.Community); ok && cObj.BoostChannelID > 0 {
		postCommunitySystemMessage(comm.ID, cObj.BoostChannelID,
			fmt.Sprintf("%s sunucuya +%d takviye yaptı! (Toplam %d Takviye · %d. Seviye)", u.DisplayName, qty, cObj.BoostCount, cObj.BoostLevel))
	}
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	hub.Broadcast("users_changed", map[string]string{"username": me})
	if botGW != nil {
		botGW.DispatchCommunityEvent(comm.ID, 0, "GUILD_BOOST", map[string]any{
			"community_id": comm.PublicID, "username": me, "boost_count": comm.BoostCount + qty,
		})
	}
	writeJSON(w, http.StatusOK, detail)
}

func handleCommunityAuditLogs(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodGet {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me != comm.OwnerUsername && !memberHasPerm(comm, me, model.PermBanMembers) && !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Topluluk loglarını görmek için yetkiniz yok.")
		return
	}
	rows, err := db.Query(`SELECT l.id, l.community_id, l.actor_username, COALESCE(u.display_name, l.actor_username),
		l.action, l.target, l.reason, DATE_FORMAT(l.created_at, '%d.%m.%Y %H:%i')
		FROM community_audit_logs l LEFT JOIN users u ON u.username = l.actor_username
		WHERE l.community_id = ? ORDER BY l.id DESC LIMIT 80`, comm.ID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Loglar alınamadı.")
		return
	}
	defer rows.Close()
	logs := []model.CommunityAuditLog{}
	for rows.Next() {
		var l model.CommunityAuditLog
		if rows.Scan(&l.ID, &l.CommunityID, &l.ActorUsername, &l.ActorDisplay, &l.Action, &l.Target, &l.Reason, &l.CreatedAt) == nil {
			logs = append(logs, l)
		}
	}
	writeJSON(w, http.StatusOK, logs)
}

func handleCommunityUpload(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || !comm.IsMember {
		writeErr(w, http.StatusForbidden, "Dosya yüklemek için topluluk üyesi olmalısınız.")
		return
	}
	if !allowUserRate("upload:"+me, 6, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "Çok sık dosya yüklüyorsunuz. Lütfen biraz bekleyin.")
		return
	}
	chID, _ := strconv.Atoi(r.URL.Query().Get("channel_id"))
	allowed := memberHasPerm(comm, me, model.PermAttachFiles)
	if chID > 0 {
		allowed = memberCanAccessChannel(comm, chID, me, model.PermViewChannels|model.PermAttachFiles)
	}
	if !allowed {
		writeErr(w, http.StatusForbidden, "Dosya yüklemek için 'Dosya Yükle' yetkiniz yok.")
		return
	}
	_, _, maxMB := computeBoostPerks(comm.BoostCount)
	attURL, attName, attSize, attType, errMsg := saveCommunityAttachmentFile(w, r, maxMB)
	if errMsg != "" {
		writeErr(w, http.StatusBadRequest, errMsg)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"url":  attURL,
		"name": attName,
		"size": attSize,
		"type": attType,
	})
}

func handleCommunityDiscoverApply(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if me != comm.OwnerUsername {
		writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu keşfet başvurusu yapabilir.")
		return
	}
	if r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, map[string]any{"discover_status": comm.DiscoverStatus, "app": fetchCommunityDiscoverApp(comm.ID)})
		return
	}
	if r.Method == http.MethodPost {
		var req struct {
			Category string `json:"category"`
			Summary  string `json:"summary"`
			Reason   string `json:"reason"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz başvuru verisi.")
			return
		}
		cat := textutil.TruncateRunes(strings.TrimSpace(req.Category), 48)
		if cat == "" {
			cat = "Genel"
		}
		summary := textutil.TruncateRunes(strings.TrimSpace(req.Summary), 220)
		reason := textutil.TruncateRunes(strings.TrimSpace(req.Reason), 1200)
		if len([]rune(summary)) < 10 {
			writeErr(w, http.StatusBadRequest, "Topluluk özeti en az 10 karakter olmalıdır.")
			return
		}
		_, err := db.Exec(`INSERT INTO community_discover_apps (community_id, category, summary, reason, status, admin_note, reviewed_at)
			VALUES (?, ?, ?, ?, 'pending', '', NULL)
			ON DUPLICATE KEY UPDATE category=VALUES(category), summary=VALUES(summary), reason=VALUES(reason), status='pending', admin_note='', reviewed_at=NULL`,
			comm.ID, cat, summary, reason)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Başvuru kaydedilemedi.")
			return
		}
		_, _ = db.Exec("UPDATE communities SET discover_status = 'pending', discover_category = ? WHERE id = ?", cat, comm.ID)
		writeAuditLog(comm.ID, me, "discover_apply", comm.Name, cat)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}
