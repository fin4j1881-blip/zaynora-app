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
	"wave/internal/textutil"
	"wave/internal/uploads"
)

var (
	stickerNameRe  = regexp.MustCompile(`^[a-z0-9_çğıöşü]{2,24}$`)
	multiSpaceRe   = regexp.MustCompile(`\s+`)
	multiHyphenRe  = regexp.MustCompile(`-+`)
	stickerTokenRe = regexp.MustCompile(`\[sticker:([^\]]+)\]`)
)

func computeStickerLimit(boostCount int) int {
	switch {
	case boostCount >= 14:
		return 100
	case boostCount >= 7:
		return 50
	case boostCount >= 2:
		return 25
	default:
		return 10
	}
}

func normalizeTurkishLower(s string) string {
	r := strings.NewReplacer("İ", "i", "I", "ı", "Ş", "ş", "Ğ", "ğ", "Ü", "ü", "Ö", "ö", "Ç", "ç")
	return strings.ToLower(r.Replace(s))
}

func normalizeChannelName(raw string) string {
	s := normalizeTurkishLower(strings.TrimSpace(raw))
	s = multiSpaceRe.ReplaceAllString(s, "-")
	s = multiHyphenRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return textutil.TruncateRunes(s, 60)
}

func validateStickerMessagePermission(username, content string) bool {
	if !stickerTokenRe.MatchString(content) {
		return true
	}
	return isUserActivePremium(username)
}

func fetchCommunityStickers(commID int) []model.CommunitySticker {
	out := []model.CommunitySticker{}
	rows, err := db.Query(`SELECT s.id, s.community_id, s.name, s.image_url, s.created_by,
		COALESCE(u.display_name, s.created_by), COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#7C9BFF'),
		DATE_FORMAT(s.created_at, '%d.%m.%Y')
		FROM community_stickers s LEFT JOIN users u ON u.username = s.created_by
		WHERE s.community_id = ? ORDER BY s.id ASC`, commID)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var s model.CommunitySticker
		if rows.Scan(&s.ID, &s.CommunityID, &s.Name, &s.ImageURL, &s.CreatedBy, &s.CreatorDisplay, &s.CreatorAvatar, &s.CreatorColor, &s.CreatedAt) == nil {
			out = append(out, s)
		}
	}
	return out
}

