package server

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"wave/internal/database"
	"wave/internal/model"
	"wave/internal/textutil"
)

const (
	zaynoraSDKVersion = "2.5.0"
)

var guildTagBadgeWhitelist = map[string]bool{
	"bolt": true, "shield": true, "workspace_premium": true, "local_fire_department": true,
	"diamond": true, "star": true, "military_tech": true, "rocket_launch": true,
	"music_note": true, "favorite": true, "gavel": true, "auto_awesome": true,
}

var guildTagTextRe = regexp.MustCompile(`^[A-Z0-9ÇĞİÖŞÜ]{2,4}$`)

func enrichUsersPremiumBatch(users []model.User) {
	if len(users) == 0 {
		return
	}
	rows, err := db.Query(`SELECT username, plan_id, plan_name, status, started_at, expires_at,
		avatar_claims_left, card_claims_left, plate_claims_left
		FROM user_subscriptions WHERE status IN ('active', 'cancelled') AND expires_at > NOW()`)
	if err != nil {
		return
	}
	defer rows.Close()
	now := time.Now()
	m := make(map[string]*model.PremiumInfo)
	for rows.Next() {
		var uname, planID, planName, status string
		var startedAt, expiresAt time.Time
		var avL, cardL, plateL int
		if rows.Scan(&uname, &planID, &planName, &status, &startedAt, &expiresAt, &avL, &cardL, &plateL) == nil {
			daysRem := int(math.Ceil(expiresAt.Sub(now).Hours() / 24.0))
			if daysRem < 1 {
				daysRem = 1
			}
			m[uname] = &model.PremiumInfo{
				Active:           true,
				PlanID:           planID,
				PlanName:         planName,
				Status:           status,
				StartedAt:        startedAt.Format("02.01.2006"),
				ExpiresAt:        expiresAt.Format("02.01.2006"),
				DaysRemaining:    daysRem,
				AvatarClaimsLeft: avL,
				CardClaimsLeft:   cardL,
				PlateClaimsLeft:  plateL,
			}
		}
	}
	for i := range users {
		if p, ok := m[users[i].Username]; ok {
			users[i].Premium = p
		}
	}
}

func fetchUserPremiumInfo(username string) *model.PremiumInfo {
	if username == "" {
		return nil
	}
	var planID, planName, status string
	var startedAt, expiresAt time.Time
	var avLeft, cardLeft, plateLeft int
	err := db.QueryRow(`SELECT plan_id, plan_name, status, started_at, expires_at, avatar_claims_left, card_claims_left, plate_claims_left
		FROM user_subscriptions WHERE username = ?`, username).
		Scan(&planID, &planName, &status, &startedAt, &expiresAt, &avLeft, &cardLeft, &plateLeft)
	if err != nil {
		return nil
	}
	now := time.Now()
	active := now.Before(expiresAt) && (status == "active" || status == "cancelled")
	daysRem := 0
	if active {
		daysRem = int(math.Ceil(expiresAt.Sub(now).Hours() / 24.0))
		if daysRem < 1 {
			daysRem = 1
		}
	} else if status == "active" {
		_, _ = db.Exec("UPDATE user_subscriptions SET status = 'expired' WHERE username = ?", username)
		status = "expired"
	}
	return &model.PremiumInfo{
		Active:           active,
		PlanID:           planID,
		PlanName:         planName,
		Status:           status,
		StartedAt:        startedAt.Format("02.01.2006"),
		ExpiresAt:        expiresAt.Format("02.01.2006"),
		DaysRemaining:    daysRem,
		AvatarClaimsLeft: avLeft,
		CardClaimsLeft:   cardLeft,
		PlateClaimsLeft:  plateLeft,
	}
}

