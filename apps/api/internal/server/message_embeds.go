package server

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"wave/internal/textutil"
)

type MessageEmbedField struct {
	Name   string `json:"name"`
	Value  string `json:"value"`
	Inline bool   `json:"inline,omitempty"`
}

type MessageEmbedButton struct {
	Label    string `json:"label"`
	CustomID string `json:"custom_id,omitempty"`
	Style    string `json:"style,omitempty"` // primary | secondary | success | danger | link
	URL      string `json:"url,omitempty"`
	Emoji    string `json:"emoji,omitempty"`
	Disabled bool   `json:"disabled,omitempty"`
}

type MessageEmbed struct {
	Title        string               `json:"title,omitempty"`
	Description  string               `json:"description,omitempty"`
	URL          string               `json:"url,omitempty"`
	Color        string               `json:"color,omitempty"`
	AuthorName   string               `json:"author_name,omitempty"`
	AuthorIcon   string               `json:"author_icon,omitempty"`
	AuthorURL    string               `json:"author_url,omitempty"`
	ImageURL     string               `json:"image_url,omitempty"`
	ThumbnailURL string               `json:"thumbnail_url,omitempty"`
	Footer       string               `json:"footer,omitempty"`
	FooterIcon   string               `json:"footer_icon,omitempty"`
	Timestamp    string               `json:"timestamp,omitempty"`
	Fields       []MessageEmbedField  `json:"fields,omitempty"`
	Buttons      []MessageEmbedButton `json:"buttons,omitempty"`
}

var hexColorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func safeEmbedURL(raw string) string {
	u := strings.TrimSpace(raw)
	if u == "" {
		return ""
	}
	if strings.HasPrefix(u, "/uploads/") || strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://") {
		return textutil.TruncateRunes(u, 450)
	}
	return ""
}

func sanitizeOneEmbed(in MessageEmbed) (MessageEmbed, bool) {
	out := MessageEmbed{
		Title:        textutil.TruncateRunes(strings.TrimSpace(in.Title), 180),
		Description:  textutil.TruncateRunes(strings.TrimSpace(in.Description), 2400),
		URL:          safeEmbedURL(in.URL),
		AuthorName:   textutil.TruncateRunes(strings.TrimSpace(in.AuthorName), 80),
		AuthorIcon:   safeEmbedURL(in.AuthorIcon),
		AuthorURL:    safeEmbedURL(in.AuthorURL),
		ImageURL:     safeEmbedURL(in.ImageURL),
		ThumbnailURL: safeEmbedURL(in.ThumbnailURL),
		Footer:       textutil.TruncateRunes(strings.TrimSpace(in.Footer), 160),
		FooterIcon:   safeEmbedURL(in.FooterIcon),
		Timestamp:    textutil.TruncateRunes(strings.TrimSpace(in.Timestamp), 40),
	}
	col := strings.TrimSpace(in.Color)
	if hexColorRe.MatchString(col) {
		out.Color = col
	} else {
		out.Color = "#7C9BFF"
	}
	for _, f := range in.Fields {
		if len(out.Fields) >= 16 {
			break
		}
		fn := textutil.TruncateRunes(strings.TrimSpace(f.Name), 120)
		fv := textutil.TruncateRunes(strings.TrimSpace(f.Value), 800)
		if fn == "" && fv == "" {
			continue
		}
		out.Fields = append(out.Fields, MessageEmbedField{Name: fn, Value: fv, Inline: f.Inline})
	}
	for _, b := range in.Buttons {
		if len(out.Buttons) >= 6 {
			break
		}
		lbl := textutil.TruncateRunes(strings.TrimSpace(b.Label), 64)
		if lbl == "" {
			continue
		}
		st := strings.ToLower(strings.TrimSpace(b.Style))
		bURL := safeEmbedURL(b.URL)
		if bURL != "" {
			st = "link"
		} else if st != "secondary" && st != "success" && st != "danger" {
			st = "primary"
		}
		out.Buttons = append(out.Buttons, MessageEmbedButton{
			Label:    lbl,
			CustomID: textutil.TruncateRunes(strings.TrimSpace(b.CustomID), 80),
			Style:    st,
			URL:      bURL,
			Emoji:    textutil.TruncateRunes(strings.TrimSpace(b.Emoji), 12),
			Disabled: b.Disabled,
		})
	}
	hasContent := out.Title != "" || out.Description != "" || out.ImageURL != "" || out.AuthorName != "" || len(out.Fields) > 0 || len(out.Buttons) > 0
	return out, hasContent
}

