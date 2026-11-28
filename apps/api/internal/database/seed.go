package database

import (
	"database/sql"
	"time"

	"wave/internal/credentials"
)

func seedDemoData(db *sql.DB) {
	nowUnix := time.Now().Unix()
	pwHash := credentials.HashPassword("123456")

	type seedUser struct {
		username, display, bio, avColor, accent, status, activeEff, owned, mid, mtitle, mauthor, mthumb, mdur string
		credits, roomID                                                                                       int
	}
	seedUsers := []seedUser{
		{"deniz", "Deniz Aras", "Synthwave koleksiyoneri ve gece sürüşü küratörü.", "#5B76E8", "#5B76E8", "online", "clash_blades", "clash_blades,studio_headphones", "4xDzrJKXOOY", "synthwave radio 🌌 beats to chill/game to", "Lofi Girl", "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg", "CANLI", 950, 2},
		{"melis", "Melis Kaya", "Akustik seanslar, indie sahne ve kahve eşliğinde müzik.", "#C87D55", "#D97757", "dnd", "sakura_storm", "sakura_storm,golden_crown", "jEVn9SnY0yQ", "Mabel Matiz - Dağılıyorum Olaysız", "mabelmatiz", "https://i.ytimg.com/vi/jEVn9SnY0yQ/hqdefault.jpg", "4:38", 720, 3},
		{"kaan", "Kaan Demir", "Yazılım geliştirici · Lo-Fi eşliğinde odak seansları.", "#3B9C88", "#3B9C88", "online", "thunder_strike", "thunder_strike,vinyl_aura", "n61ULEU7CO0", "Best of lofi hip hop 2021 ✨ [beats to relax/study to]", "Lofi Girl", "https://i.ytimg.com/vi/n61ULEU7CO0/hqdefault.jpg", "1:04:12", 1240, 1},
		{"selin", "Selin Aksoy", "Film müzikleri ve ambient ses manzaraları.", "#9B6FD6", "#9B6FD6", "offline", "none", "golden_crown", "lTRiuFIWV54", "1 A.M Study Session 📚 [lofi hip hop]", "Lofi Girl", "https://i.ytimg.com/vi/lTRiuFIWV54/hqdefault.jpg", "1:01:14", 580, 0},
		{"emir", "Emir Tunç", "Yeni çıkan klipler ve canlı performanslar.", "#4A90B8", "#4A90B8", "online", "none", "studio_headphones", "ptU5VXXHA90", "Mabel Matiz - Karakol", "mabelmatiz", "https://i.ytimg.com/vi/ptU5VXXHA90/hqdefault.jpg", "4:35", 610, 1},
	}
	for _, u := range seedUsers {
		_, _ = db.Exec(`INSERT IGNORE INTO users (username, display_name, password_hash, bio, avatar_color, accent_color, status, preferred_status, credits, active_effect, owned_effects, media_id, media_title, media_author, media_thumb, media_duration, media_started_at, current_room_id)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			u.username, u.display, pwHash, u.bio, u.avColor, u.accent, u.status, u.status, u.credits, u.activeEff, u.owned,
			u.mid, u.mtitle, u.mauthor, u.mthumb, u.mdur, nowUnix-45, u.roomID)
		LogCredit(db, u.username, u.credits, "Başlangıç bakiyesi")
	}
	_, _ = db.Exec(`INSERT IGNORE INTO rooms (id, title, description, category, host_username, media_id, media_title, media_author, media_thumb, media_started_at, is_paused) VALUES
		(1, 'Gece Kodlama & Lo-Fi', 'Sessiz odak seansı: kahveni al, sohbete katıl.', 'Odak & Lo-Fi', 'kaan', 'n61ULEU7CO0', 'Best of lofi hip hop 2021 ✨ [beats to relax/study to]', 'Lofi Girl', 'https://i.ytimg.com/vi/n61ULEU7CO0/hqdefault.jpg', ?, 0),
		(2, 'Synthwave Sürüşü', 'Gece otoyolu ritimleri ve analog synth seçkisi.', 'Elektronik', 'deniz', '4xDzrJKXOOY', 'synthwave radio 🌌 beats to chill/game to', 'Lofi Girl', 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg', ?, 0),
		(3, 'Akustik & Indie Sahne', 'Türkçe alternatif ve akustik seçkiler.', 'Akustik', 'melis', 'jEVn9SnY0yQ', 'Mabel Matiz - Dağılıyorum Olaysız', 'mabelmatiz', 'https://i.ytimg.com/vi/jEVn9SnY0yQ/hqdefault.jpg', ?, 0)`,
		nowUnix-120, nowUnix-60, nowUnix-30)
}