func handleCommunityStickers(w http.ResponseWriter, r *http.Request, comm model.Community, parts []string, me string) {
	if r.Method == http.MethodGet {
		if !comm.IsMember && !comm.IsPublic {
			writeErr(w, http.StatusForbidden, "Bu topluluğa erişiminiz yok.")
			return
		}
		writeJSON(w, http.StatusOK, fetchCommunityStickers(comm.ID))
		return
	}
	if !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Çıkartma yönetmek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	if (r.Method == http.MethodPut || r.Method == http.MethodPatch) && len(parts) >= 3 {
		sid, _ := strconv.Atoi(parts[2])
		var req struct {
			Name string `json:"name"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz çıkartma adı.")
			return
		}
		newName := normalizeTurkishLower(strings.TrimSpace(req.Name))
		if strings.ContainsAny(newName, " \t\r\n") || !stickerNameRe.MatchString(newName) {
			writeErr(w, http.StatusBadRequest, "Çıkartma adı 2-24 karakter, boşluksuz küçük harf/rakam/_ olmalıdır.")
			return
		}
		var oldName string
		if db.QueryRow("SELECT name FROM community_stickers WHERE id = ? AND community_id = ?", sid, comm.ID).Scan(&oldName) != nil {
			writeErr(w, http.StatusNotFound, "Çıkartma bulunamadı.")
			return
		}
		if _, err := db.Exec("UPDATE community_stickers SET name = ? WHERE id = ? AND community_id = ?", newName, sid, comm.ID); err != nil {
			writeErr(w, http.StatusConflict, "Bu isimde bir çıkartma zaten var.")
			return
		}
		writeAuditLog(comm.ID, me, "sticker_rename", oldName+" → "+newName, "")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	if r.Method == http.MethodDelete && len(parts) >= 3 {
		sid, _ := strconv.Atoi(parts[2])
		var sName string
		if db.QueryRow("SELECT name FROM community_stickers WHERE id = ? AND community_id = ?", sid, comm.ID).Scan(&sName) != nil {
			writeErr(w, http.StatusNotFound, "Çıkartma bulunamadı.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_stickers WHERE id = ? AND community_id = ?", sid, comm.ID)
		writeAuditLog(comm.ID, me, "sticker_delete", sName, "")
		recordAdminLog("emoji", "sticker_deleted", "@"+me, sName, "Topluluk: "+comm.Name+" ("+comm.PublicID+")")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	if r.Method == http.MethodPost {
		var curCount int
		_ = db.QueryRow("SELECT COUNT(*) FROM community_stickers WHERE community_id = ?", comm.ID).Scan(&curCount)
		limit := computeStickerLimit(comm.BoostCount)
		if curCount >= limit {
			writeErr(w, http.StatusForbidden, fmt.Sprintf("Çıkartma sınırı doldu (%d/%d). Daha fazla çıkartma için sunucuyu takviye edin!", curCount, limit))
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, (1<<20)+(64<<10))
		if err := r.ParseMultipartForm(2 << 20); err != nil {
			writeErr(w, http.StatusBadRequest, "Çıkartma dosyası en fazla 1 MB olabilir.")
			return
		}
		name := normalizeTurkishLower(strings.TrimSpace(r.FormValue("name")))
		if strings.ContainsAny(name, " \t\r\n") || !stickerNameRe.MatchString(name) {
			writeErr(w, http.StatusBadRequest, "Çıkartma adı 2-24 karakter, boşluksuz küçük harf/rakam/_ olmalıdır.")
			return
		}
		file, _, err := r.FormFile("file")
		if err != nil {
			writeErr(w, http.StatusBadRequest, "Çıkartma görseli seçin.")
			return
		}
		defer file.Close()
		raw, err := io.ReadAll(io.LimitReader(file, (1<<20)+1))
		if err != nil || len(raw) == 0 || len(raw) > (1<<20) {
			writeErr(w, http.StatusBadRequest, "Çıkartma dosyası en fazla 1 MB olabilir.")
			return
		}
		outBytes, ext, rErr := uploads.ResizeImage(raw, 320)
		if rErr != nil {
			writeErr(w, http.StatusBadRequest, rErr.Error())
			return
		}
		buf := make([]byte, 10)
		_, _ = rand.Read(buf)
		fname := "sticker_" + hex.EncodeToString(buf) + ext
		_ = os.MkdirAll(uploadsRootDir, 0755)
		if err := os.WriteFile(uploadsPath(fname), outBytes, 0644); err != nil {
			writeErr(w, http.StatusInternalServerError, "Çıkartma kaydedilemedi.")
			return
		}
		imgURL := "/uploads/" + fname
		if _, err := db.Exec("INSERT INTO community_stickers (community_id, name, image_url, created_by) VALUES (?, ?, ?, ?)",
			comm.ID, name, imgURL, me); err != nil {
			writeErr(w, http.StatusConflict, "Bu isimde bir çıkartma zaten var.")
			return
		}
		writeAuditLog(comm.ID, me, "sticker_add", name, "320x320")
		recordAdminLog("emoji", "sticker_added", "@"+me, name, "Topluluk: "+comm.Name+" ("+comm.PublicID+")")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleMyStickers(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, []map[string]any{})
		return
	}
	rows, err := db.Query(`SELECT s.id, s.community_id, s.name, s.image_url, c.name, c.public_id, COALESCE(c.icon_url, ''), COALESCE(c.icon_color, '#5B76E8')
		FROM community_stickers s
		JOIN community_members cm ON cm.community_id = s.community_id AND cm.username = ?
		JOIN communities c ON c.id = s.community_id
		ORDER BY c.name ASC, s.id ASC`, me)
	if err != nil {
		writeJSON(w, http.StatusOK, []map[string]any{})
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, cid int
		var name, img, cname, cpub, cicon, ccol string
		if rows.Scan(&id, &cid, &name, &img, &cname, &cpub, &cicon, &ccol) == nil {
			out = append(out, map[string]any{
				"id": id, "community_id": cid, "name": name, "image_url": img,
				"community_name": cname, "community_public_id": cpub,
				"community_icon_url": cicon, "community_icon_color": ccol,
			})
		}
	}
	writeJSON(w, http.StatusOK, out)
}
