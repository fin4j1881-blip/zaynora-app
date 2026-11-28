package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"wave/internal/model"
)

func ensureEveryoneRole(commID int) int {
	var id int
	err := db.QueryRow("SELECT id FROM community_roles WHERE community_id = ? AND is_everyone = 1 LIMIT 1", commID).Scan(&id)
	if err == nil && id > 0 {
		return id
	}
	res, err := db.Exec("INSERT INTO community_roles (community_id, name, color, hoist, position, permissions, is_everyone) VALUES (?, '@everyone', '#94A3B8', 0, 0, ?, 1)",
		commID, model.PermViewChannels|model.PermSendMessages|model.PermAttachFiles|model.PermAddReactions|model.PermConnect|model.PermSpeak|model.PermScreenShare)
	if err != nil {
		return 0
	}
	lid, _ := res.LastInsertId()
	return int(lid)
}

func fetchCommunityCategories(commID int) []model.CommunityCategory {
	list := []model.CommunityCategory{}
	rows, err := db.Query("SELECT id, community_id, name, position FROM community_categories WHERE community_id = ? ORDER BY position ASC, id ASC", commID)
	if err != nil {
		return list
	}
	defer rows.Close()
	for rows.Next() {
		var cat model.CommunityCategory
		if rows.Scan(&cat.ID, &cat.CommunityID, &cat.Name, &cat.Position) == nil {
			list = append(list, cat)
		}
	}
	return list
}

func fetchCommunityRoles(commID int) []model.CommunityRole {
	_ = ensureEveryoneRole(commID)
	list := []model.CommunityRole{}
	rows, err := db.Query("SELECT id, community_id, name, color, hoist, position, permissions, is_everyone FROM community_roles WHERE community_id = ? ORDER BY is_everyone DESC, position ASC, id ASC", commID)
	if err != nil {
		return list
	}
	defer rows.Close()
	for rows.Next() {
		var r model.CommunityRole
		if rows.Scan(&r.ID, &r.CommunityID, &r.Name, &r.Color, &r.Hoist, &r.Position, &r.Permissions, &r.IsEveryone) == nil {
			list = append(list, r)
		}
	}
	return list
}

func fetchCommunityOverwrites(commID int) map[int][]model.ChannelOverwrite {
	out := make(map[int][]model.ChannelOverwrite)
	rows, err := db.Query(`SELECT o.channel_id, o.role_id, o.allow_bits, o.deny_bits
		FROM community_channel_overwrites o
		JOIN community_channels ch ON ch.id = o.channel_id
		WHERE ch.community_id = ?`, commID)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var ow model.ChannelOverwrite
		if rows.Scan(&ow.ChannelID, &ow.RoleID, &ow.AllowBits, &ow.DenyBits) == nil {
			out[ow.ChannelID] = append(out[ow.ChannelID], ow)
		}
	}
	return out
}

func fetchCommunityUserOverwrites(commID int) map[int][]model.UserOverwrite {
	out := make(map[int][]model.UserOverwrite)
	rows, err := db.Query(`SELECT o.channel_id, o.username, o.allow_bits, o.deny_bits
		FROM community_channel_user_overwrites o
		JOIN community_channels ch ON ch.id = o.channel_id
		WHERE ch.community_id = ?`, commID)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var ow model.UserOverwrite
		if rows.Scan(&ow.ChannelID, &ow.Username, &ow.AllowBits, &ow.DenyBits) == nil {
			out[ow.ChannelID] = append(out[ow.ChannelID], ow)
		}
	}
	return out
}

type communityPermsCtx struct {
	comm           model.Community
	roles          []model.CommunityRole
	roleByID       map[int]model.CommunityRole
	everyoneID     int
	memberRoles    map[string][]int
	overwrites     map[int][]model.ChannelOverwrite
	userOverwrites map[int][]model.UserOverwrite
}