func fetchUserGuildTag(username string) *model.GuildTagInfo {
	if username == "" {
		return nil
	}
	var gt model.GuildTagInfo
	err := db.QueryRow(`SELECT c.id, c.public_id, c.name, c.guild_tag_text, c.guild_tag_badge, c.guild_tag_color
		FROM users u
		JOIN communities c ON c.id = u.active_guild_tag_comm_id
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = u.username
		WHERE u.username = ? AND u.active_guild_tag_comm_id > 0 AND c.boost_count >= 14 AND c.guild_tag_text != ''`, username).
		Scan(&gt.CommunityID, &gt.PublicID, &gt.CommunityName, &gt.Text, &gt.Badge, &gt.Color)
	if err != nil || gt.Text == "" {
		return nil
	}
	return &gt
}

func enrichUserExtrasV36(u *model.User) {
	if u == nil || u.Username == "" {
		return
	}
	u.GuildTag = fetchUserGuildTag(u.Username)
	if u.GuildTag != nil {
		u.ActiveGuildTagCommID = u.GuildTag.CommunityID
	}
	u.Premium = fetchUserPremiumInfo(u.Username)
}

func enrichUsersGuildTagsBatch(users []model.User) {
	if len(users) == 0 {
		return
	}
	rows, err := db.Query(`SELECT u.username, c.id, c.public_id, c.name, c.guild_tag_text, c.guild_tag_badge, c.guild_tag_color
		FROM users u
		JOIN communities c ON c.id = u.active_guild_tag_comm_id
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = u.username
		WHERE u.active_guild_tag_comm_id > 0 AND c.boost_count >= 14 AND c.guild_tag_text != ''`)
	if err != nil {
		return
	}
	defer rows.Close()
	m := map[string]*model.GuildTagInfo{}
	for rows.Next() {
		var uname string
		var gt model.GuildTagInfo
		if rows.Scan(&uname, &gt.CommunityID, &gt.PublicID, &gt.CommunityName, &gt.Text, &gt.Badge, &gt.Color) == nil {
			cp := gt
			m[uname] = &cp
		}
	}
	for i := range users {
		if gt, ok := m[users[i].Username]; ok {
			users[i].GuildTag = gt
			users[i].ActiveGuildTagCommID = gt.CommunityID
		}
	}
}

func enrichMembersGuildTags(members []model.CommunityMember) {
	if len(members) == 0 {
		return
	}
	rows, err := db.Query(`SELECT u.username, c.id, c.public_id, c.name, c.guild_tag_text, c.guild_tag_badge, c.guild_tag_color
		FROM users u
		JOIN communities c ON c.id = u.active_guild_tag_comm_id
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = u.username
		WHERE u.active_guild_tag_comm_id > 0 AND c.boost_count >= 14 AND c.guild_tag_text != ''`)
	if err != nil {
		return
	}
	defer rows.Close()
	m := map[string]*model.GuildTagInfo{}
	for rows.Next() {
		var uname string
		var gt model.GuildTagInfo
		if rows.Scan(&uname, &gt.CommunityID, &gt.PublicID, &gt.CommunityName, &gt.Text, &gt.Badge, &gt.Color) == nil {
			cp := gt
			m[uname] = &cp
		}
	}
	for i := range members {
		if gt, ok := m[members[i].Username]; ok {
			members[i].GuildTag = gt
		}
	}
}

func fetchStoreItemsAll(onlyActive bool) []model.StoreItem {
	q := "SELECT id, category, name, subtitle, COALESCE(description, ''), price_tl, is_active, sort_order FROM store_items"
	if onlyActive {
		q += " WHERE is_active = 1"
	}
	q += " ORDER BY sort_order ASC, id ASC"
	rows, err := db.Query(q)
	if err != nil {
		return []model.StoreItem{}
	}
	defer rows.Close()
	colorMap := map[string][]string{}
	for _, ef := range model.EffectCatalog {
		colorMap[ef.ID] = ef.PreviewColors
	}
	durMap := map[string]int{"premium_monthly": 30, "premium_quarterly": 90, "premium_yearly": 365}
	out := []model.StoreItem{}
	for rows.Next() {
		var it model.StoreItem
		if rows.Scan(&it.ID, &it.Category, &it.Name, &it.Subtitle, &it.Description, &it.PriceTL, &it.IsActive, &it.SortOrder) == nil {
			if cols, ok := colorMap[it.ID]; ok {
				it.PreviewColors = cols
			}
			it.DurationDays = durMap[it.ID]
			out = append(out, it)
		}
	}
	return out
}

