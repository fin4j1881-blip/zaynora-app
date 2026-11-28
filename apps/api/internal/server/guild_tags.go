package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"wave/internal/model"
	"wave/internal/textutil"
)

func handleCommunityGuildTag(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPost && r.Method != http.MethodPut {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || comm.OwnerUsername != me {
		writeErr(w, http.StatusForbidden, "GUILD TAG ayarlarını yalnızca topluluk kurucusu düzenleyebilir.")
		return
	}
	if comm.BoostLevel < 3 {
		writeErr(w, http.StatusForbidden, "GUILD TAG oluşturmak için sunucunuzun 3. Seviyeye (14 Takviye) ulaşması gerekir.")
		return
	}
	var req struct {
		Text  string `json:"text"`
		Badge string `json:"badge"`
		Color string `json:"color"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz GUILD TAG verisi.")
		return
	}
	text := strings.ToUpper(strings.TrimSpace(req.Text))
	if text != "" && !guildTagTextRe.MatchString(text) {
		writeErr(w, http.StatusBadRequest, "GUILD TAG 2 ile 4 karakter arası yalnızca harf ve rakamlardan oluşmalıdır.")
		return
	}
	badge := strings.TrimSpace(req.Badge)
	if !isAllowedGuildTagBadge(badge) {
		badge = "bolt"
	}
	color := "#E2E8F0"
	_, err := db.Exec("UPDATE communities SET guild_tag_text = ?, guild_tag_badge = ?, guild_tag_color = ? WHERE id = ?",
		text, badge, color, comm.ID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "GUILD TAG kaydedilemedi.")
		return
	}
	writeAuditLog(comm.ID, me, "guild_tag_update", text, "Renk: "+color+" | İkon: "+badge)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	hub.Broadcast("users_changed", map[string]string{"guild_tag": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}

func handleMyAvailableGuildTags(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, []model.GuildTagInfo{})
		return
	}
	rows, err := db.Query(`SELECT c.id, c.public_id, c.name, COALESCE(c.icon_url, ''), COALESCE(c.icon_color, '#5B76E8'), c.guild_tag_text, c.guild_tag_badge, c.guild_tag_color
		FROM community_members cm
		JOIN communities c ON c.id = cm.community_id
		WHERE cm.username = ? AND c.boost_count >= 14 AND c.guild_tag_text != ''
		ORDER BY c.name ASC`, me)
	if err != nil {
		writeJSON(w, http.StatusOK, []model.GuildTagInfo{})
		return
	}
	defer rows.Close()
	out := []model.GuildTagInfo{}
	for rows.Next() {
		var gt model.GuildTagInfo
		if rows.Scan(&gt.CommunityID, &gt.PublicID, &gt.CommunityName, &gt.IconURL, &gt.IconColor, &gt.Text, &gt.Badge, &gt.Color) == nil {
			out = append(out, gt)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func handleCommunityPublicCard(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	var onlineCnt int
	_ = db.QueryRow(`SELECT COUNT(*) FROM community_members cm JOIN users u ON u.username = cm.username
		WHERE cm.community_id = ? AND u.status IN ('online','dnd')`, comm.ID).Scan(&onlineCnt)
	inv := ""
	if comm.IsPublic || comm.IsMember {
		inv = comm.InviteCode
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":              comm.ID,
		"public_id":       comm.PublicID,
		"name":            comm.Name,
		"description":     comm.Description,
		"icon_url":        comm.IconURL,
		"icon_color":      comm.IconColor,
		"banner_url":      comm.BannerURL,
		"members_count":   comm.MembersCount,
		"online_count":    onlineCnt,
		"boost_count":     comm.BoostCount,
		"boost_level":     comm.BoostLevel,
		"is_member":       comm.IsMember,
		"is_public":       comm.IsPublic,
		"invite_code":     inv,
		"guild_tag_text":  comm.GuildTagText,
		"guild_tag_badge": comm.GuildTagBadge,
		"guild_tag_color": comm.GuildTagColor,
		"badges":          comm.Badges,
	})
}

func parseSafeGuildTagChoice(uname string, commID int) int {
	if commID <= 0 {
		return 0
	}
	var okCnt int
	err := db.QueryRow(`SELECT COUNT(*) FROM community_members cm
		JOIN communities c ON c.id = cm.community_id
		WHERE cm.username = ? AND c.id = ? AND c.boost_count >= 14 AND c.guild_tag_text != ''`, uname, commID).Scan(&okCnt)
	if err == nil && okCnt > 0 {
		return commID
	}
	return 0
}

func fetchGuildTagIcons() []model.GuildTagIcon {
	rows, err := db.Query("SELECT id, slug, name, COALESCE(icon, ''), COALESCE(image_url, ''), sort_order FROM guild_tag_icons ORDER BY sort_order ASC, id ASC")
	if err != nil {
		return []model.GuildTagIcon{}
	}
	defer rows.Close()
	out := []model.GuildTagIcon{}
	for rows.Next() {
		var g model.GuildTagIcon
		if rows.Scan(&g.ID, &g.Slug, &g.Name, &g.Icon, &g.ImageURL, &g.SortOrder) == nil {
			out = append(out, g)
		}
	}
	return out
}

func isAllowedGuildTagBadge(val string) bool {
	if val == "" {
		return false
	}
	if guildTagBadgeWhitelist[val] {
		return true
	}
	var cnt int
	err := db.QueryRow("SELECT COUNT(*) FROM guild_tag_icons WHERE image_url = ? OR icon = ? OR slug = ?", val, val, val).Scan(&cnt)
	return err == nil && cnt > 0
}

func handlePublicGuildTagIcons(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, fetchGuildTagIcons())
}

func handleAdminGuildTagIcons(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, fetchGuildTagIcons())
		return
	}
	if len(parts) == 1 && r.Method == http.MethodPost {
		var req struct {
			Name     string `json:"name"`
			Icon     string `json:"icon"`
			ImageURL string `json:"image_url"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz ikon verisi.")
			return
		}
		name := textutil.TruncateRunes(strings.TrimSpace(req.Name), 64)
		img := strings.TrimSpace(req.ImageURL)
		ic := strings.TrimSpace(req.Icon)
		if name == "" || (img == "" && ic == "") {
			writeErr(w, http.StatusBadRequest, "İkon adı ve görsel (PNG/GIF) veya simge zorunludur.")
			return
		}
		if img != "" && !strings.HasPrefix(img, "/uploads/") && !strings.HasPrefix(img, "https://") {
			writeErr(w, http.StatusBadRequest, "Geçersiz görsel bağlantısı.")
			return
		}
		slug := "gti_" + generateToken()[:10]
		res, err := db.Exec("INSERT INTO guild_tag_icons (slug, name, icon, image_url, sort_order) VALUES (?, ?, ?, ?, 0)", slug, name, ic, img)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "İkon kaydedilemedi.")
			return
		}
		id, _ := res.LastInsertId()
		recordAdminLog("community", "guild_tag_icon_created", "admin", name, img)
		writeJSON(w, http.StatusCreated, model.GuildTagIcon{ID: int(id), Slug: slug, Name: name, Icon: ic, ImageURL: img})
		return
	}
	if len(parts) == 2 {
		id := parsePositiveInt(parts[1])
		if id <= 0 {
			writeErr(w, http.StatusBadRequest, "Geçersiz ikon ID.")
			return
		}
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			var req struct {
				Name     string `json:"name"`
				Icon     string `json:"icon"`
				ImageURL string `json:"image_url"`
			}
			if json.NewDecoder(r.Body).Decode(&req) != nil {
				writeErr(w, http.StatusBadRequest, "Geçersiz ikon verisi.")
				return
			}
			name := textutil.TruncateRunes(strings.TrimSpace(req.Name), 64)
			img := strings.TrimSpace(req.ImageURL)
			ic := strings.TrimSpace(req.Icon)
			if name == "" || (img == "" && ic == "") {
				writeErr(w, http.StatusBadRequest, "İkon adı ve görsel veya simge gerekli.")
				return
			}
			if img != "" && !strings.HasPrefix(img, "/uploads/") && !strings.HasPrefix(img, "https://") {
				writeErr(w, http.StatusBadRequest, "Geçersiz görsel bağlantısı.")
				return
			}
			_, _ = db.Exec("UPDATE guild_tag_icons SET name=?, icon=?, image_url=? WHERE id=?", name, ic, img, id)
			recordAdminLog("community", "guild_tag_icon_updated", "admin", name, img)
			writeJSON(w, http.StatusOK, map[string]any{"status": "updated", "id": id})
			return
		}
		if r.Method == http.MethodDelete {
			_, _ = db.Exec("DELETE FROM guild_tag_icons WHERE id = ?", id)
			recordAdminLog("community", "guild_tag_icon_deleted", "admin", fmt.Sprintf("#%d", id), "")
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}
