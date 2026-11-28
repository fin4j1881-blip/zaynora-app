package server

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"

	"wave/internal/model"
	"wave/internal/uploads"
)

var emojiNameRe = regexp.MustCompile(`^[a-z0-9_]{2,24}$`)

func handleMyEmojis(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, []any{})
		return
	}
	type CrossEmoji struct {
		ID                int    `json:"id"`
		CommunityID       int    `json:"community_id"`
		CommunityPublicID string `json:"community_public_id"`
		CommunityName     string `json:"community_name"`
		Name              string `json:"name"`
		ImageURL          string `json:"image_url"`
	}
	rows, err := db.Query(`SELECT e.id, e.community_id, c.public_id, c.name, e.name, e.image_url
		FROM community_emojis e
		JOIN communities c ON c.id = e.community_id
		JOIN community_members cm ON cm.community_id = c.id AND cm.username = ?
		ORDER BY c.name ASC, e.id ASC`, me)
	if err != nil {
		writeJSON(w, http.StatusOK, []CrossEmoji{})
		return
	}
	defer rows.Close()
	out := []CrossEmoji{}
	for rows.Next() {
		var item CrossEmoji
		if rows.Scan(&item.ID, &item.CommunityID, &item.CommunityPublicID, &item.CommunityName, &item.Name, &item.ImageURL) == nil {
			out = append(out, item)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func handleCommunityEmojiRename(w http.ResponseWriter, r *http.Request, comm model.Community, eid int, me string) {
	var req struct {
		Name string `json:"name"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz emoji adı.")
		return
	}
	newName := strings.Trim(strings.TrimSpace(req.Name), ":")
	if newName != strings.ToLower(newName) || strings.ContainsAny(newName, " \t\r\n") || !emojiNameRe.MatchString(newName) {
		writeErr(w, http.StatusBadRequest, "Emoji adı 2-24 karakter, boşluksuz ve yalnızca küçük harf/rakam/_ (a-z, 0-9, _) olmalıdır.")
		return
	}
	var oldName string
	if db.QueryRow("SELECT name FROM community_emojis WHERE id = ? AND community_id = ?", eid, comm.ID).Scan(&oldName) != nil {
		writeErr(w, http.StatusNotFound, "Emoji bulunamadı.")
		return
	}
	if _, err := db.Exec("UPDATE community_emojis SET name = ? WHERE id = ? AND community_id = ?", newName, eid, comm.ID); err != nil {
		writeErr(w, http.StatusConflict, "Bu isimde başka bir emoji zaten var.")
		return
	}
	writeAuditLog(comm.ID, me, "emoji_rename", ":"+oldName+": → :"+newName+":", "")
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}

func fetchCommunityEmojis(commID int) []model.CommunityEmoji {
	out := []model.CommunityEmoji{}
	rows, err := db.Query(`SELECT e.id, e.community_id, e.name, e.image_url, e.created_by,
		COALESCE(u.display_name, e.created_by), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#7C9BFF'),
		DATE_FORMAT(e.created_at, '%d.%m.%Y')
		FROM community_emojis e LEFT JOIN users u ON u.username = e.created_by
		WHERE e.community_id = ? ORDER BY e.id ASC`, commID)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var e model.CommunityEmoji
		if rows.Scan(&e.ID, &e.CommunityID, &e.Name, &e.ImageURL, &e.CreatedBy, &e.CreatorDisplay, &e.CreatorAvatar, &e.CreatorColor, &e.CreatedAt) == nil {
			out = append(out, e)
		}
	}
	return out
}

func handleCommunityEmojis(w http.ResponseWriter, r *http.Request, comm model.Community, parts []string, me string) {
	if r.Method == http.MethodGet {
		if !comm.IsMember && !comm.IsPublic {
			writeErr(w, http.StatusForbidden, "Bu topluluğa erişiminiz yok.")
			return
		}
		writeJSON(w, http.StatusOK, fetchCommunityEmojis(comm.ID))
		return
	}
	if !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Emoji yönetmek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	if (r.Method == http.MethodPut || r.Method == http.MethodPatch) && len(parts) >= 3 {
		eid, _ := strconv.Atoi(parts[2])
		handleCommunityEmojiRename(w, r, comm, eid, me)
		return
	}
	if r.Method == http.MethodDelete && len(parts) >= 3 {
		eid, _ := strconv.Atoi(parts[2])
		var eName string
		if db.QueryRow("SELECT name FROM community_emojis WHERE id = ? AND community_id = ?", eid, comm.ID).Scan(&eName) != nil {
			writeErr(w, http.StatusNotFound, "Emoji bulunamadı.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_emojis WHERE id = ? AND community_id = ?", eid, comm.ID)
		writeAuditLog(comm.ID, me, "emoji_delete", ":"+eName+":", "")
		recordAdminLog("emoji", "emoji_deleted", "@"+me, ":"+eName+":", "Topluluk: "+comm.Name+" ("+comm.PublicID+")")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	if r.Method == http.MethodPost {
		var curCount int
		_ = db.QueryRow("SELECT COUNT(*) FROM community_emojis WHERE community_id = ?", comm.ID).Scan(&curCount)
		_, emojiLimit, _ := computeBoostPerks(comm.BoostCount)
		if curCount >= emojiLimit {
			writeErr(w, http.StatusForbidden, fmt.Sprintf("Emoji sınırı doldu (%d/%d). Daha fazla emoji için sunucuyu takviye edin!", curCount, emojiLimit))
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, (1<<20)+(64<<10))
		if err := r.ParseMultipartForm(2 << 20); err != nil {
			writeErr(w, http.StatusBadRequest, "Emoji dosyası en fazla 1 MB olabilir.")
			return
		}
		rawName := strings.Trim(strings.TrimSpace(r.FormValue("name")), ":")
		if rawName != strings.ToLower(rawName) || strings.ContainsAny(rawName, " \t\r\n") || !emojiNameRe.MatchString(rawName) {
			writeErr(w, http.StatusBadRequest, "Emoji adı 2-24 karakter, boşluksuz ve yalnızca küçük harf/rakam/_ (a-z, 0-9, _) olmalıdır.")
			return
		}
		name := rawName
		file, _, err := r.FormFile("file")
		if err != nil {
			writeErr(w, http.StatusBadRequest, "Emoji görseli seçin.")
			return
		}
		defer file.Close()
		data, err := io.ReadAll(io.LimitReader(file, (1<<20)+1))
		if err != nil || len(data) == 0 || len(data) > (1<<20) {
			writeErr(w, http.StatusBadRequest, "Emoji boyutu en fazla 1 MB olabilir.")
			return
		}
		outBytes, ext, rErr := uploads.ResizeImage(data, 128)
		if rErr != nil {
			writeErr(w, http.StatusBadRequest, rErr.Error())
			return
		}
		buf := make([]byte, 10)
		_, _ = rand.Read(buf)
		fname := "emoji_" + hex.EncodeToString(buf) + ext
		_ = os.MkdirAll(uploadsRootDir, 0755)
		if err := os.WriteFile(uploadsPath(fname), outBytes, 0644); err != nil {
			writeErr(w, http.StatusInternalServerError, "Emoji kaydedilemedi.")
			return
		}
		imgURL := "/uploads/" + fname
		if _, err := db.Exec("INSERT INTO community_emojis (community_id, name, image_url, created_by) VALUES (?, ?, ?, ?)",
			comm.ID, name, imgURL, me); err != nil {
			writeErr(w, http.StatusConflict, "Bu isimde bir emoji zaten var.")
			return
		}
		recordAdminLog("emoji", "emoji_added", "@"+me, ":"+name+":", "Topluluk: "+comm.Name+" ("+comm.PublicID+")")
		writeAuditLog(comm.ID, me, "emoji_add", ":"+name+":", "")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}