func getEffectiveCatalogEffects() []model.EffectItem {
	dbMap := map[string]model.StoreItem{}
	for _, it := range fetchStoreItemsAll(false) {
		dbMap[it.ID] = it
	}
	out := make([]model.EffectItem, 0, len(model.EffectCatalog))
	for _, ef := range model.EffectCatalog {
		cp := ef
		if ov, ok := dbMap[ef.ID]; ok {
			if !ov.IsActive {
				continue
			}
			cp.Name = ov.Name
			if ov.Description != "" {
				cp.Description = ov.Description
			}
			cp.PriceTL = ov.PriceTL
			cp.Price = int(math.Round(ov.PriceTL))
		}
		out = append(out, cp)
	}
	return out
}

func getStoreItemByID(id string) (model.StoreItem, bool) {
	var it model.StoreItem
	err := db.QueryRow(`SELECT id, category, name, subtitle, COALESCE(description, ''), price_tl, is_active, sort_order
		FROM store_items WHERE id = ?`, id).
		Scan(&it.ID, &it.Category, &it.Name, &it.Subtitle, &it.Description, &it.PriceTL, &it.IsActive, &it.SortOrder)
	if err != nil {
		return model.StoreItem{}, false
	}
	return it, true
}

func handleStoreCatalog(w http.ResponseWriter, r *http.Request) {
	items := fetchStoreItemsAll(true)
	plans := []model.StoreItem{}
	effects := []model.StoreItem{}
	var boostItem *model.StoreItem
	for i := range items {
		switch items[i].Category {
		case "premium":
			plans = append(plans, items[i])
		case "boost":
			cp := items[i]
			boostItem = &cp
		default:
			effects = append(effects, items[i])
		}
	}
	me := currentUsername(r)
	ps := getPaymentSettings()
	for i := range plans {
		plans[i].PriceCredits = creditPriceFor(plans[i].PriceTL, ps)
	}
	for i := range effects {
		effects[i].PriceCredits = creditPriceFor(effects[i].PriceTL, ps)
	}
	if boostItem != nil {
		boostItem.PriceCredits = creditPriceFor(boostItem.PriceTL, ps)
	}
	myCredits := 0
	if me != "" {
		_ = db.QueryRow("SELECT credits FROM users WHERE username = ?", me).Scan(&myCredits)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"plans":           plans,
		"effects":         effects,
		"boost_item":      boostItem,
		"is_admin_demo":   requireAdmin(r),
		"shopier_enabled": ps.ShopierEnabled,
		"payment":         ps,
		"my_credits":      myCredits,
		"my_premium":      fetchUserPremiumInfo(me),
	})
}

