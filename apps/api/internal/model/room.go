package model

type RoomParticipant struct {
	Username          string `json:"username"`
	DisplayName       string `json:"display_name"`
	Nickname          string `json:"nickname,omitempty"`
	CustomStatus      string `json:"custom_status,omitempty"`
	AvatarURL         string `json:"avatar_url"`
	AvatarColor       string `json:"avatar_color"`
	ActiveAvatarDecor string `json:"active_avatar_decor"`
	Status            string `json:"status"`
}

type Room struct {
	ID              int               `json:"id"`
	Title           string            `json:"title"`
	Description     string            `json:"description"`
	Category        string            `json:"category"`
	RoomMode        string            `json:"room_mode"`
	MaxListeners    int               `json:"max_listeners"`
	HostUsername    string            `json:"host_username"`
	HostDisplayName string            `json:"host_display_name"`
	HostAvatarURL   string            `json:"host_avatar_url"`
	HostAvatarColor string            `json:"host_avatar_color"`
	MediaID         string            `json:"media_id"`
	MediaTitle      string            `json:"media_title"`
	MediaAuthor     string            `json:"media_author"`
	MediaThumb      string            `json:"media_thumb"`
	MediaStartedAt  int64             `json:"media_started_at"`
	IsPaused        bool              `json:"is_paused"`
	ListenersCount  int               `json:"listeners_count"`
	Participants    []RoomParticipant `json:"participants"`
}

type RoomMessage struct {
	ID                int    `json:"id"`
	RoomID            int    `json:"room_id"`
	Sender            string `json:"sender"`
	DisplayName       string `json:"display_name"`
	Nickname          string `json:"nickname,omitempty"`
	CustomStatus      string `json:"custom_status,omitempty"`
	AvatarURL         string `json:"avatar_url"`
	AvatarColor       string `json:"avatar_color"`
	ActiveAvatarDecor string `json:"active_avatar_decor"`
	Content           string `json:"content"`
	GifURL            string `json:"gif_url"`
	CreatedAt         string `json:"created_at"`
}

type RoomQueueItem struct {
	ID            int      `json:"id"`
	RoomID        int      `json:"room_id"`
	AddedBy       string   `json:"added_by"`
	MediaID       string   `json:"media_id"`
	MediaTitle    string   `json:"media_title"`
	MediaAuthor   string   `json:"media_author"`
	MediaThumb    string   `json:"media_thumb"`
	MediaDuration string   `json:"media_duration"`
	Votes         int      `json:"votes"`
	Voters        []string `json:"voters"`
}
