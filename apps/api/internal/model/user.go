package model

type GuildTagIcon struct {
	ID        int    `json:"id"`
	Slug      string `json:"slug"`
	Name      string `json:"name"`
	Icon      string `json:"icon"`
	ImageURL  string `json:"image_url"`
	SortOrder int    `json:"sort_order"`
}

// StatusMode defines an extensible user presence state.
type StatusMode struct {
	ID                    string `json:"id"`
	Label                 string `json:"label"`
	Description           string `json:"description"`
	Color                 string `json:"color"`
	Icon                  string `json:"icon"`
	SuppressNotifications bool   `json:"suppress_notifications"`
}

var StatusModes = []StatusMode{
	{ID: "online", Label: "Çevrimiçi", Description: "Aktif ve bildirimlere açık", Color: "#22C55E", Icon: "radio_button_checked", SuppressNotifications: false},
	{ID: "dnd", Label: "Rahatsız Etmeyin", Description: "Bildirim baloncuklarını sustur", Color: "#EF4444", Icon: "do_not_disturb_on", SuppressNotifications: true},
	{ID: "offline", Label: "Offline", Description: "Görünmez modda dolaş", Color: "#64748B", Icon: "circle", SuppressNotifications: false},
}

func IsValidStatus(id string) bool {
	for _, m := range StatusModes {
		if m.ID == id {
			return true
		}
	}
	return false
}

type GuildTagInfo struct {
	CommunityID   int    `json:"community_id"`
	PublicID      string `json:"public_id"`
	CommunityName string `json:"community_name"`
	IconURL       string `json:"icon_url,omitempty"`
	IconColor     string `json:"icon_color,omitempty"`
	Text          string `json:"text"`
	Badge         string `json:"badge"`
	Color         string `json:"color"`
}

type User struct {
	ID                    int           `json:"id"`
	Username              string        `json:"username"`
	PublicID              string        `json:"public_id"`
	DisplayName           string        `json:"display_name"`
	Bio                   string        `json:"bio"`
	AvatarURL             string        `json:"avatar_url"`
	AvatarColor           string        `json:"avatar_color"`
	BannerURL             string        `json:"banner_url"`
	AccentColor           string        `json:"accent_color"`
	CardBgColor           string        `json:"card_bg_color,omitempty"`
	Status                string        `json:"status"`
	PreferredStatus       string        `json:"preferred_status"`
	CustomStatus          string        `json:"custom_status,omitempty"`
	CustomStatusExpiresAt string        `json:"custom_status_expires_at,omitempty"`
	DMPrivacy             string        `json:"dm_privacy"`
	ShareActivity         bool          `json:"share_activity"`
	AutoOpenVideo         bool          `json:"auto_open_video"`
	Credits               int           `json:"credits"`
	DailyClaimed          bool          `json:"daily_claimed"`
	ActiveEffect          string        `json:"active_effect"`
	ActiveAvatarDecor     string        `json:"active_avatar_decor"`
	ActiveNameplate       string        `json:"active_nameplate"`
	NameFont              string        `json:"name_font"`
	NameGradient          string        `json:"name_gradient"`
	Email                 string        `json:"email,omitempty"`
	BirthDate             string        `json:"birth_date,omitempty"`
	OwnedEffects          []string      `json:"owned_effects"`
	MediaID               string        `json:"media_id"`
	MediaTitle            string        `json:"media_title"`
	MediaAuthor           string        `json:"media_author"`
	MediaThumb            string        `json:"media_thumb"`
	MediaDuration         string        `json:"media_duration"`
	MediaStartedAt        int64         `json:"media_started_at"`
	MediaDurationSec      int           `json:"media_duration_sec"`
	MediaPositionSec      int           `json:"media_position_sec"`
	MediaIsPaused         bool          `json:"media_is_paused"`
	MediaStartedAtMs      int64         `json:"media_started_at_ms"`
	CurrentRoomID         int           `json:"current_room_id"`
	IsBot                 bool          `json:"is_bot"`
	BotTag                string        `json:"bot_tag,omitempty"`
	BotPublicID           string        `json:"bot_public_id,omitempty"`
	BotOwnerUsername      string        `json:"bot_owner_username,omitempty"`
	ShortDescription      string        `json:"short_description,omitempty"`
	LongDescription       string        `json:"long_description,omitempty"`
	BotTags               []string      `json:"bot_tags,omitempty"`
	BotGuildsCount        int           `json:"bot_guilds_count,omitempty"`
	Badges                []Badge       `json:"badges,omitempty"`
	RailLayout            string        `json:"rail_layout,omitempty"`
	ActiveGuildTagCommID  int           `json:"active_guild_tag_comm_id,omitempty"`
	GuildTag              *GuildTagInfo `json:"guild_tag,omitempty"`
	Premium               *PremiumInfo  `json:"premium,omitempty"`
}

type Badge struct {
	ID          int    `json:"id"`
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Icon        string `json:"icon"`
	ImageURL    string `json:"image_url,omitempty"`
	Color       string `json:"color"`
	NoBg        bool   `json:"no_bg,omitempty"`
	TargetType  string `json:"target_type"` // "user" | "community" | "bot"
}

type FriendItem struct {
	ID                int    `json:"id"`
	Username          string `json:"username"`
	PublicID          string `json:"public_id"`
	DisplayName       string `json:"display_name"`
	Nickname          string `json:"nickname,omitempty"`
	CustomStatus      string `json:"custom_status,omitempty"`
	AvatarURL         string `json:"avatar_url"`
	AvatarColor       string `json:"avatar_color"`
	ActiveAvatarDecor string `json:"active_avatar_decor"`
	Status            string `json:"status"`
	Direction         string `json:"direction,omitempty"`
	CreatedAt         string `json:"created_at,omitempty"`
}

type BlockItem struct {
	Username    string `json:"username"`
	PublicID    string `json:"public_id"`
	DisplayName string `json:"display_name"`
	AvatarURL   string `json:"avatar_url"`
	AvatarColor string `json:"avatar_color"`
}
