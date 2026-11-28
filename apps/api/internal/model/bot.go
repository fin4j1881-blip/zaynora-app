package model

import "strings"

func SlugifyBotName(raw string) string {
	rep := strings.NewReplacer(
		"ğ", "g", "Ğ", "g",
		"ü", "u", "Ü", "u",
		"ş", "s", "Ş", "s",
		"ı", "i", "İ", "i", "I", "i",
		"ö", "o", "Ö", "o",
		"ç", "c", "Ç", "c",
	)
	s := strings.ToLower(strings.TrimSpace(rep.Replace(raw)))
	var b strings.Builder
	prevUnderscore := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevUnderscore = false
		} else if !prevUnderscore && b.Len() > 0 {
			b.WriteRune('_')
			prevUnderscore = true
		}
	}
	out := strings.Trim(b.String(), "_")
	if len(out) > 32 {
		out = strings.Trim(out[:32], "_")
	}
	if len(out) < 2 {
		return "bot"
	}
	return out
}

type BotGuildRef struct {
	PublicID     string `json:"public_id"`
	Name         string `json:"name"`
	MembersCount int    `json:"members_count"`
}

type BotApp struct {
	ID               int           `json:"id"`
	PublicID         string        `json:"public_id"`
	BotUsername      string        `json:"bot_username"`
	BotSlug          string        `json:"bot_slug"`
	Discriminator    string        `json:"discriminator"`
	BotTag           string        `json:"bot_tag"`
	OwnerUsername    string        `json:"owner_username"`
	DisplayName      string        `json:"display_name"`
	Bio              string        `json:"bio"`
	ShortDescription string        `json:"short_description"`
	LongDescription  string        `json:"long_description"`
	Tags             []string      `json:"tags"`
	AvatarURL        string        `json:"avatar_url"`
	AvatarColor      string        `json:"avatar_color"`
	BannerURL        string        `json:"banner_url"`
	Status           string        `json:"status"`
	IsOnlineWS       bool          `json:"is_online_ws"`
	TokenPrefix      string        `json:"token_prefix"`
	IsPublic         bool          `json:"is_public"`
	IsVerified       bool          `json:"is_verified"`
	DefaultPerms     int64         `json:"default_permissions"`
	GuildsCount      int           `json:"guilds_count"`
	Guilds           []BotGuildRef `json:"guilds"`
	Badges           []Badge       `json:"badges,omitempty"`
	RedirectURIs     []string      `json:"redirect_uris,omitempty"`
}
