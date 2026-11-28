package database

import (
	"database/sql"

	"wave/internal/model"
)

func hasTableColumn(db *sql.DB, tableName, colName string) bool {
	var cnt int
	err := db.QueryRow(`SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
		WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, tableName, colName).Scan(&cnt)
	return err == nil && cnt > 0
}

func migrateV32Indexes(db *sql.DB) {
	stmts := []string{
		"CREATE INDEX idx_cmsg_ch_id ON community_messages (channel_id, id)",
		"CREATE INDEX idx_cmsg_comm_id ON community_messages (community_id, id)",
		"CREATE INDEX idx_dm_sr_id ON messages (sender, receiver, id)",
		"CREATE INDEX idx_dm_rs_id ON messages (receiver, sender, id)",
		"CREATE INDEX idx_cmem_user_comm ON community_members (username, community_id)",
		"CREATE INDEX idx_cmr_comm_user ON community_member_roles (community_id, username)",
		"CREATE INDEX idx_bots_tokhash ON bots (token_hash)",
	}
	for _, s := range stmts {
		_, _ = db.Exec(s) // Ignore duplicate index error if already exists
	}
}

func migrateV33BotPlatform(db *sql.DB) {
	var c int
	if _ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v33_bot'").Scan(&c); c > 0 {
		return
	}
	_, _ = db.Exec("ALTER TABLE bot_slash_commands ADD COLUMN IF NOT EXISTS guild_public_id VARCHAR(24) NOT NULL DEFAULT ''")
	_, _ = db.Exec("ALTER TABLE bot_slash_commands DROP INDEX uniq_bot_cmd")
	_, _ = db.Exec("ALTER TABLE bot_slash_commands ADD UNIQUE KEY uniq_bot_guild_cmd (bot_public_id, guild_public_id, name)")
	_, _ = db.Exec("ALTER TABLE bot_slash_commands ADD INDEX idx_bot_guild_scope (guild_public_id)")
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v33_bot')")
}

// migrateV32Indexes adds composite indexes on hot chat/DM/member tables so MariaDB never full-scans under load.
func migrateV34AdminAndStatus(db *sql.DB) {
	var c int
	if _ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v34_admin_status'").Scan(&c); c > 0 {
		return
	}
	_, _ = db.Exec("ALTER TABLE badges ADD COLUMN IF NOT EXISTS no_bg TINYINT(1) NOT NULL DEFAULT 0")
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS admin_activity_logs (
		id BIGINT AUTO_INCREMENT PRIMARY KEY,
		category VARCHAR(32) NOT NULL,
		action VARCHAR(64) NOT NULL,
		actor VARCHAR(64) NOT NULL DEFAULT '',
		target VARCHAR(128) NOT NULL DEFAULT '',
		details TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		INDEX idx_adm_log_cat (category, id),
		INDEX idx_adm_log_time (created_at)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS status_daily_history (
		day_key CHAR(10) NOT NULL,
		component VARCHAR(32) NOT NULL,
		ok_checks INT NOT NULL DEFAULT 0,
		fail_checks INT NOT NULL DEFAULT 0,
		avg_ms INT NOT NULL DEFAULT 0,
		PRIMARY KEY (day_key, component)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS status_incidents (
		id INT AUTO_INCREMENT PRIMARY KEY,
		title VARCHAR(160) NOT NULL,
		status VARCHAR(32) NOT NULL DEFAULT 'investigating',
		impact VARCHAR(24) NOT NULL DEFAULT 'minor',
		component VARCHAR(32) NOT NULL DEFAULT 'all',
		message TEXT,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v34_admin_status')")
}

func migrateV36PremiumAndGuildTags(db *sql.DB) {
	// 1) CRITICAL FIX: Ensure is_edited exists on community_messages & messages (fixes Bot API GET /channels/{id}/messages 500 error!)
	if !hasTableColumn(db, "community_messages", "is_edited") {
		_, _ = db.Exec("ALTER TABLE community_messages ADD COLUMN is_edited TINYINT(1) NOT NULL DEFAULT 0")
		_, _ = db.Exec("UPDATE community_messages SET is_edited = 1 WHERE edited_at IS NOT NULL")
	}
	if !hasTableColumn(db, "messages", "is_edited") {
		_, _ = db.Exec("ALTER TABLE messages ADD COLUMN is_edited TINYINT(1) NOT NULL DEFAULT 0")
		_, _ = db.Exec("UPDATE messages SET is_edited = 1 WHERE edited_at IS NOT NULL")
	}

	// 2) Guild Tag columns on communities & users + Admin-managed guild_tag_icons table
	if !hasTableColumn(db, "communities", "guild_tag_text") {
		_, _ = db.Exec("ALTER TABLE communities ADD COLUMN guild_tag_text VARCHAR(8) NOT NULL DEFAULT ''")
	}
	if !hasTableColumn(db, "communities", "guild_tag_badge") {
		_, _ = db.Exec("ALTER TABLE communities ADD COLUMN guild_tag_badge VARCHAR(255) NOT NULL DEFAULT 'bolt'")
	} else {
		_, _ = db.Exec("ALTER TABLE communities MODIFY COLUMN guild_tag_badge VARCHAR(255) NOT NULL DEFAULT 'bolt'")
	}
	if !hasTableColumn(db, "communities", "guild_tag_color") {
		_, _ = db.Exec("ALTER TABLE communities ADD COLUMN guild_tag_color VARCHAR(20) NOT NULL DEFAULT '#7C9BFF'")
	}
	if !hasTableColumn(db, "users", "active_guild_tag_comm_id") {
		_, _ = db.Exec("ALTER TABLE users ADD COLUMN active_guild_tag_comm_id INT NOT NULL DEFAULT 0")
	}
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS guild_tag_icons (
		id INT AUTO_INCREMENT PRIMARY KEY,
		slug VARCHAR(64) NOT NULL UNIQUE,
		name VARCHAR(64) NOT NULL,
		icon VARCHAR(40) NOT NULL DEFAULT '',
		image_url VARCHAR(255) NOT NULL DEFAULT '',
		sort_order INT NOT NULL DEFAULT 0,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	var gtiCnt int
	if db.QueryRow("SELECT COUNT(*) FROM guild_tag_icons").Scan(&gtiCnt) == nil && gtiCnt == 0 {
		defaults := [][2]string{
			{"bolt", "Şimşek"}, {"shield", "Kalkan"}, {"workspace_premium", "Taç"},
			{"local_fire_department", "Alev"}, {"diamond", "Elmas"}, {"star", "Yıldız"},
			{"military_tech", "Madalya"}, {"rocket_launch", "Roket"}, {"music_note", "Müzik"},
			{"favorite", "Kalp"}, {"gavel", "Çekiç"}, {"auto_awesome", "Parıltı"},
		}
		for idx, d := range defaults {
			_, _ = db.Exec("INSERT IGNORE INTO guild_tag_icons (slug, name, icon, image_url, sort_order) VALUES (?, ?, ?, '', ?)", d[0], d[1], d[0], idx+1)
		}
	}

	// 3) Store Catalog, Premium Subscriptions, and Billing Orders tables
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS store_items (
		id VARCHAR(64) PRIMARY KEY,
		category VARCHAR(24) NOT NULL,
		name VARCHAR(80) NOT NULL,
		subtitle VARCHAR(80) NOT NULL DEFAULT '',
		description TEXT,
		price_tl DECIMAL(10,2) NOT NULL DEFAULT 29.99,
		is_active TINYINT(1) NOT NULL DEFAULT 1,
		sort_order INT NOT NULL DEFAULT 0,
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS user_subscriptions (
		id INT AUTO_INCREMENT PRIMARY KEY,
		username VARCHAR(50) NOT NULL UNIQUE,
		plan_id VARCHAR(40) NOT NULL,
		plan_name VARCHAR(80) NOT NULL,
		status VARCHAR(24) NOT NULL DEFAULT 'active',
		started_at DATETIME NOT NULL,
		expires_at DATETIME NOT NULL,
		cancelled_at DATETIME NULL,
		avatar_claims_left INT NOT NULL DEFAULT 0,
		card_claims_left INT NOT NULL DEFAULT 0,
		plate_claims_left INT NOT NULL DEFAULT 0,
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
		INDEX idx_usub_exp (status, expires_at)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS billing_orders (
		id INT AUTO_INCREMENT PRIMARY KEY,
		order_code VARCHAR(40) NOT NULL UNIQUE,
		username VARCHAR(50) NOT NULL,
		item_type VARCHAR(32) NOT NULL,
		item_id VARCHAR(64) NOT NULL,
		item_name VARCHAR(120) NOT NULL,
		amount_tl DECIMAL(10,2) NOT NULL DEFAULT 0.00,
		provider VARCHAR(24) NOT NULL DEFAULT 'shopier',
		status VARCHAR(24) NOT NULL DEFAULT 'paid',
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		INDEX idx_bo_user (username, id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	// 4) Seed editable auto-badges (Admin can customize icon/PNG/color/name/no_bg in /admin!)
	_, _ = db.Exec(`INSERT IGNORE INTO badges (slug, name, description, icon, color, target_type) VALUES
		('zaynora_premium', 'Zaynora Premium', 'ZAYNORA Premium abonesi — ücretsiz kozmetik hakları, 2 sunucu takviyesi ve özel ayrıcalıklar.', 'workspace_premium', '#A855F7', 'user'),
		('server_booster', 'Sunucu Takviyecisi', 'Bir ZAYNORA topluluğunu takviye ile destekleyen üye.', 'bolt', '#EC4899', 'user')`)

	// 5) Seed Store Items (idempotent; preserves any admin edits!)
	seedItems := []model.StoreItem{
		{ID: "premium_monthly", Category: "premium", Name: "Zaynora Premium (Aylık)", Subtitle: "30 Gün", Description: "1 Avatar Süsü + 1 Profil Kart Efekti + 1 İsim Plakası + 2 Sunucu Takviyesi + Zaynora Premium Rozeti.", PriceTL: 49.99, IsActive: true, SortOrder: 1},
		{ID: "premium_quarterly", Category: "premium", Name: "Zaynora Premium (3 Aylık)", Subtitle: "90 Gün · %13 Tasarruf", Description: "3 ay kesintisiz Premium ayrıcalıkları, 2 Sunucu Takviyesi, ücretsiz kozmetik hakları ve Zaynora Premium Rozeti.", PriceTL: 129.99, IsActive: true, SortOrder: 2},
		{ID: "premium_yearly", Category: "premium", Name: "Zaynora Premium (12 Aylık)", Subtitle: "365 Gün · En Avantajlı", Description: "1 tam yıl Premium ayrıcalıkları, 2 Sunucu Takviyesi, ücretsiz kozmetik hakları ve Zaynora Premium Rozeti.", PriceTL: 499.99, IsActive: true, SortOrder: 3},
		{ID: "server_boost", Category: "boost", Name: "Sunucu Takviyesi", Subtitle: "1 Adet Takviye Slotu", Description: "İstediğin sunucunun seviyesini yükselt, emoji/yükleme limitini artır ve 3. Seviyede GUILD TAG aç!", PriceTL: 29.99, IsActive: true, SortOrder: 4},
	}
	for idx, ef := range model.EffectCatalog {
		seedItems = append(seedItems, model.StoreItem{
			ID: ef.ID, Category: ef.Category, Name: ef.Name, Subtitle: ef.Subtitle,
			Description: ef.Description, PriceTL: ef.PriceTL, IsActive: true, SortOrder: 10 + idx,
		})
	}
	for _, it := range seedItems {
		_, _ = db.Exec(`INSERT IGNORE INTO store_items (id, category, name, subtitle, description, price_tl, is_active, sort_order)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			it.ID, it.Category, it.Name, it.Subtitle, it.Description, it.PriceTL, it.IsActive, it.SortOrder)
	}
	// Deactivate the 4 retired card effects cleanly if they existed in DB
	_, _ = db.Exec("DELETE FROM store_items WHERE id IN ('abyssal_biolum','cyber_matrix','royal_gold','ember_rise')")
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v36')")
	migrateV37Features(db)
}

