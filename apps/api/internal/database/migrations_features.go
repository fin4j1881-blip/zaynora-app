package database

import (
	"database/sql"
	"log"

	"wave/internal/model"
)

func migrateV11(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v11'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE badges ADD COLUMN IF NOT EXISTS image_url VARCHAR(255) NOT NULL DEFAULT ''",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(160) NOT NULL DEFAULT ''",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date VARCHAR(20) NOT NULL DEFAULT ''",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS active_nameplate VARCHAR(64) NOT NULL DEFAULT 'none'",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS name_font VARCHAR(48) NOT NULL DEFAULT 'default'",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS name_gradient VARCHAR(48) NOT NULL DEFAULT 'none'",
		"ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_url VARCHAR(255) NOT NULL DEFAULT ''",
		"ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(160) NOT NULL DEFAULT ''",
		"ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_size BIGINT NOT NULL DEFAULT 0",
		"ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_type VARCHAR(80) NOT NULL DEFAULT ''",
		"ALTER TABLE bots ADD COLUMN IF NOT EXISTS redirect_uris TEXT",
		`CREATE TABLE IF NOT EXISTS oauth_codes (
			code VARCHAR(64) PRIMARY KEY,
			bot_public_id VARCHAR(24) NOT NULL,
			username VARCHAR(50) NOT NULL,
			scopes VARCHAR(255) NOT NULL DEFAULT 'identify',
			redirect_uri VARCHAR(512) NOT NULL,
			expires_at DATETIME NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_oc_bot (bot_public_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS oauth_tokens (
			access_token VARCHAR(96) PRIMARY KEY,
			bot_public_id VARCHAR(24) NOT NULL,
			username VARCHAR(50) NOT NULL,
			scopes VARCHAR(255) NOT NULL DEFAULT 'identify',
			expires_at DATETIME NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_ot_user (username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v11 migrasyon hatası:", err)
		}
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v11')")
}

func migrateV12(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v12'").Scan(&c)
	if c > 0 {
		return
	}
	_, _ = db.Exec("DELETE FROM room_messages WHERE room_id IN (SELECT id FROM rooms)")
	_, _ = db.Exec("DELETE FROM room_queue WHERE room_id IN (SELECT id FROM rooms)")
	_, _ = db.Exec("DELETE FROM room_kicks WHERE room_id IN (SELECT id FROM rooms)")
	_, _ = db.Exec("DELETE FROM rooms")
	_, _ = db.Exec("UPDATE users SET current_room_id = 0")
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v12')")
}

func migrateV13(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v13'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_enabled TINYINT(1) NOT NULL DEFAULT 1",
		"ALTER TABLE community_messages ADD COLUMN IF NOT EXISTS components_json TEXT",
		`CREATE TABLE IF NOT EXISTS bot_slash_commands (
			id INT AUTO_INCREMENT PRIMARY KEY,
			bot_public_id VARCHAR(24) NOT NULL,
			bot_username VARCHAR(50) NOT NULL,
			name VARCHAR(32) NOT NULL,
			description VARCHAR(120) NOT NULL DEFAULT '',
			options_json TEXT,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			UNIQUE KEY uniq_bot_cmd (bot_public_id, name),
			INDEX idx_bsc_bot (bot_username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS user_mentions (
			id INT AUTO_INCREMENT PRIMARY KEY,
			username VARCHAR(50) NOT NULL,
			community_id INT NOT NULL,
			channel_id INT NOT NULL,
			message_id INT NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_um_user_comm (username, community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_mutes (
			username VARCHAR(50) NOT NULL,
			community_id INT NOT NULL,
			PRIMARY KEY (username, community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v13 migrasyon hatası:", err)
		}
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v13')")
}

func migrateV14(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v14'").Scan(&c)
	if c > 0 {
		return
	}
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS community_category_overwrites (
		category_id INT NOT NULL,
		role_id INT NOT NULL,
		allow_bits BIGINT NOT NULL DEFAULT 0,
		deny_bits BIGINT NOT NULL DEFAULT 0,
		PRIMARY KEY (category_id, role_id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v14')")
}

func migrateV15(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v15'").Scan(&c)
	if c > 0 {
		return
	}
	alters := []string{
		"ALTER TABLE users ADD COLUMN custom_status VARCHAR(120) NOT NULL DEFAULT ''",
		"ALTER TABLE users ADD COLUMN custom_status_expires_at DATETIME NULL",
		"ALTER TABLE community_members ADD COLUMN nickname VARCHAR(40) NOT NULL DEFAULT ''",
		"ALTER TABLE bots ADD COLUMN is_verified TINYINT(1) NOT NULL DEFAULT 0",
		"CREATE INDEX idx_messages_pair_id ON messages (sender, receiver, id)",
		"CREATE INDEX idx_cmsg_ch_id ON community_messages (channel_id, id)",
		"CREATE INDEX idx_mentions_user_comm ON user_mentions (username, community_id)",
	}
	for _, q := range alters {
		_, _ = db.Exec(q)
	}
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS bot_verification_requests (
		id INT AUTO_INCREMENT PRIMARY KEY,
		bot_public_id VARCHAR(32) NOT NULL,
		bot_username VARCHAR(64) NOT NULL,
		owner_username VARCHAR(64) NOT NULL,
		commands_summary TEXT NOT NULL,
		target_audience TEXT NOT NULL,
		purpose TEXT NOT NULL,
		agreed_terms TINYINT(1) NOT NULL DEFAULT 1,
		status VARCHAR(24) NOT NULL DEFAULT 'pending',
		admin_note VARCHAR(300) NOT NULL DEFAULT '',
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		reviewed_at DATETIME NULL,
		INDEX idx_bvr_bot (bot_public_id),
		INDEX idx_bvr_status (status)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`INSERT IGNORE INTO badges (slug, name, description, icon, color, target_type)
		VALUES ('verified_bot', 'Onaylı Bot', 'ZAYNORA tarafından güvenlik incelemesinden geçip doğrulanan resmi bot.', 'verified', '#5865F2', 'bot')`)

	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v15')")
}

func migrateV16(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v16'").Scan(&c)
	if c > 0 {
		return
	}
	alters := []string{
		"ALTER TABLE community_messages ADD COLUMN embeds_json TEXT",
		"ALTER TABLE messages ADD COLUMN embeds_json TEXT",
	}
	for _, q := range alters {
		_, _ = db.Exec(q)
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v16')")
}

func migrateV25(db *sql.DB) {
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS community_message_reactions (
		id INT AUTO_INCREMENT PRIMARY KEY,
		message_id INT NOT NULL,
		community_id INT NOT NULL,
		channel_id INT NOT NULL,
		emoji VARCHAR(180) NOT NULL,
		username VARCHAR(64) NOT NULL,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		UNIQUE KEY uniq_cmr_msg_emoji_user (message_id, emoji, username),
		INDEX idx_cmr_msg (message_id),
		INDEX idx_cmr_comm (community_id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS community_channel_user_overwrites (
		channel_id INT NOT NULL,
		username VARCHAR(64) NOT NULL,
		allow_bits BIGINT NOT NULL DEFAULT 0,
		deny_bits BIGINT NOT NULL DEFAULT 0,
		PRIMARY KEY (channel_id, username)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS community_category_user_overwrites (
		category_id INT NOT NULL,
		username VARCHAR(64) NOT NULL,
		allow_bits BIGINT NOT NULL DEFAULT 0,
		deny_bits BIGINT NOT NULL DEFAULT 0,
		PRIMARY KEY (category_id, username)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v25'").Scan(&c)
	if c == 0 {
		_, _ = db.Exec("UPDATE community_roles SET permissions = permissions | ? WHERE is_everyone = 1", model.PermAddReactions)
		_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v25')")
	}
}

func migrateV27(db *sql.DB) {
	// CRITICAL: utf8mb4_bin prevents MariaDB utf8mb4_unicode_ci from treating all 4-byte emojis as identical!
	_, _ = db.Exec("ALTER TABLE community_message_reactions MODIFY emoji VARCHAR(180) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL")

	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v27'").Scan(&c)
	if c == 0 {
		alters := []string{
			"ALTER TABLE community_messages ADD COLUMN reply_to_id INT NOT NULL DEFAULT 0",
			"ALTER TABLE community_messages ADD COLUMN edited_at DATETIME NULL",
			"ALTER TABLE messages ADD COLUMN reply_to_id INT NOT NULL DEFAULT 0",
			"ALTER TABLE messages ADD COLUMN edited_at DATETIME NULL",
			"UPDATE bots SET is_public = 1 WHERE is_verified = 1",
		}
		for _, q := range alters {
			_, _ = db.Exec(q)
		}
		_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v27')")
	}
}
