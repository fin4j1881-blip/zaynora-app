package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"wave/internal/media"
	"wave/internal/model"
)

var (
	searchRateMu   sync.Mutex
	searchAttempts = make(map[string][]time.Time)
)

func checkSearchRateLimit(r *http.Request) bool {
	key := currentUsername(r)
	if key == "" {
		key = "ip:" + strings.Split(r.RemoteAddr, ":")[0]
	} else {
		key = "u:" + key
	}

	now := time.Now()
	searchRateMu.Lock()
	defer searchRateMu.Unlock()

	var recent []time.Time
	for _, ts := range searchAttempts[key] {
		if now.Sub(ts) < 15*time.Second {
			recent = append(recent, ts)
		}
	}
	if len(recent) > 0 && now.Sub(recent[len(recent)-1]) < 650*time.Millisecond {
		searchAttempts[key] = recent
		return false
	}
	if len(recent) >= 6 {
		searchAttempts[key] = recent
		return false
	}
	recent = append(recent, now)
	searchAttempts[key] = recent
	return true
}

func handleYouTubeSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		writeJSON(w, http.StatusOK, []model.YouTubeResult{})
		return
	}
	if !media.IsYouTubeCached(q) && !checkSearchRateLimit(r) {
		writeErr(w, http.StatusTooManyRequests, "Çok hızlı arama yapıyorsun, birkaç saniye bekle.")
		return
	}
	results, err := media.SearchYouTube(q)
	if err != nil && len(results) == 0 {
		writeErr(w, http.StatusBadGateway, "YouTube araması şu anda yanıt vermedi.")
		return
	}
	if results == nil {
		results = []model.YouTubeResult{}
	}
	writeJSON(w, http.StatusOK, results)
}

func handleGifs(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if !media.IsKlipyCached(q) && !checkSearchRateLimit(r) {
		writeErr(w, http.StatusTooManyRequests, "Çok hızlı arama yapıyorsun, birkaç saniye bekle.")
		return
	}
	items, err := media.FetchKlipyGifs(q, currentUsername(r))
	if err != nil && len(items) == 0 {
		writeErr(w, http.StatusBadGateway, "GIF servisine ulaşılamadı.")
		return
	}
	writeJSON(w, http.StatusOK, items)
}

func handleNowPlaying(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Dinlediğinizi paylaşmak için giriş yapın.")
		return
	}
	cur, err := fetchUserByUsername(uname)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}
	var req struct {
		URL         string `json:"url"`
		MediaID     string `json:"media_id"`
		Title       string `json:"title"`
		Author      string `json:"author"`
		Thumb       string `json:"thumb"`
		Duration    string `json:"duration"`
		DurationSec int    `json:"duration_sec"`
		PositionSec int    `json:"position_sec"`
		IsPaused    bool   `json:"is_paused"`
		Clear       bool   `json:"clear"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz medya isteği.")
		return
	}
	followers := hub.GetListenFollowers(uname)
	if req.Clear || (!cur.ShareActivity && len(followers) == 0) || cur.Status == "offline" {
		_, _ = db.Exec(`UPDATE users SET media_id='', media_title='', media_author='', media_thumb='', media_duration='',
			media_started_at=0, media_duration_sec=0, media_position_sec=0, media_is_paused=0, media_started_at_ms=0 WHERE username=?`, uname)
		u, _ := fetchUserByUsername(uname)
		hub.Broadcast("users_changed", map[string]string{"username": uname})
		if len(followers) > 0 {
			hub.SendToUsers(followers, "listen_sync_playback", map[string]any{
				"host":  uname,
				"clear": true,
			})
		}
		writeJSON(w, http.StatusOK, map[string]any{"user": u, "reward": 0, "shared": false})
		return
	}
	vid := strings.TrimSpace(req.MediaID)
	if vid == "" {
		vid = media.ExtractYouTubeID(req.URL)
	}
	if vid == "" {
		writeErr(w, http.StatusBadRequest, "Geçerli bir YouTube bağlantısı veya videosu seçin.")
		return
	}
	title, author, thumb, dur := strings.TrimSpace(req.Title), strings.TrimSpace(req.Author), strings.TrimSpace(req.Thumb), strings.TrimSpace(req.Duration)
	if title == "" {
		meta := media.ResolveYouTubeMeta(vid)
		title, author, thumb = meta.Title, meta.Author, meta.Thumb
		if dur == "" {
			dur = meta.Duration
		}
	}
	if thumb == "" {
		thumb = fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid)
	}
	if author == "" {
		author = "YouTube"
	}
	posSec := max(0, req.PositionSec)
	durSec := max(0, req.DurationSec)
	startedMs := time.Now().UnixMilli() - int64(posSec)*1000
	_, err = db.Exec(`UPDATE users SET media_id=?, media_title=?, media_author=?, media_thumb=?, media_duration=?,
		media_started_at=?, media_duration_sec=?, media_position_sec=?, media_is_paused=?, media_started_at_ms=? WHERE username=?`,
		vid, title, author, thumb, dur, startedMs/1000, durSec, posSec, req.IsPaused, startedMs, uname)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Medya güncellenemedi.")
		return
	}
	if !req.IsPaused {
		recordListen(uname, vid, title, author, thumb)
	}
	u, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	if followers := hub.GetListenFollowers(uname); len(followers) > 0 {
		hub.SendToUsers(followers, "listen_sync_playback", map[string]any{
			"host":          uname,
			"media_id":      u.MediaID,
			"title":         u.MediaTitle,
			"author":        u.MediaAuthor,
			"thumb":         u.MediaThumb,
			"duration":      u.MediaDuration,
			"duration_sec":  u.MediaDurationSec,
			"position_sec":  u.MediaPositionSec,
			"is_paused":     u.MediaIsPaused,
			"started_at_ms": u.MediaStartedAtMs,
			"clear":         false,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u, "reward": 0, "shared": true})
}
