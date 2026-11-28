package server

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"wave/internal/textutil"
)

var serverStartTime = time.Now()

type StatusComponentSnap struct {
	Key       string `json:"key"`
	Name      string `json:"name"`
	Desc      string `json:"description"`
	Status    string `json:"status"` // "operational" | "degraded" | "outage"
	LatencyMs int    `json:"latency_ms"`
	Detail    string `json:"detail"`
}

type StatusLatencyPoint struct {
	Time   string `json:"time"`
	ApiMs  int    `json:"api_ms"`
	DbMs   int    `json:"db_ms"`
	Online int    `json:"online"`
}

type StatusIncident struct {
	ID        int    `json:"id"`
	Title     string `json:"title"`
	Status    string `json:"status"`    // "investigating" | "identified" | "monitoring" | "resolved" | "maintenance"
	Impact    string `json:"impact"`    // "minor" | "major" | "critical" | "maintenance"
	Component string `json:"component"` // "all" | "api" | "database" | "gateway" | "voice" | "realtime" | "media"
	Message   string `json:"message"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

type AdminLogEntry struct {
	ID        int64  `json:"id"`
	Category  string `json:"category"`
	Action    string `json:"action"`
	Actor     string `json:"actor"`
	Target    string `json:"target"`
	Details   string `json:"details"`
	CreatedAt string `json:"created_at"`
}

type AdminSSEClient struct {
	ch chan string
}

var (
	statusMu         sync.RWMutex
	statusComponents = []StatusComponentSnap{}
	statusPoints     = []StatusLatencyPoint{}
	lastCheckAt      time.Time
	lastUploadsMu    sync.Mutex
	lastUploadsScan  time.Time
	cachedUploadsMB  float64
	cachedUploadsCnt int

	adminStreamMu      sync.Mutex
	adminStreamClients = make(map[*AdminSSEClient]bool)
)

func broadcastAdminEvent(eventType string, payload any) {
	b, err := json.Marshal(map[string]any{"type": eventType, "data": payload})
	if err != nil {
		return
	}
	msg := fmt.Sprintf("data: %s\n\n", b)
	adminStreamMu.Lock()
	for cl := range adminStreamClients {
		select {
		case cl.ch <- msg:
		default:
		}
	}
	adminStreamMu.Unlock()
}

// recordAdminLog permanently writes a platform activity record to MariaDB (never reset)
// and pushes it live to any open Admin Panel dashboard.
func recordAdminLog(category, action, actor, target, details string) {
	if db == nil {
		return
	}
	cat := textutil.TruncateRunes(strings.TrimSpace(category), 32)
	act := textutil.TruncateRunes(strings.TrimSpace(action), 64)
	ac := textutil.TruncateRunes(strings.TrimSpace(actor), 64)
	tg := textutil.TruncateRunes(strings.TrimSpace(target), 128)
	dt := textutil.TruncateRunes(strings.TrimSpace(details), 500)
	go func() {
		res, err := db.Exec(`INSERT INTO admin_activity_logs (category, action, actor, target, details) VALUES (?, ?, ?, ?, ?)`, cat, act, ac, tg, dt)
		if err != nil {
			return
		}
		id, _ := res.LastInsertId()
		broadcastAdminEvent("admin_log", AdminLogEntry{
			ID: id, Category: cat, Action: act, Actor: ac, Target: tg, Details: dt,
			CreatedAt: time.Now().Format("02.01.2006 15:04:05"),
		})
	}()
}

func getUploadsDiskSummary() (float64, int) {
	lastUploadsMu.Lock()
	defer lastUploadsMu.Unlock()
	if time.Since(lastUploadsScan) < 45*time.Second && lastUploadsScan.Unix() > 0 {
		return cachedUploadsMB, cachedUploadsCnt
	}
	var total int64
	var cnt int
	_ = filepath.WalkDir(uploadsRootDir, func(_ string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if info, err := d.Info(); err == nil {
			total += info.Size()
			cnt++
		}
		return nil
	})
	cachedUploadsMB = math.Round((float64(total)/(1024*1024))*10) / 10
	cachedUploadsCnt = cnt
	lastUploadsScan = time.Now()
	return cachedUploadsMB, cachedUploadsCnt
}

func collectDiskInfo() map[string]any {
	drive, totalB, freeB := getOSDiskStats(".")
	usedB := uint64(0)
	if totalB > freeB {
		usedB = totalB - freeB
	}
	toGB := func(b uint64) float64 { return math.Round((float64(b)/(1024*1024*1024))*10) / 10 }
	pct := 0.0
	if totalB > 0 {
		pct = math.Round((float64(usedB)/float64(totalB))*1000) / 10
	}
	upMB, upCnt := getUploadsDiskSummary()
	return map[string]any{
		"drive":         drive,
		"total_gb":      toGB(totalB),
		"used_gb":       toGB(usedB),
		"free_gb":       toGB(freeB),
		"used_pct":      pct,
		"uploads_mb":    upMB,
		"uploads_files": upCnt,
	}
}

func runHealthProbe() []StatusComponentSnap {
	t0 := time.Now()
	dbErr := db.Ping()
	dbMs := int(time.Since(t0).Milliseconds())
	if dbMs < 1 {
		dbMs = 1
	}
	dbStatus := "operational"
	dbDetail := fmt.Sprintf("MariaDB yanıt süresi %d ms", dbMs)
	if dbErr != nil {
		dbStatus = "outage"
		dbDetail = "Veritabanı bağlantısı kurulamadı"
	} else if dbMs > 180 {
		dbStatus = "degraded"
		dbDetail = fmt.Sprintf("Yüksek DB gecikmesi (%d ms)", dbMs)
	}

	sseCount, onlineUsers, voiceUsers, voiceChs := hub.GetTrafficCounts()
	onlineBots := 0
	if botGW != nil {
		botGW.mu.RLock()
		onlineBots = len(botGW.sessions)
		botGW.mu.RUnlock()
	}

	disk := collectDiskInfo()
	usedPct, _ := disk["used_pct"].(float64)
	mediaStatus := "operational"
	mediaDetail := fmt.Sprintf("Disk kullanımı %%%.1f · %.1f GB boş", usedPct, disk["free_gb"])
	if _, err := os.Stat(uploadsRootDir); err != nil {
		mediaStatus = "degraded"
		mediaDetail = "uploads dizini erişilemiyor"
	} else if usedPct > 94 {
		mediaStatus = "degraded"
		mediaDetail = fmt.Sprintf("Disk doluluk uyarısı (%%%.1f)", usedPct)
	}

	apiMs := 1
	if dbMs > 2 {
		apiMs = int(math.Max(1, float64(dbMs)/2))
	}

	snaps := []StatusComponentSnap{
		{Key: "api", Name: "Ana API & Web Platformu", Desc: "HTTP/2 Go backend, kimlik doğrulama ve topluluk servisleri", Status: "operational", LatencyMs: apiMs, Detail: fmt.Sprintf("Çalışma süresi %d dk · %d goroutine", int(time.Since(serverStartTime).Minutes()), runtime.NumGoroutine())},
		{Key: "database", Name: "Veritabanı Kümesi (MariaDB)", Desc: "Mesajlar, üyeler, roller ve kalıcı kayıt depolama", Status: dbStatus, LatencyMs: dbMs, Detail: dbDetail},
		{Key: "realtime", Name: "Canlı Mesajlaşma & SSE Akışı", Desc: "Anlık sohbet, bildirim ve senkronizasyon motoru", Status: "operational", LatencyMs: apiMs, Detail: fmt.Sprintf("%d aktif SSE akışı · %d çevrimiçi kullanıcı", sseCount, onlineUsers)},
		{Key: "voice", Name: "Sesli Kanallar & WebRTC / TURN", Desc: "Düşük gecikmeli ses, ekran paylaşımı ve bot ses rölesi", Status: "operational", LatencyMs: apiMs + 2, Detail: fmt.Sprintf("%d aktif sesli kanal · %d katılımcı", voiceChs, voiceUsers)},
		{Key: "gateway", Name: "Bot WebSocket Gateway v2", Desc: "Bot olay akışı, slash komutları ve etkileşim motoru", Status: "operational", LatencyMs: apiMs + 1, Detail: fmt.Sprintf("%d çevrimiçi bot bağlı", onlineBots)},
		{Key: "media", Name: "Medya, Görsel & Dosya Depolama", Desc: "Avatarlar, rozetler, özel emojiler ve sohbet ekleri", Status: mediaStatus, LatencyMs: apiMs, Detail: mediaDetail},
	}

	now := time.Now()
	dayKey := now.Format("2006-01-02")
	statusMu.Lock()
	statusComponents = snaps
	lastCheckAt = now
	statusPoints = append(statusPoints, StatusLatencyPoint{Time: now.Format("15:04"), ApiMs: apiMs, DbMs: dbMs, Online: onlineUsers})
	if len(statusPoints) > 60 {
		statusPoints = statusPoints[len(statusPoints)-60:]
	}
	statusMu.Unlock()

	if dbErr == nil {
		for _, sc := range snaps {
			okInc, failInc := 1, 0
			if sc.Status != "operational" {
				okInc, failInc = 0, 1
			}
			_, _ = db.Exec(`INSERT INTO status_daily_history (day_key, component, ok_checks, fail_checks, avg_ms)
				VALUES (?, ?, ?, ?, ?)
				ON DUPLICATE KEY UPDATE
					avg_ms = ROUND((avg_ms * (ok_checks + fail_checks) + VALUES(avg_ms)) / (ok_checks + fail_checks + 1)),
					ok_checks = ok_checks + VALUES(ok_checks),
					fail_checks = fail_checks + VALUES(fail_checks)`,
				dayKey, sc.Key, okInc, failInc, sc.LatencyMs)
		}
	}
	return snaps
}

func StartStatusMonitor() {
	runHealthProbe()
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			snaps := runHealthProbe()
			for _, sc := range snaps {
				if sc.Status == "outage" {
					recordAdminLog("system", "status_outage", "monitor", sc.Key, sc.Detail)
				}
			}
		}
	}()
}

func serveStatusPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	absPublic, _ := filepath.Abs(webRootDir)
	http.ServeFile(w, r, filepath.Join(absPublic, "status.html"))
}

func fetchStatusIncidents(limit int) []StatusIncident {
	out := []StatusIncident{}
	rows, err := db.Query(`SELECT id, title, status, impact, component, COALESCE(message, ''),
		DATE_FORMAT(created_at, '%d.%m.%Y %H:%i'), DATE_FORMAT(updated_at, '%d.%m.%Y %H:%i')
		FROM status_incidents ORDER BY FIELD(status, 'investigating', 'identified', 'monitoring', 'maintenance', 'resolved'), id DESC LIMIT ?`, limit)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var inc StatusIncident
		if rows.Scan(&inc.ID, &inc.Title, &inc.Status, &inc.Impact, &inc.Component, &inc.Message, &inc.CreatedAt, &inc.UpdatedAt) == nil {
			out = append(out, inc)
		}
	}
	return out
}

func handlePublicStatusAPI(w http.ResponseWriter, r *http.Request) {
	statusMu.RLock()
	comps := append([]StatusComponentSnap(nil), statusComponents...)
	pts := append([]StatusLatencyPoint(nil), statusPoints...)
	checkedAt := lastCheckAt
	statusMu.RUnlock()
	if len(comps) == 0 {
		comps = runHealthProbe()
		checkedAt = time.Now()
	}

	// Build 90-day daily history map per component
	type dayCell struct {
		Day    string  `json:"day"`
		Status string  `json:"status"` // "operational"|"degraded"|"outage"|"nodata"
		Uptime float64 `json:"uptime"`
		AvgMs  int     `json:"avg_ms"`
	}
	histByComp := map[string]map[string]dayCell{}
	rows, err := db.Query(`SELECT day_key, component, ok_checks, fail_checks, avg_ms
		FROM status_daily_history WHERE day_key >= DATE_SUB(CURDATE(), INTERVAL 89 DAY)`)
	if err == nil {
		for rows.Next() {
			var dk, cp string
			var okC, failC, avgMs int
			if rows.Scan(&dk, &cp, &okC, &failC, &avgMs) == nil {
				if histByComp[cp] == nil {
					histByComp[cp] = map[string]dayCell{}
				}
				tot := okC + failC
				up := 100.0
				st := "operational"
				if tot > 0 {
					up = math.Round((float64(okC)/float64(tot))*10000) / 100
					if up < 90 {
						st = "outage"
					} else if up < 99.5 {
						st = "degraded"
					}
				}
				histByComp[cp][dk] = dayCell{Day: dk, Status: st, Uptime: up, AvgMs: avgMs}
			}
		}
		rows.Close()
	}

	incidents := fetchStatusIncidents(25)
	activeIncByComp := map[string]string{}
	overall := "operational"
	for _, inc := range incidents {
		if inc.Status == "resolved" {
			continue
		}
		sev := "degraded"
		if inc.Impact == "critical" || inc.Impact == "major" {
			sev = "outage"
		}
		if inc.Component == "all" {
			if sev == "outage" || overall == "operational" {
				overall = sev
			}
		} else {
			activeIncByComp[inc.Component] = sev
		}
	}

	now := time.Now()
	enriched := make([]map[string]any, 0, len(comps))
	for _, sc := range comps {
		effStatus := sc.Status
		if ov, ok := activeIncByComp[sc.Key]; ok && effStatus == "operational" {
			effStatus = ov
		}
		if effStatus == "outage" {
			overall = "outage"
		} else if effStatus == "degraded" && overall == "operational" {
			overall = "degraded"
		}
		days := make([]dayCell, 0, 90)
		var sumUp float64
		var cntUp int
		for d := 89; d >= 0; d-- {
			dk := now.AddDate(0, 0, -d).Format("2006-01-02")
			if c, ok := histByComp[sc.Key][dk]; ok {
				days = append(days, c)
				sumUp += c.Uptime
				cntUp++
			} else {
				days = append(days, dayCell{Day: dk, Status: "nodata", Uptime: 100, AvgMs: 0})
			}
		}
		avgUp := 100.0
		if cntUp > 0 {
			avgUp = math.Round((sumUp/float64(cntUp))*100) / 100
		}
		enriched = append(enriched, map[string]any{
			"key": sc.Key, "name": sc.Name, "description": sc.Desc,
			"status": effStatus, "latency_ms": sc.LatencyMs, "detail": sc.Detail,
			"uptime_pct": avgUp, "days": days,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"overall":    overall,
		"uptime_sec": int64(time.Since(serverStartTime).Seconds()),
		"checked_at": checkedAt.Format("02.01.2006 15:04:05"),
		"components": enriched,
		"points":     pts,
		"incidents":  incidents,
	})
}

func handleAdminTraffic(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 2 && parts[1] == "voice-kick" && r.Method == http.MethodPost {
		var req struct {
			Username string `json:"username"`
			CommID   int    `json:"community_id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		target := strings.ToLower(strings.TrimSpace(req.Username))
		if target == "" {
			writeErr(w, http.StatusBadRequest, "Kullanıcı adı gerekli.")
			return
		}
		var cID, chID int
		if req.CommID > 0 {
			cID, chID = hub.LeaveVoiceInCommunity(target, req.CommID)
		}
		if chID <= 0 {
			cID, chID = hub.LeaveVoice(target)
		}
		if chID > 0 {
			botAudioRelay.StopForBot(chID, target)
			hub.ClearVoiceAudioByBot(chID, target)
			hub.BroadcastToCommunity(cID, "voice_bot_stop", map[string]any{"community_id": cID, "channel_id": chID, "bot_username": target})
			hub.BroadcastToCommunity(cID, "voice_roster", map[string]any{"community_id": cID, "channel_id": chID, "participants": hub.GetChannelVoice(chID)})
			hub.SendToUsers([]string{target}, "voice_kicked", map[string]any{"community_id": cID, "channel_id": chID, "by": "admin"})
			recordAdminLog("system", "admin_voice_kick", "admin", target, fmt.Sprintf("Kanal #%d bağlantısı kesildi", chID))
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "kicked"})
		return
	}

	t0 := time.Now()
	_ = db.Ping()
	dbMs := int(time.Since(t0).Milliseconds())
	if dbMs < 1 {
		dbMs = 1
	}

	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	sseClients, onlineUsers, voiceUsers, voiceChs := hub.GetTrafficCounts()
	onlineBots := 0
	if botGW != nil {
		botGW.mu.RLock()
		onlineBots = len(botGW.sessions)
		botGW.mu.RUnlock()
	}
	var activeRooms int
	_ = db.QueryRow("SELECT COUNT(*) FROM rooms").Scan(&activeRooms)

	// Build rich live voice roster across ALL communities
	rawVoice := hub.SnapshotAllVoice()
	chMeta := map[int][3]string{} // chID -> [commName, commPub, chName]
	if len(rawVoice) > 0 {
		ids := make([]string, 0, len(rawVoice))
		for chID := range rawVoice {
			ids = append(ids, strconv.Itoa(chID))
		}
		q := "SELECT ch.id, c.name, c.public_id, ch.name FROM community_channels ch JOIN communities c ON c.id = ch.community_id WHERE ch.id IN (" + strings.Join(ids, ",") + ")"
		if rows, err := db.Query(q); err == nil {
			for rows.Next() {
				var id int
				var cn, cp, chn string
				if rows.Scan(&id, &cn, &cp, &chn) == nil {
					chMeta[id] = [3]string{cn, cp, chn}
				}
			}
			rows.Close()
		}
	}
	voiceList := []map[string]any{}
	for chID, entry := range rawVoice {
		meta := chMeta[chID]
		for _, p := range entry.Participants {
			voiceList = append(voiceList, map[string]any{
				"community_id":        entry.CommunityID,
				"community_name":      firstNonEmpty(meta[0], fmt.Sprintf("Topluluk #%d", entry.CommunityID)),
				"community_public_id": meta[1],
				"channel_id":          chID,
				"channel_name":        firstNonEmpty(meta[2], fmt.Sprintf("Ses #%d", chID)),
				"username":            p.Username,
				"display_name":        p.DisplayName,
				"avatar_url":          p.AvatarURL,
				"avatar_color":        p.AvatarColor,
				"is_bot":              p.IsBot,
				"muted":               p.Muted || p.ServerMuted,
				"deafened":            p.Deafened || p.ServerDeafened,
				"screen_sharing":      p.ScreenSharing,
			})
		}
	}
	sort.Slice(voiceList, func(i, j int) bool {
		return fmt.Sprint(voiceList[i]["community_name"], voiceList[i]["channel_id"], voiceList[i]["username"]) <
			fmt.Sprint(voiceList[j]["community_name"], voiceList[j]["channel_id"], voiceList[j]["username"])
	})

	statusMu.RLock()
	comps := append([]StatusComponentSnap(nil), statusComponents...)
	statusMu.RUnlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"system": map[string]any{
			"uptime_sec":            int64(time.Since(serverStartTime).Seconds()),
			"db_ping_ms":            dbMs,
			"goroutines":            runtime.NumGoroutine(),
			"ram_alloc_mb":          math.Round((float64(mem.Alloc)/(1024*1024))*10) / 10,
			"ram_sys_mb":            math.Round((float64(mem.Sys)/(1024*1024))*10) / 10,
			"sse_clients":           sseClients,
			"online_users":          onlineUsers,
			"online_bots":           onlineBots,
			"active_voice_users":    voiceUsers,
			"active_voice_channels": voiceChs,
			"active_rooms":          activeRooms,
		},
		"disk":         collectDiskInfo(),
		"voice_active": voiceList,
		"components":   comps,
		"incidents":    fetchStatusIncidents(20),
	})
}

