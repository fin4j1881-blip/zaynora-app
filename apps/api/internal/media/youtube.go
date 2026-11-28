package media

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
)

type ytPOTokenCache struct {
	mu          sync.RWMutex
	poToken     string
	visitorData string
	expires     time.Time
}

var ytPOT = &ytPOTokenCache{}

func ytHTTPClient(timeout time.Duration) *http.Client {
	tr := &http.Transport{
		MaxIdleConns:        16,
		IdleConnTimeout:     45 * time.Second,
		TLSHandshakeTimeout: 6 * time.Second,
	}
	if p := strings.TrimSpace(os.Getenv("ZAYNORA_YT_PROXY")); p != "" {
		if pu, err := url.Parse(p); err == nil {
			tr.Proxy = http.ProxyURL(pu)
		}
	}
	return &http.Client{Timeout: timeout, Transport: tr}
}

// resolveYouTubePOToken returns (poToken, visitorData) from env vars or an HTTP bgutil PO-token provider.
func resolveYouTubePOToken() (string, string) {
	if tok := strings.TrimSpace(os.Getenv("ZAYNORA_YT_PO_TOKEN")); tok != "" {
		return tok, strings.TrimSpace(os.Getenv("ZAYNORA_YT_VISITOR_DATA"))
	}
	providerURL := strings.TrimSpace(os.Getenv("ZAYNORA_PO_TOKEN_URL"))
	if providerURL == "" {
		return "", ""
	}
	ytPOT.mu.RLock()
	if ytPOT.poToken != "" && time.Now().Before(ytPOT.expires) {
		t, v := ytPOT.poToken, ytPOT.visitorData
		ytPOT.mu.RUnlock()
		return t, v
	}
	ytPOT.mu.RUnlock()

	client := &http.Client{Timeout: 5 * time.Second}
	req, err := http.NewRequest(http.MethodPost, providerURL, strings.NewReader("{}"))
	if err != nil {
		return "", ""
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return "", ""
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", ""
	}
	var out struct {
		POToken     string `json:"poToken"`
		POTokenAlt  string `json:"po_token"`
		VisitorData string `json:"visitorData"`
		VisitorAlt  string `json:"visitor_data"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 32*1024)).Decode(&out) != nil {
		return "", ""
	}
	tok := strings.TrimSpace(out.POToken)
	if tok == "" {
		tok = strings.TrimSpace(out.POTokenAlt)
	}
	vis := strings.TrimSpace(out.VisitorData)
	if vis == "" {
		vis = strings.TrimSpace(out.VisitorAlt)
	}
	if tok != "" {
		ytPOT.mu.Lock()
		ytPOT.poToken, ytPOT.visitorData, ytPOT.expires = tok, vis, time.Now().Add(45*time.Minute)
		ytPOT.mu.Unlock()
	}
	return tok, vis
}

func ytDlpExtraArgs() []string {
	var args []string
	if p := strings.TrimSpace(os.Getenv("ZAYNORA_YT_PROXY")); p != "" {
		args = append(args, "--proxy", p)
	}
	if c := strings.TrimSpace(os.Getenv("ZAYNORA_YT_COOKIES")); c != "" {
		args = append(args, "--cookies", c)
	}
	if poToken, visitorData := resolveYouTubePOToken(); poToken != "" {
		extArg := "youtube:po_token=web.gvs+" + poToken
		if visitorData != "" {
			extArg += ";visitor_data=" + visitorData
		}
		args = append(args, "--extractor-args", extArg)
	}
	return args
}

type ytCacheEntry struct {
	results []model.YouTubeResult
	expires time.Time
}

var (
	ytCacheMu  sync.RWMutex
	ytCache    = make(map[string]ytCacheEntry)
	ytRegex    = regexp.MustCompile(`(?:v=|\/embed\/|youtu\.be\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})`)
	ytIDRegex  = regexp.MustCompile(`^[a-zA-Z0-9_-]{11}$`)
	ytListRe   = regexp.MustCompile(`[?&]list=([a-zA-Z0-9_-]{10,64})`)
	ytRawListR = regexp.MustCompile(`^(PL|OL|UU|RD|LL)[a-zA-Z0-9_-]{8,62}$`)
)

func getYTCache(key string) ([]model.YouTubeResult, bool) {
	ytCacheMu.RLock()
	defer ytCacheMu.RUnlock()
	entry, ok := ytCache[key]
	if !ok || time.Now().After(entry.expires) {
		return nil, false
	}
	out := make([]model.YouTubeResult, len(entry.results))
	copy(out, entry.results)
	return out, true
}

func setYTCache(key string, res []model.YouTubeResult) {
	if len(res) == 0 {
		return
	}
	ytCacheMu.Lock()
	ytCache[key] = ytCacheEntry{
		results: res,
		expires: time.Now().Add(15 * time.Minute),
	}
	ytCacheMu.Unlock()
}

func ExtractYouTubeID(input string) string {
	s := strings.TrimSpace(input)
	if s == "" {
		return ""
	}
	if ytIDRegex.MatchString(s) {
		return s
	}
	m := ytRegex.FindStringSubmatch(s)
	if len(m) > 1 {
		return m[1]
	}
	return ""
}

func ExtractYouTubePlaylistID(input string) string {
	s := strings.TrimSpace(input)
	if s == "" {
		return ""
	}
	if ytRawListR.MatchString(s) {
		return s
	}
	if m := ytListRe.FindStringSubmatch(s); len(m) > 1 {
		return m[1]
	}
	return ""
}

func ResolveYouTubeMeta(videoID string) model.YouTubeResult {
	thumb := fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", videoID)
	fallback := model.YouTubeResult{
		VideoID: videoID,
		Title:   "YouTube İçeriği",
		Author:  "YouTube",
		Thumb:   thumb,
	}

	if cached, ok := getYTCache("meta:" + videoID); ok && len(cached) > 0 {
		return cached[0]
	}

	oembedURL := "https://www.youtube.com/oembed?url=" + url.QueryEscape("https://www.youtube.com/watch?v="+videoID) + "&format=json"
	client := ytHTTPClient(4 * time.Second)
	req, _ := http.NewRequest(http.MethodGet, oembedURL, nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36")
	if resp, err := client.Do(req); err == nil {
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
			var meta struct {
				Title      string `json:"title"`
				AuthorName string `json:"author_name"`
			}
			if json.Unmarshal(body, &meta) == nil && strings.TrimSpace(meta.Title) != "" {
				res := model.YouTubeResult{
					VideoID: videoID,
					Title:   strings.TrimSpace(meta.Title),
					Author:  strings.TrimSpace(meta.AuthorName),
					Thumb:   thumb,
				}
				if res.Author == "" {
					res.Author = "YouTube"
				}
				setYTCache("meta:"+videoID, []model.YouTubeResult{res})
				return res
			}
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 7*time.Second)
	defer cancel()
	args := append(ytDlpExtraArgs(), "--skip-download", "--no-warnings", "--dump-json", "--", "https://www.youtube.com/watch?v="+videoID)
	cmd := exec.CommandContext(ctx, "yt-dlp", args...)
	out, err := cmd.Output()
	if err == nil && len(out) > 0 {
		var meta struct {
			Title          string `json:"title"`
			Channel        string `json:"channel"`
			Uploader       string `json:"uploader"`
			DurationString string `json:"duration_string"`
		}
		if json.Unmarshal(out, &meta) == nil && strings.TrimSpace(meta.Title) != "" {
			author := strings.TrimSpace(meta.Channel)
			if author == "" {
				author = strings.TrimSpace(meta.Uploader)
			}
			if author == "" {
				author = "YouTube"
			}
			res := model.YouTubeResult{
				VideoID:  videoID,
				Title:    strings.TrimSpace(meta.Title),
				Author:   author,
				Duration: strings.TrimSpace(meta.DurationString),
				Thumb:    thumb,
			}
			setYTCache("meta:"+videoID, []model.YouTubeResult{res})
			return res
		}
	}

	return fallback
}

func IsYouTubeCached(query string) bool {
	q := strings.TrimSpace(query)
	if q == "" || ExtractYouTubeID(q) != "" {
		return true
	}
	_, ok := getYTCache("search:" + strings.ToLower(q))
	return ok
}

func SearchYouTube(query string) ([]model.YouTubeResult, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return []model.YouTubeResult{}, nil
	}

	if vid := ExtractYouTubeID(q); vid != "" {
		item := ResolveYouTubeMeta(vid)
		return []model.YouTubeResult{item}, nil
	}

	cacheKey := "search:" + strings.ToLower(q)
	if cached, ok := getYTCache(cacheKey); ok {
		return cached, nil
	}

	results, err := searchViaYouTubei(q)
	if err != nil || len(results) == 0 {
		if fb, fbErr := searchViaYtDlp(q); fbErr == nil && len(fb) > 0 {
			results = fb
			err = nil
		}
	}

	if len(results) > 0 {
		setYTCache(cacheKey, results)
	}
	return results, err
}

func ImportYouTubePlaylist(rawURL string) (string, []model.YouTubeResult, error) {
	listID := ExtractYouTubePlaylistID(rawURL)
	if listID == "" {
		return "", nil, fmt.Errorf("Geçerli bir YouTube çalma listesi linki veya liste ID'si girin.")
	}
	cleanURL := "https://www.youtube.com/playlist?list=" + url.QueryEscape(listID)

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	args := append(ytDlpExtraArgs(), "--flat-playlist", "--playlist-end", "50", "--no-warnings", "--dump-json", "--", cleanURL)
	cmd := exec.CommandContext(ctx, "yt-dlp", args...)
	out, err := cmd.Output()
	if err != nil && len(out) == 0 {
		return "", nil, fmt.Errorf("YouTube listesi içe aktarılamadı (liste gizli veya ulaşılamıyor).")
	}

	var results []model.YouTubeResult
	plTitle := ""
	for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var item struct {
			ID             string `json:"id"`
			Title          string `json:"title"`
			Channel        string `json:"channel"`
			Uploader       string `json:"uploader"`
			DurationString string `json:"duration_string"`
			PlaylistTitle  string `json:"playlist_title"`
		}
		if json.Unmarshal([]byte(line), &item) != nil || item.ID == "" || item.Title == "" {
			continue
		}
		if item.Title == "[Deleted video]" || item.Title == "[Private video]" {
			continue
		}
		if plTitle == "" && strings.TrimSpace(item.PlaylistTitle) != "" {
			plTitle = strings.TrimSpace(item.PlaylistTitle)
		}
		author := item.Channel
		if author == "" {
			author = item.Uploader
		}
		if author == "" {
			author = "YouTube"
		}
		results = append(results, model.YouTubeResult{
			VideoID:  item.ID,
			Title:    item.Title,
			Author:   author,
			Duration: item.DurationString,
			Thumb:    fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", item.ID),
		})
	}
	if len(results) == 0 {
		return "", nil, fmt.Errorf("Listede aktarılabilir parça bulunamadı.")
	}
	if plTitle == "" {
		plTitle = "YouTube Çalma Listesi"
	}
	return plTitle, results, nil
}

func searchViaYouTubei(query string) ([]model.YouTubeResult, error) {
	clientCtx := map[string]any{
		"clientName":    "WEB",
		"clientVersion": "2.20241120.01.00",
		"hl":            "tr",
		"gl":            "TR",
	}
	payload := map[string]any{
		"context": map[string]any{"client": clientCtx},
		"query":   query,
	}
	if poToken, visitorData := resolveYouTubePOToken(); poToken != "" {
		if visitorData != "" {
			clientCtx["visitorData"] = visitorData
		}
		payload["serviceIntegrityDimensions"] = map[string]any{"poToken": poToken}
	}
	raw, _ := json.Marshal(payload)

	client := ytHTTPClient(7 * time.Second)
	req, err := http.NewRequest(http.MethodPost, "https://www.youtube.com/youtubei/v1/search", bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36")

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("youtubei returned %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return nil, err
	}

	var root any
	if err := json.Unmarshal(body, &root); err != nil {
		return nil, err
	}

	seen := make(map[string]bool)
	var out []model.YouTubeResult
	collectVideoRenderers(root, seen, &out, 12)
	return out, nil
}

func collectVideoRenderers(node any, seen map[string]bool, out *[]model.YouTubeResult, limit int) {
	if len(*out) >= limit {
		return
	}
	switch v := node.(type) {
	case map[string]any:
		if vr, ok := v["videoRenderer"].(map[string]any); ok {
			if item, ok := parseVideoRenderer(vr); ok && !seen[item.VideoID] {
				seen[item.VideoID] = true
				*out = append(*out, item)
				if len(*out) >= limit {
					return
				}
			}
		}
		for _, child := range v {
			collectVideoRenderers(child, seen, out, limit)
			if len(*out) >= limit {
				return
			}
		}
	case []any:
		for _, child := range v {
			collectVideoRenderers(child, seen, out, limit)
			if len(*out) >= limit {
				return
			}
		}
	}
}

func extractText(m map[string]any, key string) string {
	sub, ok := m[key].(map[string]any)
	if !ok {
		return ""
	}
	if s, ok := sub["simpleText"].(string); ok && s != "" {
		return strings.TrimSpace(s)
	}
	if runs, ok := sub["runs"].([]any); ok {
		var sb strings.Builder
		for _, r := range runs {
			if rm, ok := r.(map[string]any); ok {
				if t, ok := rm["text"].(string); ok {
					sb.WriteString(t)
				}
			}
		}
		return strings.TrimSpace(sb.String())
	}
	return ""
}

func parseVideoRenderer(vr map[string]any) (model.YouTubeResult, bool) {
	vid, _ := vr["videoId"].(string)
	if vid == "" {
		return model.YouTubeResult{}, false
	}
	title := extractText(vr, "title")
	if title == "" {
		return model.YouTubeResult{}, false
	}
	author := extractText(vr, "ownerText")
	if author == "" {
		author = extractText(vr, "longBylineText")
	}
	if author == "" {
		author = "YouTube"
	}
	duration := extractText(vr, "lengthText")
	if duration == "" {
		duration = "CANLI"
	}
	views := extractText(vr, "shortViewCountText")
	return model.YouTubeResult{
		VideoID:  vid,
		Title:    title,
		Author:   author,
		Duration: duration,
		Views:    views,
		Thumb:    fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid),
	}, true
}

func searchViaYtDlp(query string) ([]model.YouTubeResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	args := append(ytDlpExtraArgs(), "--flat-playlist", "--no-warnings", "--dump-json", "--", "ytsearch8:"+query)
	cmd := exec.CommandContext(ctx, "yt-dlp", args...)
	out, err := cmd.Output()
	if err != nil && len(out) == 0 {
		return nil, err
	}

	var results []model.YouTubeResult
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var item struct {
			ID             string `json:"id"`
			Title          string `json:"title"`
			Channel        string `json:"channel"`
			Uploader       string `json:"uploader"`
			DurationString string `json:"duration_string"`
		}
		if json.Unmarshal([]byte(line), &item) != nil || item.ID == "" || item.Title == "" {
			continue
		}
		author := item.Channel
		if author == "" {
			author = item.Uploader
		}
		if author == "" {
			author = "YouTube"
		}
		dur := item.DurationString
		if dur == "" {
			dur = "Video"
		}
		results = append(results, model.YouTubeResult{
			VideoID:  item.ID,
			Title:    item.Title,
			Author:   author,
			Duration: dur,
			Thumb:    fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", item.ID),
		})
	}
	return results, nil
}