func buildCommunityPermsCtx(comm model.Community) *communityPermsCtx {
	roles := fetchCommunityRoles(comm.ID)
	roleByID := make(map[int]model.CommunityRole, len(roles))
	everyoneID := 0
	for _, r := range roles {
		roleByID[r.ID] = r
		if r.IsEveryone {
			everyoneID = r.ID
		}
	}
	memberRoles := make(map[string][]int)
	if rows, err := db.Query("SELECT username, role_id FROM community_member_roles WHERE community_id = ?", comm.ID); err == nil {
		for rows.Next() {
			var u string
			var rid int
			if rows.Scan(&u, &rid) == nil {
				if _, ok := roleByID[rid]; ok {
					memberRoles[u] = append(memberRoles[u], rid)
				}
			}
		}
		rows.Close()
	}
	return &communityPermsCtx{
		comm:           comm,
		roles:          roles,
		roleByID:       roleByID,
		everyoneID:     everyoneID,
		memberRoles:    memberRoles,
		overwrites:     fetchCommunityOverwrites(comm.ID),
		userOverwrites: fetchCommunityUserOverwrites(comm.ID),
	}
}

func (p *communityPermsCtx) memberPerms(uname string, isMember bool) (base int64, roleIDs []int, topColor string, hoistID int) {
	roleIDs = append([]int{}, p.memberRoles[uname]...)
	bestColorPos := -1
	bestHoistPos := -1
	for _, rid := range roleIDs {
		r, ok := p.roleByID[rid]
		if !ok || r.IsEveryone {
			continue
		}
		base |= r.Permissions
		if r.Color != "" && r.Position >= bestColorPos {
			bestColorPos = r.Position
			topColor = r.Color
		}
		if r.Hoist && r.Position >= bestHoistPos {
			bestHoistPos = r.Position
			hoistID = r.ID
		}
	}
	if uname == p.comm.OwnerUsername {
		return model.PermAll, roleIDs, topColor, hoistID
	}
	if !isMember {
		return 0, roleIDs, topColor, hoistID
	}
	if p.everyoneID > 0 {
		base |= p.roleByID[p.everyoneID].Permissions
	}
	return base & model.PermAll, roleIDs, topColor, hoistID
}

func (p *communityPermsCtx) channelPerms(chID int, uname string, isMember bool) int64 {
	if uname == p.comm.OwnerUsername {
		return model.PermAll
	}
	if !isMember {
		return 0
	}
	perms, roleIDs, _, _ := p.memberPerms(uname, true)
	ows := p.overwrites[chID]
	uows := p.userOverwrites[chID]
	if len(ows) == 0 && len(uows) == 0 {
		return perms
	}
	roleSet := make(map[int]bool, len(roleIDs))
	for _, rid := range roleIDs {
		roleSet[rid] = true
	}
	var evAllow, evDeny, rAllow, rDeny int64
	for _, ow := range ows {
		if ow.RoleID == p.everyoneID {
			evAllow |= ow.AllowBits
			evDeny |= ow.DenyBits
		} else if roleSet[ow.RoleID] {
			rAllow |= ow.AllowBits
			rDeny |= ow.DenyBits
		}
	}
	perms = (perms &^ evDeny) | evAllow
	perms = (perms &^ rDeny) | rAllow
	for _, uow := range uows {
		if strings.EqualFold(uow.Username, uname) {
			perms = (perms &^ uow.DenyBits) | uow.AllowBits
		}
	}
	return perms & model.PermAll
}

func memberHasPerm(comm model.Community, uname string, required int64) bool {
	if uname == "" {
		return false
	}
	if uname == comm.OwnerUsername {
		return true
	}
	isMem, isBan := getCommunityMemberAndBanStatusCached(comm.ID, uname)
	if !isMem || isBan {
		return false
	}
	ctx := getCommunityPermsCtxCached(comm)
	base, _, _, _ := ctx.memberPerms(uname, true)
	return (base & required) == required
}

