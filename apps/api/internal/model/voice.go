package model

type VoiceParticipant struct {
	Username       string `json:"username"`
	DisplayName    string `json:"display_name"`
	AvatarURL      string `json:"avatar_url"`
	AvatarColor    string `json:"avatar_color"`
	Muted          bool   `json:"muted"`
	Deafened       bool   `json:"deafened"`
	ServerMuted    bool   `json:"server_muted,omitempty"`
	ServerDeafened bool   `json:"server_deafened,omitempty"`
	ScreenSharing  bool   `json:"screen_sharing"`
	IsBot          bool   `json:"is_bot,omitempty"`
}

type VoiceBotAudio struct {
	ChannelID   int     `json:"channel_id"`
	CommunityID int     `json:"community_id"`
	BotUsername string  `json:"bot_username"`
	BotDisplay  string  `json:"bot_display"`
	Mode        string  `json:"mode"` // "tts" | "audio"
	MediaID     string  `json:"media_id,omitempty"`
	StreamID    string  `json:"stream_id,omitempty"`
	Title       string  `json:"title,omitempty"`
	Author      string  `json:"author,omitempty"`
	Thumb       string  `json:"thumb,omitempty"`
	URL         string  `json:"url,omitempty"`
	Text        string  `json:"text,omitempty"`
	Lang        string  `json:"lang,omitempty"`
	Rate        float64 `json:"rate,omitempty"`
	Pitch       float64 `json:"pitch,omitempty"`
	DurationSec float64 `json:"duration_sec,omitempty"`
	StartedAtMs int64   `json:"started_at_ms"`
	ServerNowMs int64   `json:"server_now_ms,omitempty"`
}
