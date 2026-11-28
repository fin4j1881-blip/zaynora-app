package model

// Topluluk Rol İzin Bitmaskeleri
const (
	PermViewChannels      int64 = 1 << 0  // 1: Kanalı Görüntüleme
	PermSendMessages      int64 = 1 << 1  // 2: Mesaj Gönderme
	PermManageChannels    int64 = 1 << 2  // 4: Kanalları Yönet (kategori, düzenle, sil, sıra, izin)
	PermManageMessages    int64 = 1 << 3  // 8: Mesajları Yönet (herkesin mesajını silme)
	PermBanMembers        int64 = 1 << 4  // 16: Kullanıcı Yasakla / Yasak Kaldır
	PermKickMembers       int64 = 1 << 5  // 32: Kullanıcıyı Sunucudan At
	PermAttachFiles       int64 = 1 << 6  // 64: Dosya ve Görsel Yükleme
	PermDisconnectMembers int64 = 1 << 7  // 128: Sesli Kanaldan At
	PermManageNicknames   int64 = 1 << 8  // 256: Üye Takma Adlarını Yönet
	PermMuteMembers       int64 = 1 << 9  // 512: Sesli Kanalda Sustur
	PermDeafenMembers     int64 = 1 << 10 // 1024: Sesli Kanalda Sağırlaştır
	PermAddReactions      int64 = 1 << 11 // 2048: Mesajlara Tepki Ekle
	PermMoveMembers       int64 = 1 << 12 // 4096: Üyeleri Sesli Kanallar Arasında Taşı
	PermConnect           int64 = 1 << 13 // 8192: Sesli Kanala Bağlan ve Dinle
	PermSpeak             int64 = 1 << 14 // 16384: Sesli Kanalda Konuş
	PermScreenShare       int64 = 1 << 15 // 32768: Ekran Paylaşma
	PermMentionEveryone   int64 = 1 << 16 // 65536: @everyone, @here ve Tüm Rollerden Bahset
	PermAll               int64 = 131071
)

type Community struct {
	ID               int     `json:"id"`
	PublicID         string  `json:"public_id"`
	InviteCode       string  `json:"invite_code"`
	Name             string  `json:"name"`
	Description      string  `json:"description"`
	IconColor        string  `json:"icon_color"`
	IconURL          string  `json:"icon_url"`
	BannerURL        string  `json:"banner_url"`
	OwnerUsername    string  `json:"owner_username"`
	IsPublic         bool    `json:"is_public"`
	MembersCount     int     `json:"members_count"`
	IsMember         bool    `json:"is_member"`
	BoostCount       int     `json:"boost_count"`
	BoostLevel       int     `json:"boost_level"`
	ShowBoostBar     bool    `json:"show_boost_bar"`
	WelcomeChannelID int     `json:"welcome_channel_id"`
	BoostChannelID   int     `json:"boost_channel_id"`
	DiscoverStatus   string  `json:"discover_status"`
	DiscoverCategory string  `json:"discover_category"`
	EmojiLimit       int     `json:"emoji_limit"`
	StickerLimit     int     `json:"sticker_limit"`
	UploadLimitMB    int     `json:"upload_limit_mb"`
	GuildTagText     string  `json:"guild_tag_text,omitempty"`
	GuildTagBadge    string  `json:"guild_tag_badge,omitempty"`
	GuildTagColor    string  `json:"guild_tag_color,omitempty"`
	Badges           []Badge `json:"badges,omitempty"`
}

type CommunityEmoji struct {
	ID             int    `json:"id"`
	CommunityID    int    `json:"community_id"`
	Name           string `json:"name"`
	ImageURL       string `json:"image_url"`
	CreatedBy      string `json:"created_by"`
	CreatorDisplay string `json:"creator_display,omitempty"`
	CreatorAvatar  string `json:"creator_avatar,omitempty"`
	CreatorColor   string `json:"creator_color,omitempty"`
	CreatedAt      string `json:"created_at"`
}

type CommunitySticker struct {
	ID             int    `json:"id"`
	CommunityID    int    `json:"community_id"`
	Name           string `json:"name"`
	ImageURL       string `json:"image_url"`
	CreatedBy      string `json:"created_by"`
	CreatorDisplay string `json:"creator_display,omitempty"`
	CreatorAvatar  string `json:"creator_avatar,omitempty"`
	CreatorColor   string `json:"creator_color,omitempty"`
	CreatedAt      string `json:"created_at"`
}

type CommunityAuditLog struct {
	ID            int    `json:"id"`
	CommunityID   int    `json:"community_id"`
	ActorUsername string `json:"actor_username"`
	ActorDisplay  string `json:"actor_display"`
	Action        string `json:"action"`
	Target        string `json:"target"`
	Reason        string `json:"reason"`
	CreatedAt     string `json:"created_at"`
}

type CommunityDiscoverApp struct {
	ID                int    `json:"id"`
	CommunityID       int    `json:"community_id"`
	CommunityPublicID string `json:"community_public_id"`
	CommunityName     string `json:"community_name"`
	OwnerUsername     string `json:"owner_username"`
	Category          string `json:"category"`
	Summary           string `json:"summary"`
	Reason            string `json:"reason"`
	Status            string `json:"status"`
	AdminNote         string `json:"admin_note"`
	CreatedAt         string `json:"created_at"`
	ReviewedAt        string `json:"reviewed_at"`
}