func handleStoreCheckout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me, ok := isHumanSessionUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Satın alma işlemi için giriş yapmalısınız.")
		return
	}
	var req struct {
		ItemType          string `json:"item_type"` // "premium" | "cosmetic" | "boost"
		ItemID            string `json:"item_id"`
		Quantity          int    `json:"quantity"`
		CommunityPublicID string `json:"community_public_id"`
		UsePremiumClaim   bool   `json:"use_premium_claim"`
		AcceptTerms       bool   `json:"accept_terms"`
		PaymentMethod     string `json:"payment_method"` // "credits" | "shopier"
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz sipariş verisi.")
		return
	}
	qty := req.Quantity
	if qty < 1 {
		qty = 1
	}
	if qty > 14 {
		qty = 14
	}
	isAdminDemo := requireAdmin(r)

	item, found := getStoreItemByID(strings.TrimSpace(req.ItemID))
	if !found || !item.IsActive {
		writeErr(w, http.StatusNotFound, "Ürün katalogda bulunamadı.")
		return
	}
	u, err := fetchUserByUsername(me)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}

	// Case A: Free Cosmetic Claim using active ZAYNORA Premium allowance
	if req.UsePremiumClaim && (item.Category == "avatar" || item.Category == "card" || item.Category == "nameplate") {
		prem := fetchUserPremiumInfo(me)
		if prem == nil || !prem.Active {
			writeErr(w, http.StatusForbidden, "Ücretsiz kozmetik hakkı için aktif ZAYNORA Premium aboneliği gerekir.")
			return
		}
		if userOwnsEffect(u, item.ID) {
			writeErr(w, http.StatusBadRequest, "Bu kozmetiğe zaten sahipsin.")
			return
		}
		claimCol := map[string]string{"avatar": "avatar_claims_left", "card": "card_claims_left", "nameplate": "plate_claims_left"}[item.Category]
		res, _ := db.Exec("UPDATE user_subscriptions SET "+claimCol+" = "+claimCol+" - 1 WHERE username = ? AND "+claimCol+" > 0", me)
		if aff, _ := res.RowsAffected(); aff == 0 {
			writeErr(w, http.StatusBadRequest, "Bu kategoride ücretsiz Premium hakkın kalmadı.")
			return
		}
		equipCol := map[string]string{"avatar": "active_avatar_decor", "card": "active_effect", "nameplate": "active_nameplate"}[item.Category]
		newOwned := append(u.OwnedEffects, item.ID)
		_, _ = db.Exec("UPDATE users SET owned_effects = ?, "+equipCol+" = ? WHERE username = ?", strings.Join(newOwned, ","), item.ID, me)
		orderCode := "SNR-PRK-" + generateCode("", 6)
		_, _ = db.Exec(`INSERT INTO billing_orders (order_code, username, item_type, item_id, item_name, amount_tl, provider, status)
			VALUES (?, ?, 'cosmetic', ?, ?, 0.00, 'premium_perk', 'paid')`, orderCode, me, item.ID, item.Name+" (Premium Hakkı)")
		invalidateUsersCache()
		updated, _ := fetchUserByUsername(me)
		hub.Broadcast("users_changed", map[string]string{"username": me})
		writeJSON(w, http.StatusOK, map[string]any{"status": "completed", "provider": "premium_perk", "order_code": orderCode, "user": updated})
		return
	}

	totalTL := math.Round(item.PriceTL*float64(qty)*100) / 100
	if item.Category != "boost" {
		qty = 1
		totalTL = item.PriceTL
	}

	// Non-admin purchases: ZAYNORA Kredi or Shopier, whichever the operator enabled.
	if !isAdminDemo {
		if (item.Category == "avatar" || item.Category == "card" || item.Category == "nameplate") && userOwnsEffect(u, item.ID) {
			writeErr(w, http.StatusBadRequest, "Bu kozmetiğe zaten sahipsin.")
			return
		}
		ps := getPaymentSettings()
		method := strings.ToLower(strings.TrimSpace(req.PaymentMethod))
		if method == "" {
			if ps.CreditsEnabled {
				method = "credits"
			} else {
				method = "shopier"
			}
		}
		switch method {
		case "credits":
			if !ps.CreditsEnabled {
				writeErr(w, http.StatusBadRequest, "Kredi ile ödeme bu sunucuda kapalı.")
				return
			}
			cost := creditPriceFor(item.PriceTL, ps) * qty
			res, err := db.Exec("UPDATE users SET credits = credits - ? WHERE username = ? AND credits >= ?", cost, me, cost)
			if err != nil {
				writeErr(w, http.StatusInternalServerError, "Ödeme alınamadı.")
				return
			}
			if n, _ := res.RowsAffected(); n == 0 {
				var balance int
				_ = db.QueryRow("SELECT credits FROM users WHERE username = ?", me).Scan(&balance)
				writeErr(w, http.StatusPaymentRequired, fmt.Sprintf("Yetersiz kredi: %d kredi gerekiyor, bakiyen %d kredi.", cost, balance))
				return
			}
			orderCode := "ZNR-KRD-" + generateCode("", 8)
			fulfillStoreOrder(me, u, item, qty, req.CommunityPublicID, "credits", orderCode, fmt.Sprintf(" (%d Kredi)", cost))
			database.LogCredit(db, me, -cost, "Mağaza: "+item.Name)
			invalidateUsersCache()
			updated, _ := fetchSelfUser(me)
			hub.Broadcast("users_changed", map[string]string{"username": me})
			writeJSON(w, http.StatusOK, map[string]any{
				"status":        "completed",
				"provider":      "credits",
				"order_code":    orderCode,
				"credits_spent": cost,
				"user":          updated,
				"boosts":        fetchUserBoosts(me),
			})
			return
		case "shopier":
			if !ps.ShopierEnabled {
				writeErr(w, http.StatusBadRequest, "Shopier ile ödeme bu sunucuda kapalı.")
				return
			}
			if !req.AcceptTerms {
				writeErr(w, http.StatusBadRequest, "Ödemeye devam etmek için Mesafeli Satış ve KVKK onayını işaretleyin.")
				return
			}
			orderCode := "SNR-SHP-" + generateCode("", 8)
			_, _ = db.Exec(`INSERT INTO billing_orders (order_code, username, item_type, item_id, item_name, amount_tl, provider, status)
				VALUES (?, ?, ?, ?, ?, ?, 'shopier', 'pending')`, orderCode, me, item.Category, item.ID, item.Name, totalTL)
			shopierBase := strings.TrimSpace(os.Getenv("ZAYNORA_SHOPIER_CHECKOUT_URL"))
			if shopierBase != "" {
				sep := "?"
				if strings.Contains(shopierBase, "?") {
					sep = "&"
				}
				redirectURL := fmt.Sprintf("%s%sorder=%s&item=%s&amount=%.2f&user=%s", shopierBase, sep, orderCode, item.ID, totalTL, me)
				writeJSON(w, http.StatusOK, map[string]any{
					"status":       "redirect",
					"provider":     "shopier",
					"order_code":   orderCode,
					"amount_tl":    totalTL,
					"checkout_url": redirectURL,
				})
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{
				"status":     "shopier_pending",
				"provider":   "shopier",
				"order_code": orderCode,
				"amount_tl":  totalTL,
				"message":    fmt.Sprintf("Sipariş kodunuz (%s) oluşturuldu. Shopier güvenli ödeme kapısı şu anda mağaza onayı aşamasındadır; onay tamamlandığında %.2f TL tutarındaki ödemeniz anında aktif edilecektir.", orderCode, totalTL),
			})
			return
		default:
			writeErr(w, http.StatusBadRequest, "Geçersiz ödeme yöntemi.")
			return
		}
	}

	// ADMIN DEMO MODE: Instant free fulfillment!
	orderCode := "SNR-ADM-" + generateCode("", 6)
	fulfillStoreOrder(me, u, item, qty, req.CommunityPublicID, "admin_demo", orderCode, " (Admin Demo)")

	invalidateUsersCache()
	updated, _ := fetchUserByUsername(me)
	hub.Broadcast("users_changed", map[string]string{"username": me})
	writeJSON(w, http.StatusOK, map[string]any{
		"status":     "completed",
		"provider":   "admin_demo",
		"order_code": orderCode,
		"user":       updated,
		"boosts":     fetchUserBoosts(me),
	})
}

