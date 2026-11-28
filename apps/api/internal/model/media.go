package model

type YouTubeResult struct {
	VideoID  string `json:"video_id"`
	Title    string `json:"title"`
	Author   string `json:"author"`
	Duration string `json:"duration"`
	Views    string `json:"views"`
	Thumb    string `json:"thumb"`
}

type GifItem struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	PreviewURL string `json:"preview_url"`
	URL        string `json:"url"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
}

type PlaylistTrack struct {
	ID            int    `json:"id"`
	PlaylistID    int    `json:"playlist_id"`
	Position      int    `json:"position"`
	MediaID       string `json:"media_id"`
	MediaTitle    string `json:"media_title"`
	MediaAuthor   string `json:"media_author"`
	MediaThumb    string `json:"media_thumb"`
	MediaDuration string `json:"media_duration"`
}

type Playlist struct {
	ID               int             `json:"id"`
	PublicID         string          `json:"public_id"`
	OwnerUsername    string          `json:"owner_username"`
	OwnerDisplayName string          `json:"owner_display_name"`
	Title            string          `json:"title"`
	Description      string          `json:"description"`
	CoverURL         string          `json:"cover_url"`
	IsPublic         bool            `json:"is_public"`
	TracksCount      int             `json:"tracks_count"`
	IsSaved          bool            `json:"is_saved"`
	Tracks           []PlaylistTrack `json:"tracks,omitempty"`
}
