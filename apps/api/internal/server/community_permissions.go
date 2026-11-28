package server

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"wave/internal/model"
)

func handleCategoryOverwritesAndSync(w http.ResponseWriter, r *http.Request, comm model.Community, catID int, sub, me string) {
	if me == "" || !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kategori izinlerini yönetmek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	var exists int
	if db.QueryRow("SELECT COUNT(*) FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID).Scan(&exists) != nil || exists == 0 {
		writeErr(w, http.StatusNotFound, "Kategori bulunamadı.")
		return
	}
	if sub == "overwrites" && r.Method == http.MethodGet {
		out := []model.ChannelOverwrite{}
		if rows, err := db.Query("SELECT category_id, role_id, allow_bits, deny_bits FROM community_category_overwrites WHERE category_id = ?", catID); err == nil {
			for rows.Next() {
				var ow model.ChannelOverwrite
				if rows.Scan(&ow.ChannelID, &ow.RoleID, &ow.AllowBits, &ow.DenyBits) == nil {
					out = append(out, ow)
				}
			}
			rows.Close()
		}
		uout := []model.UserOverwrite{}
		if rows, err := db.Query("SELECT category_id, username, allow_bits, deny_bits FROM community_category_user_overwrites WHERE category_id = ?", catID); err == nil {
			for rows.Next() {
				var uow model.UserOverwrite
				if rows.Scan(&uow.ChannelID, &uow.Username, &uow.AllowBits, &uow.DenyBits) == nil {
					uout = append(uout, uow)
				}
			}
			rows.Close()
		}
		writeJSON(w, http.StatusOK, map[string]any{"overwrites": out, "user_overwrites": uout})
		return
	}
	if sub == "overwrites" && (r.Method == http.MethodPut || r.Method == http.MethodPost) {
		var req struct {
			Overwrites     []model.ChannelOverwrite `json:"overwrites"`
			UserOverwrites []model.UserOverwrite    `json:"user_overwrites"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz izin verisi.")
			return
		}
		_, _ = db.Exec("DELETE FROM community_category_overwrites WHERE category_id = ?", catID)
		for _, ow := range req.Overwrites {
			allow := ow.AllowBits & model.PermAll
			deny := (ow.DenyBits & model.PermAll) &^ allow
			if ow.RoleID > 0 && (allow != 0 || deny != 0) {
				_, _ = db.Exec("INSERT INTO community_category_overwrites (category_id, role_id, allow_bits, deny_bits) VALUES (?, ?, ?, ?)",
					catID, ow.RoleID, allow, deny)
			}
		}
		_, _ = db.Exec("DELETE FROM community_category_user_overwrites WHERE category_id = ?", catID)
		for _, uow := range req.UserOverwrites {
			uname := strings.ToLower(strings.TrimSpace(uow.Username))
			allow := uow.AllowBits & model.PermAll
			deny := (uow.DenyBits & model.PermAll) &^ allow
			if uname != "" && (allow != 0 || deny != 0) {
				_, _ = db.Exec("INSERT INTO community_category_user_overwrites (category_id, username, allow_bits, deny_bits) VALUES (?, ?, ?, ?)",
					catID, uname, allow, deny)
			}
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "saved"})
		return
	}
	if sub == "sync" && r.Method == http.MethodPost {
		var chIDs []int
		if rows, err := db.Query("SELECT id FROM community_channels WHERE community_id = ? AND category_id = ?", comm.ID, catID); err == nil {
			for rows.Next() {
				var cid int
				if rows.Scan(&cid) == nil {
					chIDs = append(chIDs, cid)
				}
			}
			rows.Close()
		}
		for _, cid := range chIDs {
			_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ?", cid)
			_, _ = db.Exec(`INSERT INTO community_channel_overwrites (channel_id, role_id, allow_bits, deny_bits)
				SELECT ?, role_id, allow_bits, deny_bits FROM community_category_overwrites WHERE category_id = ?`, cid, catID)
			_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ?", cid)
			_, _ = db.Exec(`INSERT INTO community_channel_user_overwrites (channel_id, username, allow_bits, deny_bits)
				SELECT ?, username, allow_bits, deny_bits FROM community_category_user_overwrites WHERE category_id = ?`, cid, catID)
		}
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusOK, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleChannelSyncCategory(w http.ResponseWriter, r *http.Request, comm model.Community, chID int, me string) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kanal senkronizasyonu için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	var catID int
	if db.QueryRow("SELECT category_id FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID).Scan(&catID) != nil || catID <= 0 {
		writeErr(w, http.StatusBadRequest, "Bu kanal bir kategoriye bağlı değil.")
		return
	}
	_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ?", chID)
	_, _ = db.Exec(`INSERT INTO community_channel_overwrites (channel_id, role_id, allow_bits, deny_bits)
		SELECT ?, role_id, allow_bits, deny_bits FROM community_category_overwrites WHERE category_id = ?`, chID, catID)
	_, _ = db.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ?", chID)
	_, _ = db.Exec(`INSERT INTO community_channel_user_overwrites (channel_id, username, allow_bits, deny_bits)
		SELECT ?, username, allow_bits, deny_bits FROM community_category_user_overwrites WHERE category_id = ?`, chID, catID)
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}

func memberHighestRolePos(comm model.Community, uname string) int {
	if uname == "" {
		return -1
	}
	if strings.EqualFold(comm.OwnerUsername, uname) {
		return 999999
	}
	var pos int
	_ = db.QueryRow(`SELECT COALESCE(MAX(r.position), 0)
		FROM community_member_roles mr
		JOIN community_roles r ON r.id = mr.role_id AND r.community_id = mr.community_id
		WHERE mr.community_id = ? AND mr.username = ? AND r.is_everyone = 0`, comm.ID, uname).Scan(&pos)
	return pos
}

func canActOnRolePos(comm model.Community, actor string, targetRolePos int) bool {
	if strings.EqualFold(comm.OwnerUsername, actor) {
		return true
	}
	return memberHighestRolePos(comm, actor) > targetRolePos
}

func canActOnMemberHierarchy(comm model.Community, actor, target string) bool {
	if strings.EqualFold(comm.OwnerUsername, actor) {
		return true
	}
	if strings.EqualFold(comm.OwnerUsername, target) || strings.EqualFold(actor, target) {
		return false
	}
	return memberHighestRolePos(comm, actor) > memberHighestRolePos(comm, target)
}

func handleCommunityRolesReorder(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if !strings.EqualFold(comm.OwnerUsername, me) {
		writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu rol sıralamasını değiştirebilir.")
		return
	}
	var req struct {
		RoleIDs []int `json:"role_ids"` // ordered TOP (highest) to BOTTOM (lowest)
	}
	if json.NewDecoder(io.LimitReader(r.Body, 32768)).Decode(&req) != nil || len(req.RoleIDs) == 0 {
		writeErr(w, http.StatusBadRequest, "Geçersiz rol sıralaması.")
		return
	}
	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Sıralama başlatılamadı.")
		return
	}
	n := len(req.RoleIDs)
	for i, rid := range req.RoleIDs {
		pos := n - i // top of list gets highest position
		_, _ = tx.Exec("UPDATE community_roles SET position = ? WHERE id = ? AND community_id = ? AND is_everyone = 0", pos, rid, comm.ID)
	}
	if err := tx.Commit(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Rol sırası kaydedilemedi.")
		return
	}
	writeAuditLog(comm.ID, me, "role_reorder", "Rol sıralaması güncellendi", "")
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}
