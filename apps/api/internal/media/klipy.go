package media

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
)

type gifCacheEntry struct {
	items   []model.GifItem
	expires time.Time
}

var (
	gifCacheMu sync.RWMutex
	gifCache   = make(map[string]gifCacheEntry)
)

func klipyAPIKey() string {
	if v := strings.TrimSpace(os.Getenv("KLIPY_API_KEY")); v != "" {
		return v
	}
	return "U4hh9utwGT3YlphDghZyS7QdZjeAmAU3PsAXGPF8tzvJosqfUx2TEQT3EZR6ZW0V"
}

func gifCacheKey(query string) string {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return "trending"
	}
	return "q:" + q
}

func IsKlipyCached(query string) bool {
	key := gifCacheKey(query)
	gifCacheMu.RLock()
	defer gifCacheMu.RUnlock()
	e, ok := gifCache[key]
	return ok && time.Now().Before(e.expires)
}

func FetchKlipyGifs(query, customerID string) ([]model.GifItem, error) {
	q := strings.TrimSpace(query)
	ck := gifCacheKey(q)

	gifCacheMu.RLock()
	if entry, ok := gifCache[ck]; ok && time.Now().Before(entry.expires) {
		out := make([]model.GifItem, len(entry.items))
		copy(out, entry.items)
		gifCacheMu.RUnlock()
		return out, nil
	}
	gifCacheMu.RUnlock()

	cid := strings.TrimSpace(customerID)
	if cid == "" {
		cid = "zaynora_guest"
	}
	apiKey := klipyAPIKey()

	var endpoint string
	if q == "" {
		endpoint = fmt.Sprintf("https://api.klipy.com/api/v1/%s/gifs/trending?per_page=18&customer_id=%s",
			url.PathEscape(apiKey), url.QueryEscape(cid))
	} else {
		endpoint = fmt.Sprintf("https://api.klipy.com/api/v1/%s/gifs/search?q=%s&per_page=18&customer_id=%s",
			url.PathEscape(apiKey), url.QueryEscape(q), url.QueryEscape(cid))
	}

	client := &http.Client{Timeout: 6 * time.Second}
	req, _ := http.NewRequest(http.MethodGet, endpoint, nil)
	req.Header.Set("User-Agent", "ZAYNORA/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("klipy status %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return nil, err
	}

	var parsed struct {
		Result bool `json:"result"`
		Data   struct {
			Data []struct {
				ID    json.Number `json:"id"`
				Title string      `json:"title"`
				File  struct {
					HD struct {
						Gif struct {
							URL           string
							Width, Height int
						} `json:"gif"`
						Webp struct {
							URL           string
							Width, Height int
						} `json:"webp"`
					} `json:"hd"`
					MD struct {
						Gif struct {
							URL           string
							Width, Height int
						} `json:"gif"`
						Webp struct {
							URL           string
							Width, Height int
						} `json:"webp"`
					} `json:"md"`
					SM struct {
						Gif struct {
							URL           string
							Width, Height int
						} `json:"gif"`
						Webp struct {
							URL           string
							Width, Height int
						} `json:"webp"`
					} `json:"sm"`
				} `json:"file"`
			} `json:"data"`
		} `json:"data"`
	}

	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, err
	}

	var items []model.GifItem
	for _, d := range parsed.Data.Data {
		preview := d.File.SM.Webp.URL
		if preview == "" {
			preview = d.File.SM.Gif.URL
		}
		full := d.File.MD.Webp.URL
		w, h := d.File.MD.Webp.Width, d.File.MD.Webp.Height
		if full == "" {
			full = d.File.MD.Gif.URL
			w, h = d.File.MD.Gif.Width, d.File.MD.Gif.Height
		}
		if full == "" {
			full = d.File.HD.Gif.URL
			w, h = d.File.HD.Gif.Width, d.File.HD.Gif.Height
		}
		if preview == "" {
			preview = full
		}
		if full == "" {
			continue
		}
		items = append(items, model.GifItem{
			ID:         d.ID.String(),
			Title:      d.Title,
			PreviewURL: preview,
			URL:        full,
			Width:      w,
			Height:     h,
		})
	}
	if items == nil {
		items = []model.GifItem{}
	}

	if len(items) > 0 {
		gifCacheMu.Lock()
		gifCache[ck] = gifCacheEntry{items: items, expires: time.Now().Add(5 * time.Minute)}
		gifCacheMu.Unlock()
	}

	return items, nil
}