func parseFlexibleEmbed(raw json.RawMessage) (MessageEmbed, bool) {
	var m map[string]any
	if json.Unmarshal(raw, &m) != nil || len(m) == 0 {
		return MessageEmbed{}, false
	}
	getStr := func(v any) string {
		if s, ok := v.(string); ok {
			return s
		}
		return ""
	}
	var e MessageEmbed
	e.Title = getStr(m["title"])
	e.Description = getStr(m["description"])
	e.URL = getStr(m["url"])
	e.Timestamp = getStr(m["timestamp"])
	// Color: supports "#5865F2" string OR Discord numeric integer (0x5865F2 = 5793266)
	switch cv := m["color"].(type) {
	case string:
		e.Color = cv
	case float64:
		if cv >= 0 && cv <= 0xFFFFFF {
			e.Color = fmt.Sprintf("#%06X", int(cv))
		}
	}
	// Author: supports flat author_name/author_icon/author_url OR Discord author: { name, icon_url, url }
	e.AuthorName = getStr(m["author_name"])
	e.AuthorIcon = getStr(m["author_icon"])
	e.AuthorURL = getStr(m["author_url"])
	if am, ok := m["author"].(map[string]any); ok {
		if e.AuthorName == "" {
			e.AuthorName = getStr(am["name"])
		}
		if e.AuthorIcon == "" {
			e.AuthorIcon = firstNonEmpty(getStr(am["icon_url"]), getStr(am["iconURL"]))
		}
		if e.AuthorURL == "" {
			e.AuthorURL = getStr(am["url"])
		}
	}
	// Image & Thumbnail: supports flat image_url/thumbnail_url OR Discord { url } OR string
	e.ImageURL = firstNonEmpty(getStr(m["image_url"]), getStr(m["image"]))
	if im, ok := m["image"].(map[string]any); ok && e.ImageURL == "" {
		e.ImageURL = getStr(im["url"])
	}
	e.ThumbnailURL = firstNonEmpty(getStr(m["thumbnail_url"]), getStr(m["thumbnail"]))
	if tm, ok := m["thumbnail"].(map[string]any); ok && e.ThumbnailURL == "" {
		e.ThumbnailURL = getStr(tm["url"])
	}
	// Footer: supports flat string OR Discord footer: { text, icon_url }
	e.Footer = getStr(m["footer"])
	e.FooterIcon = getStr(m["footer_icon"])
	if fm, ok := m["footer"].(map[string]any); ok {
		if e.Footer == "" {
			e.Footer = getStr(fm["text"])
		}
		if e.FooterIcon == "" {
			e.FooterIcon = firstNonEmpty(getStr(fm["icon_url"]), getStr(fm["iconURL"]))
		}
	}
	// Fields
	if fl, ok := m["fields"].([]any); ok {
		for _, item := range fl {
			if fm, ok := item.(map[string]any); ok {
				inl, _ := fm["inline"].(bool)
				e.Fields = append(e.Fields, MessageEmbedField{
					Name:   getStr(fm["name"]),
					Value:  getStr(fm["value"]),
					Inline: inl,
				})
			}
		}
	}
	// Buttons inside embed (embed.buttons or embed.components)
	rawBtns, okB := m["buttons"].([]any)
	if !okB {
		rawBtns, _ = m["components"].([]any)
	}
	for _, item := range rawBtns {
		if bm, ok := item.(map[string]any); ok {
			dis, _ := bm["disabled"].(bool)
			st := getStr(bm["style"])
			if sv, okN := bm["style"].(float64); okN {
				st = map[int]string{1: "primary", 2: "secondary", 3: "success", 4: "danger", 5: "link"}[int(sv)]
			}
			e.Buttons = append(e.Buttons, MessageEmbedButton{
				Label:    getStr(bm["label"]),
				CustomID: firstNonEmpty(getStr(bm["custom_id"]), getStr(bm["customId"])),
				Style:    st,
				URL:      getStr(bm["url"]),
				Emoji:    getStr(bm["emoji"]),
				Disabled: dis,
			})
		}
	}
	return sanitizeOneEmbed(e)
}

