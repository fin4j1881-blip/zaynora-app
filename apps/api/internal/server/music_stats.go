package server

import (
	"net/http"
	"strings"
)

// recordListen stores a play in the listening history. Repeated updates for the same
// track (pause, seek, resume) within 15 minutes count as a single play.
func recordListen(username, mediaID, title, author, thumb string) {
	if username == "" || mediaID == "" || isDirectVideoURL(mediaID) {
		return
	}
	var recent int
	_ = db.QueryRow(`SELECT COUNT(*) FROM listen_history
		WHERE username = ? AND media_id = ? AND listened_at > NOW() - INTERVAL 15 MINUTE`, username, mediaID).Scan(&recent)
	if recent > 0 {
		return
	}
	_, _ = db.Exec(`INSERT INTO listen_history (username, media_id, media_title, media_author, media_thumb) VALUES (?, ?, ?, ?, ?)`,
		username, mediaID, truncateRunes(title, 250), truncateRunes(author, 250), truncateRunes(thumb, 500))
	_, _ = db.Exec(`DELETE FROM listen_history WHERE username = ? AND listened_at < NOW() - INTERVAL 90 DAY`, username)
}

func truncateRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

type musicTrackStat struct {
	MediaID string `json:"media_id"`
	Title   string `json:"title"`
	Author  string `json:"author"`
	Thumb   string `json:"thumb"`
	Plays   int    `json:"plays"`
}

// handleUserMusicStats serves GET /api/users/{username}/music-stats.
func handleUserMusicStats(w http.ResponseWriter, r *http.Request, target string) {
	if r.Method != http.MethodGet {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	target = strings.ToLower(strings.TrimSpace(target))
	u, err := fetchUserByUsername(target)
	if err != nil || u.IsBot {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	if currentUsername(r) != u.Username && !u.ShareActivity {
		writeJSON(w, http.StatusOK, map[string]any{"hidden": true})
		return
	}

	top := []musicTrackStat{}
	if rows, err := db.Query(`SELECT media_id, MAX(media_title), MAX(media_author), MAX(media_thumb), COUNT(*) AS plays
		FROM listen_history WHERE username = ? AND listened_at > NOW() - INTERVAL 30 DAY
		GROUP BY media_id ORDER BY plays DESC, MAX(listened_at) DESC LIMIT 5`, u.Username); err == nil {
		for rows.Next() {
			var t musicTrackStat
			if rows.Scan(&t.MediaID, &t.Title, &t.Author, &t.Thumb, &t.Plays) == nil {
				top = append(top, t)
			}
		}
		rows.Close()
	}

	var plays, unique, activeDays int
	_ = db.QueryRow(`SELECT COUNT(*), COUNT(DISTINCT media_id), COUNT(DISTINCT DATE(listened_at))
		FROM listen_history WHERE username = ? AND listened_at > NOW() - INTERVAL 7 DAY`, u.Username).Scan(&plays, &unique, &activeDays)
	var topArtist string
	var topArtistPlays int
	_ = db.QueryRow(`SELECT media_author, COUNT(*) AS c FROM listen_history
		WHERE username = ? AND listened_at > NOW() - INTERVAL 7 DAY AND media_author <> ''
		GROUP BY media_author ORDER BY c DESC LIMIT 1`, u.Username).Scan(&topArtist, &topArtistPlays)

	writeJSON(w, http.StatusOK, map[string]any{
		"hidden":     false,
		"top_tracks": top,
		"week": map[string]any{
			"plays":            plays,
			"unique_tracks":    unique,
			"active_days":      activeDays,
			"top_artist":       topArtist,
			"top_artist_plays": topArtistPlays,
		},
	})
}

// recordListenForRoom logs a play for everyone currently in a listening room.
func recordListenForRoom(roomID int, mediaID, title, author, thumb string) {
	rows, err := db.Query("SELECT username FROM users WHERE current_room_id = ? AND status <> 'offline' AND COALESCE(is_bot, 0) = 0", roomID)
	if err != nil {
		return
	}
	var names []string
	for rows.Next() {
		var n string
		if rows.Scan(&n) == nil {
			names = append(names, n)
		}
	}
	rows.Close()
	for _, n := range names {
		recordListen(n, mediaID, title, author, thumb)
	}
}
