package server

import (
	"encoding/json"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"wave/internal/media"
	"wave/internal/model"
	"wave/internal/textutil"
)

var (
	linkCacheMu sync.RWMutex
	linkCache   = make(map[string]cachedPreview)
	inviteRe    = regexp.MustCompile(`/davet/([A-Za-z0-9_-]{3,24})`)
	ogTitleRe   = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']+)["']`)
	ogDescRe    = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]+content=["']([^"']+)["']`)
	ogImgRe     = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']`)
	ogSiteRe    = regexp.MustCompile(`(?is)<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']`)
	htmlTitleRe = regexp.MustCompile(`(?is)<title[^>]*>([^<]+)</title>`)
)

type cachedPreview struct {
	Data map[string]any
	Exp  time.Time
}

func handleLinkPreview(w http.ResponseWriter, r *http.Request) {
	rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
	if rawURL == "" {
		writeErr(w, http.StatusBadRequest, "url gerekli")
		return
	}
	me := currentUsername(r)
	// 1. ZAYNORA Invite Link
	if m := inviteRe.FindStringSubmatch(rawURL); len(m) == 2 {
		code := m[1]
		var c model.Community
		err := db.QueryRow(`SELECT id, public_id, invite_code, name, description, icon_color, icon_url, banner_url,
			(SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = communities.id),
			(SELECT COUNT(*) FROM community_members cm JOIN users u ON u.username = cm.username WHERE cm.community_id = communities.id AND u.status IN ('online','dnd'))
			FROM communities WHERE UPPER(invite_code) = UPPER(?) OR UPPER(public_id) = UPPER(?) LIMIT 1`, code, code).
			Scan(&c.ID, &c.PublicID, &c.InviteCode, &c.Name, &c.Description, &c.IconColor, &c.IconURL, &c.BannerURL, &c.MembersCount, &c.BoostCount)
		if err != nil {
			writeErr(w, http.StatusNotFound, "Davet bulunamadı")
			return
		}
		isMem := false
		if me != "" {
			var cnt int
			if db.QueryRow("SELECT COUNT(*) FROM community_members WHERE community_id = ? AND username = ?", c.ID, me).Scan(&cnt) == nil && cnt > 0 {
				isMem = true
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"type":          "invite",
			"code":          c.InviteCode,
			"public_id":     c.PublicID,
			"name":          c.Name,
			"description":   c.Description,
			"icon_color":    c.IconColor,
			"icon_url":      c.IconURL,
			"banner_url":    c.BannerURL,
			"members_count": c.MembersCount,
			"online_count":  c.BoostCount,
			"is_member":     isMem,
			"url":           rawURL,
		})
		return
	}
	// 2. YouTube Link
	if vid := media.ExtractYouTubeID(rawURL); vid != "" {
		meta := media.ResolveYouTubeMeta(vid)
		writeJSON(w, http.StatusOK, map[string]any{
			"type":     "youtube",
			"video_id": vid,
			"title":    meta.Title,
			"author":   meta.Author,
			"thumb":    meta.Thumb,
			"url":      rawURL,
		})
		return
	}
	// 3. External HTTPS / X Link OpenGraph
	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		writeErr(w, http.StatusBadRequest, "Geçersiz URL")
		return
	}
	hostLow := strings.ToLower(parsed.Hostname())
	if hostLow == "localhost" || hostLow == "127.0.0.1" || strings.HasPrefix(hostLow, "192.168.") || strings.HasPrefix(hostLow, "10.") {
		writeErr(w, http.StatusBadRequest, "Yerel adresler önizlenemez")
		return
	}
	linkCacheMu.RLock()
	if cp, ok := linkCache[rawURL]; ok && time.Now().Before(cp.Exp) {
		linkCacheMu.RUnlock()
		writeJSON(w, http.StatusOK, cp.Data)
		return
	}
	linkCacheMu.RUnlock()

	client := &http.Client{Timeout: 3500 * time.Millisecond}
	var out map[string]any
	if hostLow == "x.com" || hostLow == "www.x.com" || hostLow == "twitter.com" || hostLow == "www.twitter.com" {
		if resp, err := client.Get("https://publish.twitter.com/oembed?omit_script=true&url=" + url.QueryEscape(rawURL)); err == nil {
			defer resp.Body.Close()
			var oe struct {
				AuthorName string `json:"author_name"`
				HTML       string `json:"html"`
			}
			if json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&oe) == nil && oe.AuthorName != "" {
				txt := regexp.MustCompile(`<[^>]+>`).ReplaceAllString(oe.HTML, " ")
				txt = html.UnescapeString(strings.Join(strings.Fields(txt), " "))
				out = map[string]any{"type": "link", "site": "X (Twitter)", "title": oe.AuthorName, "description": textutil.TruncateRunes(txt, 220), "image": "", "url": rawURL}
			}
		}
	}
	if out == nil {
		req, _ := http.NewRequest("GET", rawURL, nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; ZaynoraBot/1.0)")
		resp, err := client.Do(req)
		if err != nil {
			writeErr(w, http.StatusBadGateway, "Önizleme alınamadı")
			return
		}
		defer resp.Body.Close()
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
		body := string(bodyBytes)
		find := func(re *regexp.Regexp) string {
			if m := re.FindStringSubmatch(body); len(m) == 2 {
				return html.UnescapeString(strings.TrimSpace(m[1]))
			}
			return ""
		}
		title := find(ogTitleRe)
		if title == "" {
			title = find(htmlTitleRe)
		}
		desc := find(ogDescRe)
		img := find(ogImgRe)
		site := find(ogSiteRe)
		if site == "" {
			site = parsed.Hostname()
		}
		if title == "" && img == "" {
			writeErr(w, http.StatusNotFound, "Önizleme verisi yok")
			return
		}
		out = map[string]any{"type": "link", "site": site, "title": textutil.TruncateRunes(title, 120), "description": textutil.TruncateRunes(desc, 220), "image": img, "url": rawURL}
	}
	linkCacheMu.Lock()
	linkCache[rawURL] = cachedPreview{Data: out, Exp: time.Now().Add(15 * time.Minute)}
	linkCacheMu.Unlock()
	writeJSON(w, http.StatusOK, out)
}