func sanitizeEmbedsJSON(singleRaw, listRaw json.RawMessage) string {
	var rawItems []json.RawMessage
	if len(listRaw) > 2 {
		_ = json.Unmarshal(listRaw, &rawItems)
	}
	if len(singleRaw) > 2 {
		rawItems = append([]json.RawMessage{singleRaw}, rawItems...)
	}
	clean := []MessageEmbed{}
	for _, r := range rawItems {
		if len(clean) >= 5 {
			break
		}
		if okE, ok := parseFlexibleEmbed(r); ok {
			clean = append(clean, okE)
		}
	}
	if len(clean) == 0 {
		return ""
	}
	b, err := json.Marshal(clean)
	if err != nil {
		return ""
	}
	return string(b)
}

// normalizeComponentsJSON accepts BOTH ZAYNORA flat components AND Discord-style ActionRow trees!
func normalizeComponentsJSON(raw json.RawMessage) string {
	if len(raw) <= 2 {
		return ""
	}
	var items []map[string]any
	if json.Unmarshal(raw, &items) != nil || len(items) == 0 {
		return ""
	}
	flat := make([]map[string]any, 0, 12)
	addComp := func(c map[string]any) {
		if len(flat) >= 12 {
			return
		}
		norm := map[string]any{}
		for k, v := range c {
			norm[k] = v
		}
		// Normalize Discord numeric component types: 2=button, 3=select
		switch tv := c["type"].(type) {
		case float64:
			if int(tv) == 3 {
				norm["type"] = "select"
			} else {
				norm["type"] = "button"
			}
		case string:
			lt := strings.ToLower(strings.TrimSpace(tv))
			if lt == "select" || lt == "select_menu" || lt == "string_select" {
				norm["type"] = "select"
			} else {
				norm["type"] = "button"
			}
		default:
			if _, hasOpts := c["options"]; hasOpts {
				norm["type"] = "select"
			} else {
				norm["type"] = "button"
			}
		}
		// Normalize Discord numeric button styles: 1=primary, 2=secondary, 3=success, 4=danger, 5=link
		if sv, ok := c["style"].(float64); ok {
			switch int(sv) {
			case 2:
				norm["style"] = "secondary"
			case 3:
				norm["style"] = "success"
			case 4:
				norm["style"] = "danger"
			case 5:
				norm["style"] = "link"
			default:
				norm["style"] = "primary"
			}
		}
		if uStr, ok := c["url"].(string); ok && strings.TrimSpace(uStr) != "" {
			if safe := safeEmbedURL(uStr); safe != "" {
				norm["url"] = safe
				norm["style"] = "link"
			} else {
				delete(norm, "url")
			}
		}
		flat = append(flat, norm)
	}
	for _, item := range items {
		isRow := false
		if tv, ok := item["type"].(float64); ok && int(tv) == 1 {
			isRow = true
		} else if ts, ok := item["type"].(string); ok && (strings.EqualFold(ts, "action_row") || strings.EqualFold(ts, "row")) {
			isRow = true
		}
		if isRow {
			if sub, ok := item["components"].([]any); ok {
				for _, sc := range sub {
					if sm, ok := sc.(map[string]any); ok {
						addComp(sm)
					}
				}
			}
			continue
		}
		addComp(item)
	}
	if len(flat) == 0 {
		return ""
	}
	b, err := json.Marshal(flat)
	if err != nil {
		return ""
	}
	return string(b)
}