func handleBillingStatus(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	orders := []model.BillingOrder{}
	if rows, err := db.Query(`SELECT id, order_code, username, item_type, item_id, item_name, amount_tl, provider, status,
		DATE_FORMAT(created_at, '%d.%m.%Y %H:%i') FROM billing_orders WHERE username = ? ORDER BY id DESC LIMIT 30`, me); err == nil {
		for rows.Next() {
			var o model.BillingOrder
			if rows.Scan(&o.ID, &o.OrderCode, &o.Username, &o.ItemType, &o.ItemID, &o.ItemName, &o.AmountTL, &o.Provider, &o.Status, &o.CreatedAt) == nil {
				orders = append(orders, o)
			}
		}
		rows.Close()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"premium":       fetchUserPremiumInfo(me),
		"orders":        orders,
		"is_admin_demo": requireAdmin(r),
	})
}

func handleBillingCancel(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Giriş yapmalısınız.")
		return
	}
	res, err := db.Exec("UPDATE user_subscriptions SET status = 'cancelled', cancelled_at = NOW() WHERE username = ? AND status = 'active'", me)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Abonelik iptal edilemedi.")
		return
	}
	if aff, _ := res.RowsAffected(); aff == 0 {
		writeErr(w, http.StatusBadRequest, "İptal edilecek aktif bir ZAYNORA Premium aboneliğiniz yok.")
		return
	}
	invalidateUsersCache()
	recordAdminLog("store", "premium_cancelled", "@"+me, "@"+me, "Kullanıcı aboneliğini iptal etti")
	hub.Broadcast("users_changed", map[string]string{"username": me})
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "cancelled",
		"premium": fetchUserPremiumInfo(me),
	})
}

