package model

type Message struct {
	ID             int    `json:"id"`
	Sender         string `json:"sender"`
	Receiver       string `json:"receiver"`
	Content        string `json:"content"`
	MediaID        string `json:"media_id"`
	MediaTitle     string `json:"media_title"`
	MediaAuthor    string `json:"media_author"`
	MediaThumb     string `json:"media_thumb"`
	GifURL         string `json:"gif_url"`
	AttachmentURL  string `json:"attachment_url,omitempty"`
	AttachmentName string `json:"attachment_name,omitempty"`
	AttachmentSize int64  `json:"attachment_size,omitempty"`
	AttachmentType string `json:"attachment_type,omitempty"`
	ReplyToID      int    `json:"reply_to_id,omitempty"`
	ReplySender    string `json:"reply_sender,omitempty"`
	ReplyDisplay   string `json:"reply_display,omitempty"`
	ReplyContent   string `json:"reply_content,omitempty"`
	IsEdited       bool   `json:"is_edited,omitempty"`
	IsRead         bool   `json:"is_read"`
	CreatedAt      string `json:"created_at"`
	DateKey        string `json:"date_key,omitempty"`
}

type ConversationSummary struct {
	Username          string `json:"username"`
	PublicID          string `json:"public_id"`
	DisplayName       string `json:"display_name"`
	Nickname          string `json:"nickname,omitempty"`
	CustomStatus      string `json:"custom_status,omitempty"`
	AvatarURL         string `json:"avatar_url"`
	AvatarColor       string `json:"avatar_color"`
	ActiveAvatarDecor string `json:"active_avatar_decor"`
	ActiveNameplate   string `json:"active_nameplate"`
	NameFont          string `json:"name_font"`
	NameGradient      string `json:"name_gradient"`
	Status            string `json:"status"`
	DMPrivacy         string `json:"dm_privacy"`
	IsBot             bool   `json:"is_bot"`
	IsFriend          bool   `json:"is_friend"`
	BlockedByMe       bool   `json:"blocked_by_me"`
	BlockedByPeer     bool   `json:"blocked_by_peer"`
	UnreadCount       int    `json:"unread_count"`
	LastMessage       string `json:"last_message"`
	LastTime          string `json:"last_time"`
}
