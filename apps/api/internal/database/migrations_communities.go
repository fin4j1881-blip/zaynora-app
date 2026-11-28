package database

import (
	"database/sql"
	"log"
	"strings"

	"wave/internal/model"
	"wave/internal/textutil"
)

func migrateV6(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v6'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS is_bot TINYINT(1) NOT NULL DEFAULT 0",
		"ALTER TABLE community_channels ADD COLUMN IF NOT EXISTS category_id INT NOT NULL DEFAULT 0",
		"ALTER TABLE community_channels ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS community_categories (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			name VARCHAR(80) NOT NULL,
			position INT NOT NULL DEFAULT 0,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_ccat_comm (community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_roles (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			name VARCHAR(64) NOT NULL,
			color VARCHAR(20) DEFAULT '#94A3B8',
			hoist TINYINT(1) NOT NULL DEFAULT 0,
			position INT NOT NULL DEFAULT 0,
			permissions BIGINT NOT NULL DEFAULT 3,
			is_everyone TINYINT(1) NOT NULL DEFAULT 0,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_cr_comm (community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_member_roles (
			community_id INT NOT NULL,
			username VARCHAR(50) NOT NULL,
			role_id INT NOT NULL,
			PRIMARY KEY (community_id, username, role_id),
			INDEX idx_cmr_role (role_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_channel_overwrites (
			channel_id INT NOT NULL,
			role_id INT NOT NULL,
			allow_bits BIGINT NOT NULL DEFAULT 0,
			deny_bits BIGINT NOT NULL DEFAULT 0,
			PRIMARY KEY (channel_id, role_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS bots (
			id INT AUTO_INCREMENT PRIMARY KEY,
			public_id VARCHAR(24) NOT NULL UNIQUE,
			bot_username VARCHAR(50) NOT NULL UNIQUE,
			owner_username VARCHAR(50) NOT NULL,
			token_hash VARCHAR(64) NOT NULL UNIQUE,
			token_prefix VARCHAR(24) DEFAULT '',
			is_public TINYINT(1) NOT NULL DEFAULT 1,
			default_permissions BIGINT NOT NULL DEFAULT 3,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_bots_owner (owner_username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v6 migrasyon hatası:", err)
		}
	}
	if rows, err := db.Query("SELECT id FROM communities"); err == nil {
		var commIDs []int
		for rows.Next() {
			var cid int
			if rows.Scan(&cid) == nil {
				commIDs = append(commIDs, cid)
			}
		}
		rows.Close()
		for _, cid := range commIDs {
			var evCnt int
			if db.QueryRow("SELECT COUNT(*) FROM community_roles WHERE community_id = ? AND is_everyone = 1", cid).Scan(&evCnt) == nil && evCnt == 0 {
				_, _ = db.Exec("INSERT INTO community_roles (community_id, name, color, hoist, position, permissions, is_everyone) VALUES (?, '@everyone', '#94A3B8', 0, 0, ?, 1)", cid, model.PermViewChannels|model.PermSendMessages)
			}
		}
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v6')")
}

func migrateV7(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v7'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS bot_slug VARCHAR(48) NOT NULL DEFAULT ''",
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS discriminator VARCHAR(4) NOT NULL DEFAULT ''",
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS short_description VARCHAR(180) NOT NULL DEFAULT ''",
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS long_description TEXT",
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS tags VARCHAR(255) NOT NULL DEFAULT ''",
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v7 migrasyon hatası:", err)
		}
	}
	if rows, err := db.Query(`SELECT b.id, b.bot_username, COALESCE(u.display_name, b.bot_username), COALESCE(u.bio, ''),
		b.short_description, COALESCE(b.long_description, '')
		FROM bots b LEFT JOIN users u ON u.username = b.bot_username`); err == nil {
		type botRow struct {
			id                        int
			uname, dname, bio, sD, lD string
		}
		var list []botRow
		for rows.Next() {
			var r botRow
			if rows.Scan(&r.id, &r.uname, &r.dname, &r.bio, &r.sD, &r.lD) == nil {
				list = append(list, r)
			}
		}
		rows.Close()
		for _, r := range list {
			slug := model.SlugifyBotName(r.dname)
			if slug == "" {
				slug = model.SlugifyBotName(r.uname)
			}
			disc := GenerateBotDiscriminator(db, slug)
			shortD := strings.TrimSpace(r.sD)
			if shortD == "" {
				shortD = textutil.TruncateRunes(strings.TrimSpace(r.bio), 140)
			}
			longD := strings.TrimSpace(r.lD)
			if longD == "" {
				longD = strings.TrimSpace(r.bio)
			}
			_, _ = db.Exec(`UPDATE bots SET bot_slug = ?, discriminator = ?, short_description = ?, long_description = ? WHERE id = ?`,
				slug, disc, shortD, longD, r.id)
		}
	}
	var idxCnt int
	_ = db.QueryRow("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bots' AND INDEX_NAME = 'uq_bots_slug_disc'").Scan(&idxCnt)
	if idxCnt == 0 {
		_, _ = db.Exec("ALTER TABLE bots ADD UNIQUE INDEX uq_bots_slug_disc (bot_slug, discriminator)")
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v7')")
}

func migrateV8(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v8'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS rail_layout TEXT",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS boost_count INT NOT NULL DEFAULT 0",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS show_boost_bar TINYINT(1) NOT NULL DEFAULT 1",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS welcome_channel_id INT NOT NULL DEFAULT 0",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS boost_channel_id INT NOT NULL DEFAULT 0",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS discover_status VARCHAR(20) NOT NULL DEFAULT 'none'",
		"ALTER TABLE communities ADD COLUMN IF NOT EXISTS discover_category VARCHAR(48) NOT NULL DEFAULT ''",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS attachment_url VARCHAR(500) NOT NULL DEFAULT ''",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(200) NOT NULL DEFAULT ''",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS attachment_size BIGINT NOT NULL DEFAULT 0",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS attachment_type VARCHAR(100) NOT NULL DEFAULT ''",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS is_system TINYINT(1) NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS community_boosts (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			username VARCHAR(50) NOT NULL,
			amount INT NOT NULL DEFAULT 1,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_cb_comm (community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_emojis (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			name VARCHAR(32) NOT NULL,
			image_url VARCHAR(500) NOT NULL,
			created_by VARCHAR(50) NOT NULL DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			UNIQUE KEY uq_ce (community_id, name),
			INDEX idx_ce_comm (community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_audit_logs (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			actor_username VARCHAR(50) NOT NULL,
			action VARCHAR(48) NOT NULL,
			target VARCHAR(120) NOT NULL DEFAULT '',
			reason VARCHAR(260) NOT NULL DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_cal_comm (community_id, id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS badges (
			id INT AUTO_INCREMENT PRIMARY KEY,
			slug VARCHAR(48) NOT NULL UNIQUE,
			name VARCHAR(64) NOT NULL,
			description VARCHAR(200) NOT NULL DEFAULT '',
			icon VARCHAR(48) NOT NULL DEFAULT 'verified',
			color VARCHAR(20) NOT NULL DEFAULT '#7C9BFF',
			target_type VARCHAR(16) NOT NULL DEFAULT 'user',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS user_badges (
			username VARCHAR(50) NOT NULL,
			badge_id INT NOT NULL,
			granted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (username, badge_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_badges (
			community_id INT NOT NULL,
			badge_id INT NOT NULL,
			granted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (community_id, badge_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_discover_apps (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL UNIQUE,
			category VARCHAR(48) NOT NULL DEFAULT 'Genel',
			summary VARCHAR(240) NOT NULL DEFAULT '',
			reason TEXT,
			status VARCHAR(20) NOT NULL DEFAULT 'pending',
			admin_note VARCHAR(240) NOT NULL DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			reviewed_at TIMESTAMP NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v8 migrasyon hatası:", err)
		}
	}
	_, _ = db.Exec(`INSERT IGNORE INTO badges (slug, name, description, icon, color, target_type) VALUES
		('founder', 'Kurucu', 'ZAYNORA platformunun kurucu ekibinden.', 'crown', '#F59E0B', 'user'),
		('developer', 'Geliştirici', 'ZAYNORA bot ve API geliştiricisi.', 'code', '#7C9BFF', 'user'),
		('supporter', 'Erken Destekçi', 'ZAYNORA erken dönem topluluk destekçisi.', 'favorite', '#EC4899', 'user'),
		('booster', 'Sunucu Takviyecisi', 'Bir topluluğa kredi ile takviye yaptı.', 'bolt', '#A855F7', 'user'),
		('verified', 'Doğrulanmış Topluluk', 'ZAYNORA yönetimi tarafından doğrulanmış topluluk.', 'verified', '#22C55E', 'community'),
		('discover_partner', 'Keşfet Partneri', 'Topluluk Keşfet dizininde onaylı sunucu.', 'explore', '#7C9BFF', 'community')`)
	_, _ = db.Exec("UPDATE communities SET discover_status = 'approved', discover_category = 'Müzik & Sohbet' WHERE id = 1")
	_, _ = db.Exec("UPDATE community_roles SET permissions = permissions | ? WHERE is_everyone = 1", model.PermAttachFiles)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v8')")
}

func migrateV9(db *sql.DB) {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS user_boosts (
		id INT AUTO_INCREMENT PRIMARY KEY,
		username VARCHAR(50) NOT NULL,
		community_id INT NOT NULL DEFAULT 0,
		purchased_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		last_moved_at TIMESTAMP NULL DEFAULT NULL,
		INDEX idx_ub_user (username),
		INDEX idx_ub_comm (community_id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	if err != nil {
		log.Fatal("v9 migrasyon hatası:", err)
	}

	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v9'").Scan(&c)
	if c > 0 {
		return
	}

	type oldBoost struct {
		commID int
		uname  string
		amt    int
	}
	var legacy []oldBoost
	if rows, qErr := db.Query("SELECT community_id, username, amount FROM community_boosts"); qErr == nil {
		for rows.Next() {
			var ob oldBoost
			if rows.Scan(&ob.commID, &ob.uname, &ob.amt) == nil && ob.amt > 0 {
				legacy = append(legacy, ob)
			}
		}
		rows.Close()
	}
	for _, ob := range legacy {
		for i := 0; i < ob.amt; i++ {
			_, _ = db.Exec("INSERT INTO user_boosts (username, community_id, last_moved_at) VALUES (?, ?, NULL)", ob.uname, ob.commID)
		}
	}

	_, _ = db.Exec(`INSERT IGNORE INTO badges (slug, name, description, icon, color, target_type) VALUES
		('verified_bot', 'Onaylı Bot', 'ZAYNORA tarafından doğrulanan resmi topluluk botu.', 'verified', '#7C9BFF', 'bot'),
		('music_bot', 'Müzik & Ses Botu', 'Sesli kanallarda müzik çalan veya ses yayını yapan bot.', 'music_note', '#A855F7', 'bot')`)
	_, _ = db.Exec("UPDATE badges SET name = 'Keşfette Listeleniyor', description = 'Keşfet dizininde onaylı topluluk' WHERE slug = 'discover_partner'")
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v9')")
}

func migrateV10(db *sql.DB) {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS dm_threads (
		owner_username VARCHAR(50) NOT NULL,
		peer_username VARCHAR(50) NOT NULL,
		hidden TINYINT(1) NOT NULL DEFAULT 0,
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
		PRIMARY KEY (owner_username, peer_username),
		INDEX idx_dmt_owner (owner_username, hidden, updated_at)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	if err != nil {
		log.Fatal("v10 migrasyon hatası:", err)
	}

	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v10'").Scan(&c)
	if c > 0 {
		return
	}
	_, _ = db.Exec(`INSERT IGNORE INTO dm_threads (owner_username, peer_username, hidden, updated_at)
		SELECT m.sender, m.receiver, 0, MAX(m.created_at) FROM messages m
		JOIN users u1 ON u1.username = m.sender AND COALESCE(u1.is_bot, 0) = 0
		JOIN users u2 ON u2.username = m.receiver AND COALESCE(u2.is_bot, 0) = 0
		WHERE m.sender <> m.receiver
		GROUP BY m.sender, m.receiver`)
	_, _ = db.Exec(`INSERT IGNORE INTO dm_threads (owner_username, peer_username, hidden, updated_at)
		SELECT m.receiver, m.sender, 0, MAX(m.created_at) FROM messages m
		JOIN users u1 ON u1.username = m.sender AND COALESCE(u1.is_bot, 0) = 0
		JOIN users u2 ON u2.username = m.receiver AND COALESCE(u2.is_bot, 0) = 0
		WHERE m.sender <> m.receiver
		GROUP BY m.receiver, m.sender`)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v10')")
}