func handleAdminStoreItems(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, fetchStoreItemsAll(false))
		return
	}
	if len(parts) == 2 && (r.Method == http.MethodPut || r.Method == http.MethodPatch) {
		id := strings.TrimSpace(parts[1])
		var req struct {
			Name        string   `json:"name"`
			Subtitle    string   `json:"subtitle"`
			Description string   `json:"description"`
			PriceTL     *float64 `json:"price_tl"`
			IsActive    *bool    `json:"is_active"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz mağaza ürün verisi.")
			return
		}
		cur, ok := getStoreItemByID(id)
		if !ok {
			writeErr(w, http.StatusNotFound, "Ürün bulunamadı.")
			return
		}
		name := textutil.TruncateRunes(strings.TrimSpace(req.Name), 80)
		if name == "" {
			name = cur.Name
		}
		sub := textutil.TruncateRunes(strings.TrimSpace(req.Subtitle), 80)
		if sub == "" {
			sub = cur.Subtitle
		}
		desc := textutil.TruncateRunes(strings.TrimSpace(req.Description), 300)
		if desc == "" {
			desc = cur.Description
		}
		price := cur.PriceTL
		if req.PriceTL != nil && *req.PriceTL >= 0 && *req.PriceTL <= 99999 {
			price = math.Round(*req.PriceTL*100) / 100
		}
		active := cur.IsActive
		if req.IsActive != nil {
			active = *req.IsActive
		}
		_, _ = db.Exec("UPDATE store_items SET name=?, subtitle=?, description=?, price_tl=?, is_active=? WHERE id=?",
			name, sub, desc, price, active, id)
		recordAdminLog("store", "store_item_updated", "admin", name, fmt.Sprintf("%.2f TL -> %.2f TL", cur.PriceTL, price))
		hub.Broadcast("store_changed", map[string]string{"id": id})
		updated, _ := getStoreItemByID(id)
		writeJSON(w, http.StatusOK, updated)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func isUserActivePremium(username string) bool {
	p := fetchUserPremiumInfo(username)
	return p != nil && p.Active
}

// fulfillStoreOrder grants a purchased store item (premium plan, server boosts or a cosmetic)
// and records the order. The caller must have settled payment already.
func fulfillStoreOrder(me string, u model.User, item model.StoreItem, qty int, communityPublicID, provider, orderCode, nameSuffix string) {
	switch item.Category {
	case "premium":
		days := map[string]int{"premium_monthly": 30, "premium_quarterly": 90, "premium_yearly": 365}[item.ID]
		if days == 0 {
			days = 30
		}
		now := time.Now()
		exp := now.AddDate(0, 0, days)
		var curExp time.Time
		if db.QueryRow("SELECT expires_at FROM user_subscriptions WHERE username = ? AND expires_at > NOW()", me).Scan(&curExp) == nil {
			exp = curExp.AddDate(0, 0, days)
		}
		_, _ = db.Exec(`INSERT INTO user_subscriptions (username, plan_id, plan_name, status, started_at, expires_at, cancelled_at, avatar_claims_left, card_claims_left, plate_claims_left)
			VALUES (?, ?, ?, 'active', NOW(), ?, NULL, 1, 1, 1)
			ON DUPLICATE KEY UPDATE plan_id=VALUES(plan_id), plan_name=VALUES(plan_name), status='active', started_at=NOW(), expires_at=VALUES(expires_at), cancelled_at=NULL,
			avatar_claims_left = avatar_claims_left + 1, card_claims_left = card_claims_left + 1, plate_claims_left = plate_claims_left + 1`,
			me, item.ID, item.Name, exp)
		// Automatically grant 2 Server Boosts + Zaynora Premium badge!
		_, _ = db.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, 0, NULL), (?, 0, NULL)", me, me)
		grantBadgeIfExists(me, "zaynora_premium")
		_, _ = db.Exec(`INSERT INTO billing_orders (order_code, username, item_type, item_id, item_name, amount_tl, provider, status)
			VALUES (?, ?, 'premium', ?, ?, 0.00, ?, 'paid')`, orderCode, me, item.ID, item.Name+nameSuffix, provider)
		if provider == "admin_demo" {
			recordAdminLog("store", "premium_demo_activated", "admin", "@"+me, item.Name+" (+2 Takviye, +3 Kozmetik Hakkı)")
		}

	case "boost":
		targetPub := strings.ToUpper(strings.TrimSpace(communityPublicID))
		var targetComm model.Community
		if targetPub != "" {
			if cObj, errC := fetchCommunityByPublicID(targetPub, me); errC == nil && cObj.IsMember {
				targetComm = cObj
			}
		}
		for i := 0; i < qty; i++ {
			if targetComm.ID > 0 {
				_, _ = db.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, ?, NOW())", me, targetComm.ID)
			} else {
				_, _ = db.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, 0, NULL)", me)
			}
		}
		if targetComm.ID > 0 {
			_, _ = db.Exec("INSERT INTO community_boosts (community_id, username, amount) VALUES (?, ?, ?)", targetComm.ID, me, qty)
			_, _ = db.Exec("UPDATE communities SET boost_count = boost_count + ? WHERE id = ?", qty, targetComm.ID)
			notifyBoostMove(targetComm.ID, targetComm.PublicID, me, "boost_add", fmt.Sprintf("+%d Takviye", qty),
				fmt.Sprintf("⚡ %s sunucuya +%d takviye yaptı!", u.DisplayName, qty))
		}
		grantBadgeIfExists(me, "server_booster")
		grantBadgeIfExists(me, "booster")
		_, _ = db.Exec(`INSERT INTO billing_orders (order_code, username, item_type, item_id, item_name, amount_tl, provider, status)
			VALUES (?, ?, 'boost', 'server_boost', ?, 0.00, ?, 'paid')`, orderCode, me, fmt.Sprintf("%dx Sunucu Takviyesi", qty)+nameSuffix, provider)
		if provider == "admin_demo" {
			recordAdminLog("store", "boost_demo_added", "admin", "@"+me, fmt.Sprintf("+%d Takviye", qty))
		}

	default:
		if !userOwnsEffect(u, item.ID) {
			equipCol := map[string]string{"avatar": "active_avatar_decor", "card": "active_effect", "nameplate": "active_nameplate"}[item.Category]
			if equipCol == "" {
				equipCol = "active_effect"
			}
			newOwned := append(u.OwnedEffects, item.ID)
			_, _ = db.Exec("UPDATE users SET owned_effects = ?, "+equipCol+" = ? WHERE username = ?", strings.Join(newOwned, ","), item.ID, me)
		}
		_, _ = db.Exec(`INSERT INTO billing_orders (order_code, username, item_type, item_id, item_name, amount_tl, provider, status)
			VALUES (?, ?, 'cosmetic', ?, ?, 0.00, ?, 'paid')`, orderCode, me, item.ID, item.Name+nameSuffix, provider)
		if provider == "admin_demo" {
			recordAdminLog("store", "cosmetic_demo_unlocked", "admin", "@"+me, item.Name)
		}
	}
}
