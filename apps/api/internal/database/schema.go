package database

import (
	"database/sql"
	"log"
	"strings"
)

// Migrate applies the schema upgrades and startup data updates in order.
func Migrate(db *sql.DB) {
	initDatabase(db)
	migrateV25(db)
	migrateV27(db)
	migrateV32Indexes(db)
	migrateV33BotPlatform(db)
	migrateV34AdminAndStatus(db)
	migrateV36PremiumAndGuildTags(db)
	migrateV44Social(db)
	migrateV45Payments(db)
}

func initDatabase(db *sql.DB) {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS schema_meta (
		version VARCHAR(40) PRIMARY KEY,
		applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
	if err != nil {
		log.Fatal("schema_meta oluşturulamadı:", err)
	}

	var countV2 int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v2'").Scan(&countV2)
	if countV2 == 0 {
		creates := []string{
			`CREATE TABLE IF NOT EXISTS users (
				id INT AUTO_INCREMENT PRIMARY KEY,
				username VARCHAR(50) NOT NULL UNIQUE,
				display_name VARCHAR(80) NOT NULL,
				password_hash VARCHAR(255) NOT NULL,
				bio VARCHAR(220) DEFAULT 'Müzik ve video keşfinde.',
				avatar_url VARCHAR(255) DEFAULT '',
				avatar_color VARCHAR(20) DEFAULT '#5B76E8',
				banner_url VARCHAR(255) DEFAULT '',
				accent_color VARCHAR(20) DEFAULT '#5B76E8',
				status VARCHAR(24) DEFAULT 'offline',
				preferred_status VARCHAR(24) DEFAULT 'online',
				credits INT DEFAULT 500,
				last_daily_bonus DATETIME NULL,
				active_effect VARCHAR(50) DEFAULT 'none',
				owned_effects TEXT,
				media_id VARCHAR(32) DEFAULT '',
				media_title VARCHAR(200) DEFAULT '',
				media_author VARCHAR(140) DEFAULT '',
				media_thumb VARCHAR(255) DEFAULT '',
				media_duration VARCHAR(20) DEFAULT '',
				media_started_at BIGINT DEFAULT 0,
				current_room_id INT DEFAULT 0,
				updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS sessions (
				token VARCHAR(64) PRIMARY KEY,
				username VARCHAR(50) NOT NULL,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				INDEX idx_sessions_user (username)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS messages (
				id INT AUTO_INCREMENT PRIMARY KEY,
				sender VARCHAR(50) NOT NULL,
				receiver VARCHAR(50) NOT NULL,
				content TEXT NOT NULL,
				media_id VARCHAR(32) DEFAULT '',
				media_title VARCHAR(200) DEFAULT '',
				media_author VARCHAR(140) DEFAULT '',
				media_thumb VARCHAR(255) DEFAULT '',
				is_read TINYINT(1) DEFAULT 0,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				INDEX idx_msg_pair (sender, receiver)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS rooms (
				id INT AUTO_INCREMENT PRIMARY KEY,
				title VARCHAR(120) NOT NULL,
				description VARCHAR(240) DEFAULT '',
				category VARCHAR(40) DEFAULT 'Müzik',
				host_username VARCHAR(50) NOT NULL,
				media_id VARCHAR(32) NOT NULL,
				media_title VARCHAR(200) NOT NULL,
				media_author VARCHAR(140) DEFAULT '',
				media_thumb VARCHAR(255) NOT NULL,
				media_started_at BIGINT DEFAULT 0,
				is_paused TINYINT(1) DEFAULT 0,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS room_messages (
				id INT AUTO_INCREMENT PRIMARY KEY,
				room_id INT NOT NULL,
				sender VARCHAR(50) NOT NULL,
				content TEXT NOT NULL,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				INDEX idx_rm_room (room_id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS room_queue (
				id INT AUTO_INCREMENT PRIMARY KEY,
				room_id INT NOT NULL,
				added_by VARCHAR(50) NOT NULL,
				media_id VARCHAR(32) NOT NULL,
				media_title VARCHAR(200) NOT NULL,
				media_author VARCHAR(140) DEFAULT '',
				media_thumb VARCHAR(255) NOT NULL,
				media_duration VARCHAR(20) DEFAULT '',
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				INDEX idx_rq_room (room_id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
			`CREATE TABLE IF NOT EXISTS credit_logs (
				id INT AUTO_INCREMENT PRIMARY KEY,
				username VARCHAR(50) NOT NULL,
				amount INT NOT NULL,
				reason VARCHAR(140) NOT NULL,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				INDEX idx_cl_user (username)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		}
		for _, stmt := range creates {
			if _, err := db.Exec(stmt); err != nil {
				log.Fatal("Tablo oluşturulamadı:", err)
			}
		}
		seedDemoData(db)
		_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v2')")
	}

	migrateV3(db)
	migrateV4(db)
	migrateV5(db)
	migrateV6(db)
	migrateV7(db)
	migrateV8(db)
	migrateV9(db)
	migrateV10(db)
	migrateV11(db)
	migrateV12(db)
	migrateV13(db)
	migrateV14(db)
	migrateV15(db)
	migrateV16(db)

	_, _ = db.Exec("UPDATE users SET status = 'offline', current_room_id = 0 WHERE username NOT IN ('deniz','melis','kaan')")
	_, _ = db.Exec("DELETE FROM rooms WHERE id NOT IN (SELECT DISTINCT current_room_id FROM users WHERE current_room_id > 0)")
}

func migrateV3(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v3'").Scan(&c)
	if c > 0 {
		return
	}
	alters := []string{
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id VARCHAR(20) DEFAULT ''",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS dm_privacy VARCHAR(24) DEFAULT 'everyone'",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS share_activity TINYINT(1) DEFAULT 1",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS auto_open_video TINYINT(1) DEFAULT 0",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS media_duration_sec INT DEFAULT 0",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS media_position_sec INT DEFAULT 0",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS media_is_paused TINYINT(1) DEFAULT 0",
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS media_started_at_ms BIGINT DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS friendships (
			id INT AUTO_INCREMENT PRIMARY KEY, requester VARCHAR(50) NOT NULL, addressee VARCHAR(50) NOT NULL,
			status VARCHAR(16) NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			UNIQUE KEY uq_friend_pair (requester, addressee), INDEX idx_fr_addressee (addressee)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS user_blocks (
			blocker VARCHAR(50) NOT NULL, blocked VARCHAR(50) NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (blocker, blocked)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range alters {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v3 migrasyon hatası:", err)
		}
	}
	rows, err := db.Query("SELECT id, public_id, media_started_at FROM users")
	if err == nil {
		type rec struct {
			id int
			p  string
			s  int64
		}
		var recs []rec
		for rows.Next() {
			var r rec
			if rows.Scan(&r.id, &r.p, &r.s) == nil {
				recs = append(recs, r)
			}
		}
		rows.Close()
		for _, r := range recs {
			pub := strings.TrimSpace(r.p)
			if pub == "" {
				pub = GenerateUserPublicID(db)
			}
			_, _ = db.Exec("UPDATE users SET public_id=?, media_started_at_ms=? WHERE id=?", pub, r.s*1000, r.id)
		}
	}
	var idxCount int
	_ = db.QueryRow("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_public_id'").Scan(&idxCount)
	if idxCount == 0 {
		_, _ = db.Exec("ALTER TABLE users ADD UNIQUE INDEX uq_users_public_id (public_id)")
	}
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v3')")
}

func migrateV4(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v4'").Scan(&c)
	if c > 0 {
		return
	}
	stmts := []string{
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS active_avatar_decor VARCHAR(50) DEFAULT 'none'",
		"ALTER TABLE messages ADD COLUMN IF NOT EXISTS gif_url VARCHAR(500) DEFAULT ''",
		"ALTER TABLE room_messages ADD COLUMN IF NOT EXISTS gif_url VARCHAR(500) DEFAULT ''",
		"ALTER TABLE rooms ADD COLUMN IF NOT EXISTS max_listeners INT DEFAULT 0",
		"ALTER TABLE rooms ADD COLUMN IF NOT EXISTS room_mode VARCHAR(16) DEFAULT 'music'",
		`CREATE TABLE IF NOT EXISTS room_kicks (
			room_id INT NOT NULL, username VARCHAR(50) NOT NULL,
			kicked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (room_id, username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v4 migrasyon hatası:", err)
		}
	}
	_, _ = db.Exec(`UPDATE users SET active_avatar_decor = active_effect, active_effect = 'none'
		WHERE active_effect IN ('studio_headphones','golden_crown','vinyl_aura','orbit_halo')`)
	_, _ = db.Exec(`UPDATE rooms SET room_mode = 'video' WHERE category = 'Video İzleme'`)
	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v4')")
}

func migrateV5(db *sql.DB) {
	var c int
	_ = db.QueryRow("SELECT COUNT(*) FROM schema_meta WHERE version = 'zaynora_v5'").Scan(&c)
	if c > 0 {
		return
	}
	tables := []string{
		`CREATE TABLE IF NOT EXISTS playlists (
			id INT AUTO_INCREMENT PRIMARY KEY,
			public_id VARCHAR(20) NOT NULL UNIQUE,
			owner_username VARCHAR(50) NOT NULL,
			title VARCHAR(120) NOT NULL,
			description VARCHAR(240) DEFAULT '',
			cover_url VARCHAR(255) DEFAULT '',
			is_public TINYINT(1) DEFAULT 1,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_pl_owner (owner_username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS playlist_tracks (
			id INT AUTO_INCREMENT PRIMARY KEY,
			playlist_id INT NOT NULL,
			position INT DEFAULT 0,
			media_id VARCHAR(32) NOT NULL,
			media_title VARCHAR(200) NOT NULL,
			media_author VARCHAR(140) DEFAULT '',
			media_thumb VARCHAR(255) NOT NULL,
			media_duration VARCHAR(20) DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_pt_pl (playlist_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS saved_playlists (
			username VARCHAR(50) NOT NULL,
			playlist_id INT NOT NULL,
			saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (username, playlist_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS communities (
			id INT AUTO_INCREMENT PRIMARY KEY,
			public_id VARCHAR(20) NOT NULL UNIQUE,
			invite_code VARCHAR(20) NOT NULL UNIQUE,
			name VARCHAR(100) NOT NULL,
			description VARCHAR(260) DEFAULT '',
			icon_color VARCHAR(20) DEFAULT '#5B76E8',
			icon_url VARCHAR(255) DEFAULT '',
			banner_url VARCHAR(255) DEFAULT '',
			owner_username VARCHAR(50) NOT NULL,
			is_public TINYINT(1) DEFAULT 1,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_members (
			community_id INT NOT NULL,
			username VARCHAR(50) NOT NULL,
			role VARCHAR(16) DEFAULT 'member',
			joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (community_id, username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_bans (
			community_id INT NOT NULL,
			username VARCHAR(50) NOT NULL,
			reason VARCHAR(200) DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (community_id, username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_channels (
			id INT AUTO_INCREMENT PRIMARY KEY,
			community_id INT NOT NULL,
			name VARCHAR(80) NOT NULL,
			kind VARCHAR(16) NOT NULL DEFAULT 'text',
			INDEX idx_cc_comm (community_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
		`CREATE TABLE IF NOT EXISTS community_messages (
			id INT AUTO_INCREMENT PRIMARY KEY,
			channel_id INT NOT NULL,
			community_id INT NOT NULL,
			sender VARCHAR(50) NOT NULL,
			content TEXT NOT NULL,
			gif_url VARCHAR(500) DEFAULT '',
			media_id VARCHAR(32) DEFAULT '',
			media_title VARCHAR(200) DEFAULT '',
			media_thumb VARCHAR(255) DEFAULT '',
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			INDEX idx_cm_ch (channel_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}
	for _, s := range tables {
		if _, err := db.Exec(s); err != nil {
			log.Fatal("v5 migrasyon hatası:", err)
		}
	}

	// Seed 1 showcase public playlist and 1 public community cleanly
	_, _ = db.Exec(`INSERT IGNORE INTO playlists (id, public_id, owner_username, title, description, cover_url, is_public)
		VALUES (1, 'PL-ZAYNORA01', 'kaan', 'Gece Odak Seçkisi', 'Kodlama ve derin çalışma için seçilen lo-fi & synth parçalar.', 'https://i.ytimg.com/vi/n61ULEU7CO0/hqdefault.jpg', 1)`)
	_, _ = db.Exec(`INSERT IGNORE INTO playlist_tracks (id, playlist_id, position, media_id, media_title, media_author, media_thumb, media_duration) VALUES
		(1, 1, 0, 'n61ULEU7CO0', 'Best of lofi hip hop 2021 ✨ [beats to relax/study to]', 'Lofi Girl', 'https://i.ytimg.com/vi/n61ULEU7CO0/hqdefault.jpg', '1:04:12'),
		(2, 1, 1, '4xDzrJKXOOY', 'synthwave radio 🌌 beats to chill/game to', 'Lofi Girl', 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg', 'CANLI'),
		(3, 1, 2, 'lTRiuFIWV54', '1 A.M Study Session 📚 [lofi hip hop]', 'Lofi Girl', 'https://i.ytimg.com/vi/lTRiuFIWV54/hqdefault.jpg', '1:01:14')`)

	_, _ = db.Exec(`INSERT IGNORE INTO communities (id, public_id, invite_code, name, description, icon_color, owner_username, is_public)
		VALUES (1, 'CMP-ZAYNORA', 'ZAYNORA26', 'ZAYNORA Merkez', 'Müzik keşfi, sohbet ve düşük gecikmeli sesli buluşma alanı.', '#5B76E8', 'deniz', 1)`)
	_, _ = db.Exec(`INSERT IGNORE INTO community_members (community_id, username, role) VALUES
		(1, 'deniz', 'owner'), (1, 'kaan', 'member'), (1, 'melis', 'member'), (1, 'emir', 'member')`)
	_, _ = db.Exec(`INSERT IGNORE INTO community_channels (id, community_id, name, kind) VALUES
		(1, 1, 'Genel Sohbet', 'text'), (2, 1, 'Müzik Paylaşımı', 'text'), (3, 1, 'Sesli Salon', 'voice')`)
	_, _ = db.Exec(`INSERT IGNORE INTO community_messages (id, channel_id, community_id, sender, content)
		VALUES (1, 1, 1, 'deniz', 'ZAYNORA Merkez topluluğuna hoş geldiniz! Sesli salondan tek tıkla konuşmaya katılabilirsiniz.')`)

	_, _ = db.Exec("INSERT IGNORE INTO schema_meta (version) VALUES ('zaynora_v5')")
}
