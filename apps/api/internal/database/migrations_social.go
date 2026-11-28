package database

import "database/sql"

// migrateV44Social adds queue voting, listening history and the daily effect chest.
func migrateV44Social(db *sql.DB) {
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS room_queue_votes (
		queue_id INT NOT NULL,
		room_id INT NOT NULL,
		username VARCHAR(50) NOT NULL,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		PRIMARY KEY (queue_id, username),
		INDEX idx_rqv_room (room_id)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS listen_history (
		id BIGINT AUTO_INCREMENT PRIMARY KEY,
		username VARCHAR(50) NOT NULL,
		media_id VARCHAR(255) NOT NULL,
		media_title VARCHAR(255) NOT NULL DEFAULT '',
		media_author VARCHAR(255) NOT NULL DEFAULT '',
		media_thumb VARCHAR(512) NOT NULL DEFAULT '',
		listened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		INDEX idx_lh_user_time (username, listened_at)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)

	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS daily_effect_chest (
		username VARCHAR(50) NOT NULL PRIMARY KEY,
		last_open_date DATE NOT NULL,
		effect_id VARCHAR(64) NOT NULL DEFAULT '',
		category VARCHAR(16) NOT NULL DEFAULT '',
		previous_value VARCHAR(64) NOT NULL DEFAULT 'none',
		expires_at DATETIME NOT NULL,
		restored TINYINT(1) NOT NULL DEFAULT 0,
		INDEX idx_dec_expiry (restored, expires_at)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
}

// migrateV45Payments adds operator-editable platform settings (payment methods, credit rate).
func migrateV45Payments(db *sql.DB) {
	_, _ = db.Exec(`CREATE TABLE IF NOT EXISTS platform_settings (
		k VARCHAR(64) NOT NULL PRIMARY KEY,
		v VARCHAR(255) NOT NULL DEFAULT '',
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
}
