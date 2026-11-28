package server

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"wave/internal/model"
)

func parseOwnedEffects(raw string) []string {
	var out []string
	seen := make(map[string]bool)
	for _, part := range strings.Split(raw, ",") {
		p := strings.TrimSpace(part)
		if p == "" || p == "none" || seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, p)
	}
	if out == nil {
		out = []string{}
	}
	return out
}

func scanUser(scanner interface{ Scan(...any) error }) (model.User, error) {
	var u model.User
	var ownedRaw string
	var lastDaily sql.NullTime
	err := scanner.Scan(
		&u.ID, &u.Username, &u.PublicID, &u.DisplayName, &u.Bio,
		&u.AvatarURL, &u.AvatarColor, &u.BannerURL, &u.AccentColor, &u.CardBgColor,
		&u.Status, &u.PreferredStatus, &u.CustomStatus, &u.CustomStatusExpiresAt, &u.DMPrivacy, &u.ShareActivity, &u.AutoOpenVideo,
		&u.Credits, &lastDaily,
		&u.ActiveEffect, &u.ActiveAvatarDecor, &u.ActiveNameplate, &u.NameFont, &u.NameGradient, &u.Email, &u.BirthDate, &ownedRaw,
		&u.MediaID, &u.MediaTitle, &u.MediaAuthor, &u.MediaThumb, &u.MediaDuration, &u.MediaStartedAt,
		&u.MediaDurationSec, &u.MediaPositionSec, &u.MediaIsPaused, &u.MediaStartedAtMs,
		&u.CurrentRoomID, &u.IsBot, &u.RailLayout,
	)
	if err != nil {
		return model.User{}, err
	}
	if u.DMPrivacy == "" {
		u.DMPrivacy = "everyone"
	}
	if u.ActiveAvatarDecor == "" {
		u.ActiveAvatarDecor = "none"
	}
	if u.ActiveNameplate == "" {
		u.ActiveNameplate = "none"
	}
	if u.NameFont == "" {
		u.NameFont = "default"
	}
	if u.NameGradient == "" {
		u.NameGradient = "none"
	}
	u.OwnedEffects = parseOwnedEffects(ownedRaw)
	if lastDaily.Valid && time.Since(lastDaily.Time) < 24*time.Hour {
		u.DailyClaimed = true
	}
	return u, nil
}

const userSelectCols = `id, username, public_id, display_name, bio, avatar_url, avatar_color, banner_url, accent_color, COALESCE(card_bg_color, ''),
	status, preferred_status, COALESCE(IF(custom_status_expires_at IS NOT NULL AND custom_status_expires_at < NOW(), '', custom_status), ''), COALESCE(DATE_FORMAT(custom_status_expires_at, '%Y-%m-%d %H:%i'), ''),
	dm_privacy, share_activity, auto_open_video, credits, last_daily_bonus, active_effect, active_avatar_decor,
	COALESCE(active_nameplate, 'none'), COALESCE(name_font, 'default'), COALESCE(name_gradient, 'none'), COALESCE(email, ''), COALESCE(birth_date, ''), owned_effects,
	media_id, media_title, media_author, media_thumb, media_duration, media_started_at,
	media_duration_sec, media_position_sec, media_is_paused, media_started_at_ms, current_room_id, COALESCE(is_bot, 0), COALESCE(rail_layout, '')`

// fetchUserByUsername returns a user without private account fields (email, birth date),
// so it is safe to send to anyone. Use fetchSelfUser when answering the account owner.
func fetchUserByUsername(username string) (model.User, error) {
	u, err := fetchSelfUser(username)
	if err == nil {
		u.Email = ""
		u.BirthDate = ""
	}
	return u, err
}

// fetchSelfUser returns the full user record, including email and birth date.
// Only send its result to the account owner.
func fetchSelfUser(username string) (model.User, error) {
	u, err := scanUser(db.QueryRow("SELECT "+userSelectCols+" FROM users WHERE username = ?", username))
	if err == nil {
		u.Badges = fetchUserBadges(u.Username)
		enrichUserExtrasV36(&u)
	}
	return u, err
}

func fetchAllUsers() ([]model.User, error) {
	rows, err := db.Query("SELECT " + userSelectCols + " FROM users WHERE COALESCE(is_bot, 0) = 0 ORDER BY FIELD(status, 'online', 'dnd', 'offline'), updated_at DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var list []model.User
	for rows.Next() {
		if u, err := scanUser(rows); err == nil {
			u.RailLayout = ""
			u.Email = ""
			u.BirthDate = ""
			list = append(list, u)
		}
	}
	if list == nil {
		list = []model.User{}
	}
	enrichUsersBadges(list)
	enrichUsersGuildTagsBatch(list)
	enrichUsersPremiumBatch(list)
	return list, nil
}

func handleUsersRoute(w http.ResponseWriter, r *http.Request) {
	trimmed := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/users"), "/")
	if trimmed == "" {
		raw, err := getAllUsersJSONCached()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(raw)
		return
	}
	if strings.HasSuffix(trimmed, "/music-stats") {
		handleUserMusicStats(w, r, strings.TrimSuffix(trimmed, "/music-stats"))
		return
	}
	if strings.HasSuffix(trimmed, "/mutual-communities") {
		target := strings.TrimSuffix(trimmed, "/mutual-communities")
		handleUserMutualCommunities(w, r, target)
		return
	}
	u, err := fetchUserByUsername(strings.ToLower(trimmed))
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	enrichBotUser(&u)
	writeJSON(w, http.StatusOK, u)
}

func handleUserMutualCommunities(w http.ResponseWriter, r *http.Request, target string) {
	if r.Method != http.MethodGet {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	target = strings.ToLower(strings.TrimSpace(target))
	if me == "" || target == "" {
		writeJSON(w, http.StatusOK, []map[string]any{})
		return
	}
	rows, err := db.Query(`SELECT c.id, c.public_id, c.name, c.icon_color, c.icon_url,
		(SELECT COUNT(*) FROM community_members x WHERE x.community_id = c.id) AS cnt
		FROM communities c
		JOIN community_members m1 ON m1.community_id = c.id AND m1.username = ?
		JOIN community_members m2 ON m2.community_id = c.id AND m2.username = ?
		ORDER BY c.name ASC`, me, target)
	if err != nil {
		writeJSON(w, http.StatusOK, []map[string]any{})
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, cnt int
		var pub, name, col, icon string
		if rows.Scan(&id, &pub, &name, &col, &icon, &cnt) == nil {
			out = append(out, map[string]any{
				"id": id, "public_id": pub, "name": name,
				"icon_color": col, "icon_url": icon, "members_count": cnt,
			})
		}
	}
	writeJSON(w, http.StatusOK, out)
}