func memberCanAccessChannel(comm model.Community, chID int, uname string, required int64) bool {
	if uname == "" {
		return false
	}
	if uname == comm.OwnerUsername {
		return true
	}
	isMem, isBan := getCommunityMemberAndBanStatusCached(comm.ID, uname)
	if !isMem || isBan {
		return false
	}
	ctx := getCommunityPermsCtxCached(comm)
	cp := ctx.channelPerms(chID, uname, true)
	return (cp & required) == required
}

func handleCommunityCategoriesRoute(w http.ResponseWriter, r *http.Request, comm model.Community, parts []string, me string) {
	if !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kategorileri yönetmek için 'Kanalları Yönet' yetkisine sahip olmalısınız.")
		return
	}
	pubID := comm.PublicID
	if len(parts) == 2 && r.Method == http.MethodPost {
		var req struct {
			Name string `json:"name"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		name := strings.TrimSpace(req.Name)
		if len([]rune(name)) < 1 || len([]rune(name)) > 60 {
			writeErr(w, http.StatusBadRequest, "Kategori adı 1-60 karakter olmalıdır.")
			return
		}
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), -1) FROM community_categories WHERE community_id = ?", comm.ID).Scan(&maxPos)
		_, _ = db.Exec("INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)", comm.ID, name, maxPos+1)
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
		detail, _ := fetchCommunityDetail(pubID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	if len(parts) >= 3 {
		catID, _ := strconv.Atoi(parts[2])
		var exists int
		if db.QueryRow("SELECT COUNT(*) FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID).Scan(&exists) != nil || exists == 0 {
			writeErr(w, http.StatusNotFound, "Kategori bulunamadı.")
			return
		}
		if len(parts) == 4 && (parts[3] == "overwrites" || parts[3] == "sync") {
			handleCategoryOverwritesAndSync(w, r, comm, catID, parts[3], me)
			return
		}
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			var req struct {
				Name     string `json:"name"`
				Position *int   `json:"position"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			name := strings.TrimSpace(req.Name)
			if name != "" {
				if len([]rune(name)) > 60 {
					writeErr(w, http.StatusBadRequest, "Kategori adı en fazla 60 karakter olabilir.")
					return
				}
				_, _ = db.Exec("UPDATE community_categories SET name = ? WHERE id = ? AND community_id = ?", name, catID, comm.ID)
			}
			if req.Position != nil {
				_, _ = db.Exec("UPDATE community_categories SET position = ? WHERE id = ? AND community_id = ?", *req.Position, catID, comm.ID)
			}
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
			detail, _ := fetchCommunityDetail(pubID, me)
			writeJSON(w, http.StatusOK, detail)
			return
		}
		if r.Method == http.MethodDelete {
			_, _ = db.Exec("UPDATE community_channels SET category_id = 0 WHERE community_id = ? AND category_id = ?", comm.ID, catID)
			_, _ = db.Exec("DELETE FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID)
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": pubID})
			detail, _ := fetchCommunityDetail(pubID, me)
			writeJSON(w, http.StatusOK, detail)
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleCommunityChannelUpdate(w http.ResponseWriter, r *http.Request, comm model.Community, chID int, me string) {
	if !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Kanal düzenlemek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	var exists int
	if db.QueryRow("SELECT COUNT(*) FROM community_channels WHERE id = ? AND community_id = ?", chID, comm.ID).Scan(&exists) != nil || exists == 0 {
		writeErr(w, http.StatusNotFound, "Kanal bulunamadı.")
		return
	}
	var req struct {
		Name           string                    `json:"name"`
		CategoryID     *int                      `json:"category_id"`
		Overwrites     *[]model.ChannelOverwrite `json:"overwrites"`
		UserOverwrites *[]model.UserOverwrite    `json:"user_overwrites"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz kanal güncelleme verisi.")
		return
	}
	if name := normalizeChannelName(req.Name); strings.TrimSpace(req.Name) != "" {
		if len([]rune(name)) < 2 || len([]rune(name)) > 60 {
			writeErr(w, http.StatusBadRequest, "Kanal adı 2-60 karakter olmalıdır.")
			return
		}
		_, _ = db.Exec("UPDATE community_channels SET name = ? WHERE id = ? AND community_id = ?", name, chID, comm.ID)
	}
	if req.CategoryID != nil {
		catID := *req.CategoryID
		if catID != 0 {
			var catOk int
			if db.QueryRow("SELECT COUNT(*) FROM community_categories WHERE id = ? AND community_id = ?", catID, comm.ID).Scan(&catOk) != nil || catOk == 0 {
				writeErr(w, http.StatusBadRequest, "Geçersiz kategori.")
				return
			}
		}
		_, _ = db.Exec("UPDATE community_channels SET category_id = ? WHERE id = ? AND community_id = ?", catID, chID, comm.ID)
	}
	if req.Overwrites != nil {
		tx, err := db.Begin()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "İzinler güncellenemedi.")
			return
		}
		_, _ = tx.Exec("DELETE FROM community_channel_overwrites WHERE channel_id = ?", chID)
		for _, ow := range *req.Overwrites {
			var roleOk int
			if tx.QueryRow("SELECT COUNT(*) FROM community_roles WHERE id = ? AND community_id = ?", ow.RoleID, comm.ID).Scan(&roleOk) != nil || roleOk == 0 {
				continue
			}
			allow := ow.AllowBits & model.PermAll
			deny := (ow.DenyBits & model.PermAll) &^ allow
			if allow == 0 && deny == 0 {
				continue
			}
			_, _ = tx.Exec("INSERT INTO community_channel_overwrites (channel_id, role_id, allow_bits, deny_bits) VALUES (?, ?, ?, ?)",
				chID, ow.RoleID, allow, deny)
		}
		if err := tx.Commit(); err != nil {
			writeErr(w, http.StatusInternalServerError, "Kanal izinleri kaydedilemedi.")
			return
		}
	}
	if req.UserOverwrites != nil {
		tx, err := db.Begin()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Kullanıcı izinleri güncellenemedi.")
			return
		}
		_, _ = tx.Exec("DELETE FROM community_channel_user_overwrites WHERE channel_id = ?", chID)
		for _, uow := range *req.UserOverwrites {
			uname := strings.ToLower(strings.TrimSpace(uow.Username))
			if uname == "" {
				continue
			}
			var uOk int
			if tx.QueryRow("SELECT COUNT(*) FROM users WHERE username = ?", uname).Scan(&uOk) != nil || uOk == 0 {
				continue
			}
			allow := uow.AllowBits & model.PermAll
			deny := (uow.DenyBits & model.PermAll) &^ allow
			if allow == 0 && deny == 0 {
				continue
			}
			_, _ = tx.Exec("INSERT INTO community_channel_user_overwrites (channel_id, username, allow_bits, deny_bits) VALUES (?, ?, ?, ?)",
				chID, uname, allow, deny)
		}
		if err := tx.Commit(); err != nil {
			writeErr(w, http.StatusInternalServerError, "Kullanıcı kanal izinleri kaydedilemedi.")
			return
		}
	}
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}

func handleCommunityLayoutReorder(w http.ResponseWriter, r *http.Request, comm model.Community, me string) {
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if !memberHasPerm(comm, me, model.PermManageChannels) {
		writeErr(w, http.StatusForbidden, "Sıralama değiştirmek için 'Kanalları Yönet' yetkisi gerekir.")
		return
	}
	var req struct {
		Categories []struct {
			ID       int `json:"id"`
			Position int `json:"position"`
		} `json:"categories"`
		Channels []struct {
			ID         int `json:"id"`
			CategoryID int `json:"category_id"`
			Position   int `json:"position"`
		} `json:"channels"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz sıralama verisi.")
		return
	}
	validCats := make(map[int]bool)
	for _, cat := range fetchCommunityCategories(comm.ID) {
		validCats[cat.ID] = true
	}
	tx, err := db.Begin()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Sıralama başlatılamadı.")
		return
	}
	for _, c := range req.Categories {
		if validCats[c.ID] {
			_, _ = tx.Exec("UPDATE community_categories SET position = ? WHERE id = ? AND community_id = ?", c.Position, c.ID, comm.ID)
		}
	}
	for _, ch := range req.Channels {
		catID := ch.CategoryID
		if catID != 0 && !validCats[catID] {
			catID = 0
		}
		_, _ = tx.Exec("UPDATE community_channels SET category_id = ?, position = ? WHERE id = ? AND community_id = ?", catID, ch.Position, ch.ID, comm.ID)
	}
	if err := tx.Commit(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Sıralama kaydedilemedi.")
		return
	}
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}

func handleCommunityRolesRoute(w http.ResponseWriter, r *http.Request, comm model.Community, parts []string, me string) {
	if me == "" || comm.OwnerUsername != me {
		writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu rolleri yönetebilir.")
		return
	}
	_ = ensureEveryoneRole(comm.ID)
	if len(parts) == 3 && parts[2] == "reorder" {
		handleCommunityRolesReorder(w, r, comm, me)
		return
	}
	if len(parts) == 2 && r.Method == http.MethodPost {
		var req struct {
			Name        string `json:"name"`
			Color       string `json:"color"`
			Hoist       bool   `json:"hoist"`
			Permissions int64  `json:"permissions"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		name := strings.TrimSpace(req.Name)
		if len([]rune(name)) < 1 || len([]rune(name)) > 50 {
			writeErr(w, http.StatusBadRequest, "Rol adı 1-50 karakter olmalıdır.")
			return
		}
		color := strings.TrimSpace(req.Color)
		if color == "" {
			color = "#7C9BFF"
		}
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), 0) FROM community_roles WHERE community_id = ?", comm.ID).Scan(&maxPos)
		_, err := db.Exec("INSERT INTO community_roles (community_id, name, color, hoist, position, permissions, is_everyone) VALUES (?, ?, ?, ?, ?, ?, 0)",
			comm.ID, name, color, req.Hoist, maxPos+1, req.Permissions&model.PermAll)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Rol oluşturulamadı.")
			return
		}
		writeAuditLog(comm.ID, me, "role_create", name, "")
		hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
		detail, _ := fetchCommunityDetail(comm.PublicID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	if len(parts) >= 3 {
		roleID, _ := strconv.Atoi(parts[2])
		var isEvery bool
		if db.QueryRow("SELECT is_everyone FROM community_roles WHERE id = ? AND community_id = ?", roleID, comm.ID).Scan(&isEvery) != nil {
			writeErr(w, http.StatusNotFound, "Rol bulunamadı.")
			return
		}
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			var req struct {
				Name        string `json:"name"`
				Color       string `json:"color"`
				Hoist       *bool  `json:"hoist"`
				Position    *int   `json:"position"`
				Permissions *int64 `json:"permissions"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if isEvery {
				if req.Permissions != nil {
					_, _ = db.Exec("UPDATE community_roles SET permissions = ? WHERE id = ? AND community_id = ?", (*req.Permissions)&model.PermAll, roleID, comm.ID)
				}
			} else {
				if name := strings.TrimSpace(req.Name); name != "" && len([]rune(name)) <= 50 {
					_, _ = db.Exec("UPDATE community_roles SET name = ? WHERE id = ?", name, roleID)
				}
				if col := strings.TrimSpace(req.Color); col != "" {
					_, _ = db.Exec("UPDATE community_roles SET color = ? WHERE id = ?", col, roleID)
				}
				if req.Hoist != nil {
					_, _ = db.Exec("UPDATE community_roles SET hoist = ? WHERE id = ?", *req.Hoist, roleID)
				}
				if req.Position != nil {
					_, _ = db.Exec("UPDATE community_roles SET position = ? WHERE id = ?", *req.Position, roleID)
				}
				if req.Permissions != nil {
					_, _ = db.Exec("UPDATE community_roles SET permissions = ? WHERE id = ?", (*req.Permissions)&model.PermAll, roleID)
				}
			}
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			detail, _ := fetchCommunityDetail(comm.PublicID, me)
			writeJSON(w, http.StatusOK, detail)
			return
		}
		if r.Method == http.MethodDelete {
			if isEvery {
				writeErr(w, http.StatusBadRequest, "@everyone rolü silinemez.")
				return
			}
			_, _ = db.Exec("DELETE FROM community_channel_overwrites WHERE role_id = ?", roleID)
			_, _ = db.Exec("DELETE FROM community_member_roles WHERE role_id = ? AND community_id = ?", roleID, comm.ID)
			_, _ = db.Exec("DELETE FROM community_roles WHERE id = ? AND community_id = ?", roleID, comm.ID)
			writeAuditLog(comm.ID, me, "role_delete", strconv.Itoa(roleID), "")
			hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
			detail, _ := fetchCommunityDetail(comm.PublicID, me)
			writeJSON(w, http.StatusOK, detail)
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleCommunityMemberRolesRoute(w http.ResponseWriter, r *http.Request, comm model.Community, parts []string, me string) {
	if r.Method != http.MethodPost && r.Method != http.MethodPut {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	if me == "" || comm.OwnerUsername != me {
		writeErr(w, http.StatusForbidden, "Yalnızca topluluk kurucusu üye rolleri atayabilir.")
		return
	}
	if len(parts) < 4 || parts[3] != "roles" {
		writeErr(w, http.StatusNotFound, "Üye uç noktası bulunamadı.")
		return
	}
	target := strings.ToLower(strings.TrimSpace(parts[2]))
	if !isCommunityMember(comm.ID, target) {
		writeErr(w, http.StatusNotFound, "Üye bu toplulukta değil.")
		return
	}
	var req struct {
		RoleID   int   `json:"role_id"`
		Assigned *bool `json:"assigned"`
		RoleIDs  []int `json:"role_ids"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.RoleID > 0 {
		var isEvery bool
		if db.QueryRow("SELECT is_everyone FROM community_roles WHERE id = ? AND community_id = ?", req.RoleID, comm.ID).Scan(&isEvery) != nil || isEvery {
			writeErr(w, http.StatusBadRequest, "Geçersiz rol.")
			return
		}
		assign := req.Assigned == nil || *req.Assigned
		if assign {
			_, _ = db.Exec("INSERT IGNORE INTO community_member_roles (community_id, username, role_id) VALUES (?, ?, ?)", comm.ID, target, req.RoleID)
		} else {
			_, _ = db.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ? AND role_id = ?", comm.ID, target, req.RoleID)
		}
	} else if req.RoleIDs != nil {
		tx, err := db.Begin()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Roller güncellenemedi.")
			return
		}
		_, _ = tx.Exec("DELETE FROM community_member_roles WHERE community_id = ? AND username = ?", comm.ID, target)
		for _, rid := range req.RoleIDs {
			var isEvery bool
			if tx.QueryRow("SELECT is_everyone FROM community_roles WHERE id = ? AND community_id = ?", rid, comm.ID).Scan(&isEvery) == nil && !isEvery {
				_, _ = tx.Exec("INSERT IGNORE INTO community_member_roles (community_id, username, role_id) VALUES (?, ?, ?)", comm.ID, target, rid)
			}
		}
		_ = tx.Commit()
	}
	hub.BroadcastToCommunity(comm.ID, "community_changed", map[string]string{"public_id": comm.PublicID})
	detail, _ := fetchCommunityDetail(comm.PublicID, me)
	writeJSON(w, http.StatusOK, detail)
}