type CommunityChannel struct {
	ID             int                `json:"id"`
	CommunityID    int                `json:"community_id"`
	CategoryID     int                `json:"category_id"`
	Position       int                `json:"position"`
	Name           string             `json:"name"`
	Kind           string             `json:"kind"` // "text" | "voice"
	Overwrites     []ChannelOverwrite `json:"overwrites,omitempty"`
	UserOverwrites []UserOverwrite    `json:"user_overwrites,omitempty"`
}

type CommunityCategory struct {
	ID          int    `json:"id"`
	CommunityID int    `json:"community_id"`
	Name        string `json:"name"`
	Position    int    `json:"position"`
}

type ChannelOverwrite struct {
	ChannelID int   `json:"channel_id"`
	RoleID    int   `json:"role_id"`
	AllowBits int64 `json:"allow_bits"`
	DenyBits  int64 `json:"deny_bits"`
}

type UserOverwrite struct {
	ChannelID int    `json:"channel_id"`
	Username  string `json:"username"`
	AllowBits int64  `json:"allow_bits"`
	DenyBits  int64  `json:"deny_bits"`
}

type CommunityRole struct {
	ID          int    `json:"id"`
	CommunityID int    `json:"community_id"`
	Name        string `json:"name"`
	Color       string `json:"color"`
	Hoist       bool   `json:"hoist"`
	Position    int    `json:"position"`
	Permissions int64  `json:"permissions"`
	IsEveryone  bool   `json:"is_everyone"`
}

type CommunityMember struct {
	Username          string        `json:"username"`
	PublicID          string        `json:"public_id"`
	DisplayName       string        `json:"display_name"`
	Nickname          string        `json:"nickname,omitempty"`
	CustomStatus      string        `json:"custom_status,omitempty"`
	AvatarURL         string        `json:"avatar_url"`
	AvatarColor       string        `json:"avatar_color"`
	ActiveAvatarDecor string        `json:"active_avatar_decor"`
	ActiveNameplate   string        `json:"active_nameplate"`
	NameFont          string        `json:"name_font"`
	NameGradient      string        `json:"name_gradient"`
	Status            string        `json:"status"`
	Role              string        `json:"role"` // "owner" | "member"
	IsBot             bool          `json:"is_bot"`
	IsVerified        bool          `json:"is_verified,omitempty"`
	RoleIDs           []int         `json:"role_ids"`
	TopRoleColor      string        `json:"top_role_color"`
	HoistRoleID       int           `json:"hoist_role_id"`
	MediaTitle        string        `json:"media_title"`
	CurrentRoomID     int           `json:"current_room_id"`
	BotTag            string        `json:"bot_tag,omitempty"`
	GuildTag          *GuildTagInfo `json:"guild_tag,omitempty"`
}

type CommunityBan struct {
	Username    string `json:"username"`
	PublicID    string `json:"public_id"`
	DisplayName string `json:"display_name"`
	AvatarURL   string `json:"avatar_url"`
	AvatarColor string `json:"avatar_color"`
	Reason      string `json:"reason"`
	CreatedAt   string `json:"created_at"`
}

type CommunityMessage struct {
	ID                int               `json:"id"`
	ChannelID         int               `json:"channel_id"`
	CommunityID       int               `json:"community_id"`
	Sender            string            `json:"sender"`
	DisplayName       string            `json:"display_name"`
	Nickname          string            `json:"nickname,omitempty"`
	CustomStatus      string            `json:"custom_status,omitempty"`
	AvatarURL         string            `json:"avatar_url"`
	AvatarColor       string            `json:"avatar_color"`
	ActiveAvatarDecor string            `json:"active_avatar_decor"`
	NameFont          string            `json:"name_font,omitempty"`
	NameGradient      string            `json:"name_gradient,omitempty"`
	IsBot             bool              `json:"is_bot"`
	BotTag            string            `json:"bot_tag,omitempty"`
	Content           string            `json:"content"`
	GifURL            string            `json:"gif_url"`
	MediaID           string            `json:"media_id"`
	MediaTitle        string            `json:"media_title"`
	MediaThumb        string            `json:"media_thumb"`
	AttachmentURL     string            `json:"attachment_url,omitempty"`
	AttachmentName    string            `json:"attachment_name,omitempty"`
	AttachmentSize    int64             `json:"attachment_size,omitempty"`
	AttachmentType    string            `json:"attachment_type,omitempty"`
	ComponentsJSON    string            `json:"components_json,omitempty"`
	EmbedsJSON        string            `json:"embeds_json,omitempty"`
	Reactions         []MessageReaction `json:"reactions,omitempty"`
	ReplyToID         int               `json:"reply_to_id,omitempty"`
	ReplySender       string            `json:"reply_sender,omitempty"`
	ReplyDisplay      string            `json:"reply_display,omitempty"`
	ReplyContent      string            `json:"reply_content,omitempty"`
	IsEdited          bool              `json:"is_edited,omitempty"`
	IsSystem          bool              `json:"is_system,omitempty"`
	CreatedAt         string            `json:"created_at"`
	DateKey           string            `json:"date_key,omitempty"`
}

type ReactionUser struct {
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	AvatarURL   string `json:"avatar_url"`
	AvatarColor string `json:"avatar_color"`
	ReactedAt   string `json:"reacted_at"`
}

type MessageReaction struct {
	Emoji string         `json:"emoji"`
	Count int            `json:"count"`
	Users []ReactionUser `json:"users,omitempty"`
}