func migrateV37Features(db *sql.DB) {
	if !hasTableColumn(db, "users", "card_bg_color") {
		_, _ = db.Exec("ALTER TABLE users ADD COLUMN card_bg_color VARCHAR(64) NOT NULL DEFAULT ''")
	}
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS community_stickers (
		id INT AUTO_INCREMENT PRIMARY KEY,
		community_id INT NOT NULL,
		name VARCHAR(32) NOT NULL,
		image_url VARCHAR(255) NOT NULL,
		created_by VARCHAR(50) NOT NULL DEFAULT '',
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		UNIQUE KEY uq_comm_sticker (community_id, name),
		INDEX idx_cs_comm (community_id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v37')")
	migrateV38PermsAndIDs(db)
}

func migrateV38PermsAndIDs(db *sql.DB) {
	var c int
	if _ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v38_perms_ids'").Scan(&c); c > 0 {
		return
	}

	// 1) Grant existing @everyone roles Connect + Speak + ScreenShare (leaving MentionEveryone OFF by default)
	defaultVoiceBits := model.PermConnect | model.PermSpeak | model.PermScreenShare
	_, _ = db.Exec("UPDATE community_roles SET permissions = permissions | ? WHERE is_everyone = 1", defaultVoiceBits)

	// 2) Widen public_id and channel_id columns for Discord-style long numeric IDs
	_, _ = db.Exec("ALTER TABLE communities MODIFY COLUMN public_id VARCHAR(24) NOT NULL")
	_, _ = db.Exec("ALTER TABLE community_channels MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT")
	_, _ = db.Exec("ALTER TABLE community_messages MODIFY COLUMN channel_id BIGINT NOT NULL")
	_, _ = db.Exec("ALTER TABLE community_channel_overwrites MODIFY COLUMN channel_id BIGINT NOT NULL")
	_, _ = db.Exec("ALTER TABLE community_channel_user_overwrites MODIFY COLUMN channel_id BIGINT NOT NULL")
	_, _ = db.Exec("ALTER TABLE community_message_reactions MODIFY COLUMN channel_id BIGINT NOT NULL")
	_, _ = db.Exec("ALTER TABLE user_mentions MODIFY COLUMN channel_id BIGINT NOT NULL")
	_, _ = db.Exec("ALTER TABLE communities MODIFY COLUMN welcome_channel_id BIGINT NOT NULL DEFAULT 0")
	_, _ = db.Exec("ALTER TABLE communities MODIFY COLUMN boost_channel_id BIGINT NOT NULL DEFAULT 0")

	// 3) Migrate existing non-numeric community public_ids to 18-digit pure numeric IDs
	type commRow struct {
		id  int
		pub string
	}
	var oldComms []commRow
	if rows, err := db.Query("SELECT id, public_id FROM communities"); err == nil {
		for rows.Next() {
			var r commRow
			if rows.Scan(&r.id, &r.pub) == nil && (!isAllDigits(r.pub) || len(r.pub) < 12) {
				oldComms = append(oldComms, r)
			}
		}
		rows.Close()
	}
	for _, oc := range oldComms {
		newPub := GenerateCommunityPublicID(db)
		if _, err := db.Exec("UPDATE communities SET public_id = ? WHERE id = ?", newPub, oc.id); err == nil {
			_, _ = db.Exec("UPDATE bot_slash_commands SET guild_public_id = ? WHERE guild_public_id = ?", newPub, oc.pub)
			_, _ = db.Exec("UPDATE users SET rail_layout = REPLACE(rail_layout, ?, ?) WHERE rail_layout LIKE ?", `"`+oc.pub+`"`, `"`+newPub+`"`, "%"+oc.pub+"%")
		}
	}

	// 4) Migrate existing short sequential channel IDs (< 10^14) to 15-digit pure numeric IDs
	var oldChIDs []int64
	if rows, err := db.Query("SELECT id FROM community_channels WHERE id < 100000000000000 ORDER BY id ASC"); err == nil {
		for rows.Next() {
			var cid int64
			if rows.Scan(&cid) == nil && cid > 0 {
				oldChIDs = append(oldChIDs, cid)
			}
		}
		rows.Close()
	}
	for _, oldID := range oldChIDs {
		newID := GenerateChannelID(db)
		tx, err := db.Begin()
		if err != nil {
			continue
		}
		if _, err := tx.Exec("UPDATE community_channels SET id = ? WHERE id = ?", newID, oldID); err != nil {
			_ = tx.Rollback()
			continue
		}
		_, _ = tx.Exec("UPDATE community_messages SET channel_id = ? WHERE channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE community_channel_overwrites SET channel_id = ? WHERE channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE community_channel_user_overwrites SET channel_id = ? WHERE channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE community_message_reactions SET channel_id = ? WHERE channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE user_mentions SET channel_id = ? WHERE channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE communities SET welcome_channel_id = ? WHERE welcome_channel_id = ?", newID, oldID)
		_, _ = tx.Exec("UPDATE communities SET boost_channel_id = ? WHERE boost_channel_id = ?", newID, oldID)
		_ = tx.Commit()
	}

	// 5) Ensure any non-numeric user public_ids become numeric too
	type uRow struct {
		id  int
		pub string
	}
	var badUsers []uRow
	if rows, err := db.Query("SELECT id, public_id FROM users"); err == nil {
		for rows.Next() {
			var r uRow
			if rows.Scan(&r.id, &r.pub) == nil && !isAllDigits(r.pub) {
				badUsers = append(badUsers, r)
			}
		}
		rows.Close()
	}
	for _, bu := range badUsers {
		newPub := GenerateUserPublicID(db)
		_, _ = db.Exec("UPDATE users SET public_id = ? WHERE id = ?", newPub, bu.id)
	}

	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v38_perms_ids')")
}