func handleAdminLogs(w http.ResponseWriter, r *http.Request) {
	cat := strings.TrimSpace(r.URL.Query().Get("category"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	beforeID, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 200 {
		limit = 80
	}
	where := []string{"1=1"}
	args := []any{}
	if cat != "" && cat != "all" {
		where = append(where, "category = ?")
		args = append(args, cat)
	}
	if q != "" {
		like := "%" + q + "%"
		where = append(where, "(action LIKE ? OR actor LIKE ? OR target LIKE ? OR details LIKE ?)")
		args = append(args, like, like, like, like)
	}
	if beforeID > 0 {
		where = append(where, "id < ?")
		args = append(args, beforeID)
	}
	args = append(args, limit)
	rows, err := db.Query(`SELECT id, category, action, actor, target, COALESCE(details, ''), DATE_FORMAT(created_at, '%d.%m.%Y %H:%i:%s')
		FROM admin_activity_logs WHERE `+strings.Join(where, " AND ")+` ORDER BY id DESC LIMIT ?`, args...)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer rows.Close()
	list := []AdminLogEntry{}
	for rows.Next() {
		var e AdminLogEntry
		if rows.Scan(&e.ID, &e.Category, &e.Action, &e.Actor, &e.Target, &e.Details, &e.CreatedAt) == nil {
			list = append(list, e)
		}
	}
	var total int64
	_ = db.QueryRow("SELECT COUNT(*) FROM admin_activity_logs").Scan(&total)
	writeJSON(w, http.StatusOK, map[string]any{"logs": list, "total": total})
}

func handleAdminIncidents(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 1 && r.Method == http.MethodGet {
		writeJSON(w, http.StatusOK, fetchStatusIncidents(30))
		return
	}
	if len(parts) == 1 && r.Method == http.MethodPost {
		var req StatusIncident
		if json.NewDecoder(r.Body).Decode(&req) != nil || strings.TrimSpace(req.Title) == "" {
			writeErr(w, http.StatusBadRequest, "Olay başlığı gereklidir.")
			return
		}
		if req.Status == "" {
			req.Status = "investigating"
		}
		if req.Impact == "" {
			req.Impact = "minor"
		}
		if req.Component == "" {
			req.Component = "all"
		}
		res, err := db.Exec("INSERT INTO status_incidents (title, status, impact, component, message) VALUES (?, ?, ?, ?, ?)",
			textutil.TruncateRunes(strings.TrimSpace(req.Title), 160), req.Status, req.Impact, req.Component, textutil.TruncateRunes(strings.TrimSpace(req.Message), 1000))
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Olay eklenemedi.")
			return
		}
		id, _ := res.LastInsertId()
		recordAdminLog("system", "status_incident_create", "admin", req.Title, fmt.Sprintf("%s / %s", req.Status, req.Impact))
		writeJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "created"})
		return
	}
	if len(parts) == 2 {
		id, _ := strconv.Atoi(parts[1])
		if r.Method == http.MethodPut || r.Method == http.MethodPatch {
			var req StatusIncident
			_ = json.NewDecoder(r.Body).Decode(&req)
			_, _ = db.Exec("UPDATE status_incidents SET status=?, impact=?, message=? WHERE id=?", req.Status, req.Impact, textutil.TruncateRunes(strings.TrimSpace(req.Message), 1000), id)
			recordAdminLog("system", "status_incident_update", "admin", fmt.Sprintf("Incident #%d", id), req.Status)
			writeJSON(w, http.StatusOK, map[string]string{"status": "updated"})
			return
		}
		if r.Method == http.MethodDelete {
			_, _ = db.Exec("DELETE FROM status_incidents WHERE id = ?", id)
			recordAdminLog("system", "status_incident_delete", "admin", fmt.Sprintf("Incident #%d", id), "")
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handleAdminStreamSSE(w http.ResponseWriter, r *http.Request) {
	tok := strings.TrimSpace(r.URL.Query().Get("token"))
	if tok == "" {
		tok = strings.TrimSpace(r.Header.Get("X-Admin-Token"))
	}
	adminSessMu.RLock()
	exp, ok := adminSess[tok]
	adminSessMu.RUnlock()
	if !ok || time.Now().After(exp) {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	flusher, ok := w.(http.Flusher)
	if !ok {
		return
	}
	cl := &AdminSSEClient{ch: make(chan string, 64)}
	adminStreamMu.Lock()
	adminStreamClients[cl] = true
	adminStreamMu.Unlock()
	defer func() {
		adminStreamMu.Lock()
		delete(adminStreamClients, cl)
		adminStreamMu.Unlock()
	}()
	_, _ = fmt.Fprintf(w, "data: {\"type\":\"connected\"}\n\n")
	flusher.Flush()
	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case msg := <-cl.ch:
			_, _ = fmt.Fprint(w, msg)
			flusher.Flush()
		case <-ticker.C:
			_, _ = fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}
