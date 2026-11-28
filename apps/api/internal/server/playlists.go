package server

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"wave/internal/media"
	"wave/internal/model"
)

func fetchPlaylistSummaryList(query string, args ...any) []model.Playlist {
	rows, err := db.Query(query, args...)
	if err != nil {
		return []model.Playlist{}
	}
	defer rows.Close()
	var list []model.Playlist
	for rows.Next() {
		var p model.Playlist
		if rows.Scan(&p.ID, &p.PublicID, &p.OwnerUsername, &p.OwnerDisplayName, &p.Title, &p.Description, &p.CoverURL, &p.IsPublic, &p.TracksCount, &p.IsSaved) == nil {
			list = append(list, p)
		}
	}
	if list == nil {
		list = []model.Playlist{}
	}
	return list
}

func fetchPlaylistDetail(publicID, viewer string) (model.Playlist, error) {
	var p model.Playlist
	err := db.QueryRow(`SELECT p.id, p.public_id, p.owner_username, COALESCE(u.display_name, p.owner_username),
		p.title, p.description, p.cover_url, p.is_public,
		(SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id),
		EXISTS(SELECT 1 FROM saved_playlists sp WHERE sp.playlist_id = p.id AND sp.username = ?)
		FROM playlists p LEFT JOIN users u ON u.username = p.owner_username
		WHERE p.public_id = ?`, viewer, publicID).
		Scan(&p.ID, &p.PublicID, &p.OwnerUsername, &p.OwnerDisplayName, &p.Title, &p.Description, &p.CoverURL, &p.IsPublic, &p.TracksCount, &p.IsSaved)
	if err != nil {
		return model.Playlist{}, err
	}
	if !p.IsPublic && p.OwnerUsername != viewer {
		return model.Playlist{}, sql.ErrNoRows
	}

	var tracks []model.PlaylistTrack
	if rows, err := db.Query(`SELECT id, playlist_id, position, media_id, media_title, media_author, media_thumb, media_duration
		FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC, id ASC`, p.ID); err == nil {
		for rows.Next() {
			var t model.PlaylistTrack
			if rows.Scan(&t.ID, &t.PlaylistID, &t.Position, &t.MediaID, &t.MediaTitle, &t.MediaAuthor, &t.MediaThumb, &t.MediaDuration) == nil {
				tracks = append(tracks, t)
			}
		}
		rows.Close()
	}
	if tracks == nil {
		tracks = []model.PlaylistTrack{}
	}
	p.Tracks = tracks
	return p, nil
}

func handlePlaylistsRoot(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if r.Method == http.MethodGet {
		const baseSel = `SELECT p.id, p.public_id, p.owner_username, COALESCE(u.display_name, p.owner_username),
			p.title, p.description, p.cover_url, p.is_public,
			(SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id),
			EXISTS(SELECT 1 FROM saved_playlists sp WHERE sp.playlist_id = p.id AND sp.username = ?)
			FROM playlists p LEFT JOIN users u ON u.username = p.owner_username`

		var mine []model.Playlist
		if me != "" {
			mine = fetchPlaylistSummaryList(baseSel+" WHERE p.owner_username = ? ORDER BY p.id DESC", me, me)
		} else {
			mine = []model.Playlist{}
		}
		var saved []model.Playlist
		if me != "" {
			saved = fetchPlaylistSummaryList(baseSel+" JOIN saved_playlists s2 ON s2.playlist_id = p.id AND s2.username = ? WHERE p.is_public = 1 ORDER BY s2.saved_at DESC", me, me)
		} else {
			saved = []model.Playlist{}
		}
		pub := fetchPlaylistSummaryList(baseSel+" WHERE p.is_public = 1 ORDER BY p.id DESC LIMIT 30", me)
		writeJSON(w, http.StatusOK, map[string]any{"mine": mine, "saved": saved, "public": pub})
		return
	}

	if r.Method == http.MethodPost {
		if me == "" {
			writeErr(w, http.StatusUnauthorized, "Çalma listesi oluşturmak için giriş yapmalısınız.")
			return
		}
		var req struct {
			Title       string `json:"title"`
			Description string `json:"description"`
			IsPublic    *bool  `json:"is_public"`
			YoutubeURL  string `json:"youtube_url"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			writeErr(w, http.StatusBadRequest, "Geçersiz çalma listesi verisi.")
			return
		}

		title := strings.TrimSpace(req.Title)
		var imported []model.YouTubeResult
		if strings.TrimSpace(req.YoutubeURL) != "" {
			ytTitle, tracks, err := media.ImportYouTubePlaylist(req.YoutubeURL)
			if err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			imported = tracks
			if title == "" {
				title = ytTitle
			}
		}
		if len(title) < 2 {
			writeErr(w, http.StatusBadRequest, "Liste başlığı en az 2 karakter olmalıdır.")
			return
		}
		isPub := true
		if req.IsPublic != nil {
			isPub = *req.IsPublic
		}
		pubID := generateCode("PL-", 8)
		cover := ""
		if len(imported) > 0 {
			cover = imported[0].Thumb
		}

		res, err := db.Exec("INSERT INTO playlists (public_id, owner_username, title, description, cover_url, is_public) VALUES (?, ?, ?, ?, ?, ?)",
			pubID, me, title, strings.TrimSpace(req.Description), cover, isPub)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Çalma listesi oluşturulamadı.")
			return
		}
		plID, _ := res.LastInsertId()
		for idx, tr := range imported {
			_, _ = db.Exec("INSERT INTO playlist_tracks (playlist_id, position, media_id, media_title, media_author, media_thumb, media_duration) VALUES (?, ?, ?, ?, ?, ?, ?)",
				plID, idx, tr.VideoID, tr.Title, tr.Author, tr.Thumb, tr.Duration)
		}
		detail, _ := fetchPlaylistDetail(pubID, me)
		writeJSON(w, http.StatusCreated, detail)
		return
	}
	writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
}

func handlePlaylistsSubroute(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/playlists/"), "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		writeErr(w, http.StatusNotFound, "Çalma listesi bulunamadı.")
		return
	}
	pubID := strings.ToUpper(strings.TrimSpace(parts[0]))
	me := currentUsername(r)
	pl, err := fetchPlaylistDetail(pubID, me)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Çalma listesi bulunamadı veya gizli.")
		return
	}

	action := ""
	if len(parts) > 1 {
		action = parts[1]
	}

	switch action {
	case "":
		if r.Method == http.MethodGet {
			writeJSON(w, http.StatusOK, pl)
			return
		}
		if r.Method == http.MethodPut {
			if me == "" || pl.OwnerUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca liste sahibi düzenleyebilir.")
				return
			}
			var req struct {
				Title       string `json:"title"`
				Description string `json:"description"`
				IsPublic    *bool  `json:"is_public"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			t := strings.TrimSpace(req.Title)
			if t == "" {
				t = pl.Title
			}
			pub := pl.IsPublic
			if req.IsPublic != nil {
				pub = *req.IsPublic
			}
			_, _ = db.Exec("UPDATE playlists SET title=?, description=?, is_public=? WHERE id=?", t, strings.TrimSpace(req.Description), pub, pl.ID)
			updated, _ := fetchPlaylistDetail(pubID, me)
			writeJSON(w, http.StatusOK, updated)
			return
		}
		if r.Method == http.MethodDelete {
			if me == "" || pl.OwnerUsername != me {
				writeErr(w, http.StatusForbidden, "Yalnızca liste sahibi silebilir.")
				return
			}
			_, _ = db.Exec("DELETE FROM playlist_tracks WHERE playlist_id = ?", pl.ID)
			_, _ = db.Exec("DELETE FROM saved_playlists WHERE playlist_id = ?", pl.ID)
			_, _ = db.Exec("DELETE FROM playlists WHERE id = ?", pl.ID)
			writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
			return
		}

	case "tracks":
		if me == "" || pl.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca liste sahibi parça ekleyip çıkarabilir.")
			return
		}
		if len(parts) == 3 && r.Method == http.MethodDelete {
			tid, _ := strconv.Atoi(parts[2])
			_, _ = db.Exec("DELETE FROM playlist_tracks WHERE id = ? AND playlist_id = ?", tid, pl.ID)
			updated, _ := fetchPlaylistDetail(pubID, me)
			writeJSON(w, http.StatusOK, updated)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				URL      string `json:"url"`
				MediaID  string `json:"media_id"`
				Title    string `json:"title"`
				Author   string `json:"author"`
				Thumb    string `json:"thumb"`
				Duration string `json:"duration"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			vid := strings.TrimSpace(req.MediaID)
			if vid == "" {
				vid = media.ExtractYouTubeID(req.URL)
			}
			if vid == "" {
				writeErr(w, http.StatusBadRequest, "Geçerli bir YouTube parçası seçin.")
				return
			}
			title, author, thumb, dur := strings.TrimSpace(req.Title), strings.TrimSpace(req.Author), strings.TrimSpace(req.Thumb), strings.TrimSpace(req.Duration)
			if title == "" {
				meta := media.ResolveYouTubeMeta(vid)
				title, author, thumb = meta.Title, meta.Author, meta.Thumb
				if dur == "" {
					dur = meta.Duration
				}
			}
			if thumb == "" {
				thumb = fmt.Sprintf("https://i.ytimg.com/vi/%s/hqdefault.jpg", vid)
			}
			var maxPos int
			_ = db.QueryRow("SELECT COALESCE(MAX(position), -1) FROM playlist_tracks WHERE playlist_id = ?", pl.ID).Scan(&maxPos)
			_, _ = db.Exec("INSERT INTO playlist_tracks (playlist_id, position, media_id, media_title, media_author, media_thumb, media_duration) VALUES (?, ?, ?, ?, ?, ?, ?)",
				pl.ID, maxPos+1, vid, title, author, thumb, dur)
			if pl.CoverURL == "" {
				_, _ = db.Exec("UPDATE playlists SET cover_url = ? WHERE id = ?", thumb, pl.ID)
			}
			updated, _ := fetchPlaylistDetail(pubID, me)
			writeJSON(w, http.StatusOK, updated)
			return
		}

	case "reorder":
		if me == "" || pl.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca liste sahibi sıralamayı değiştirebilir.")
			return
		}
		var req struct {
			TrackIDs []int `json:"track_ids"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		for idx, tid := range req.TrackIDs {
			_, _ = db.Exec("UPDATE playlist_tracks SET position = ? WHERE id = ? AND playlist_id = ?", idx, tid, pl.ID)
		}
		updated, _ := fetchPlaylistDetail(pubID, me)
		writeJSON(w, http.StatusOK, updated)
		return

	case "import-youtube":
		if me == "" || pl.OwnerUsername != me {
			writeErr(w, http.StatusForbidden, "Yalnızca liste sahibi içe aktarım yapabilir.")
			return
		}
		var req struct {
			URL string `json:"url"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		_, tracks, err := media.ImportYouTubePlaylist(req.URL)
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		var maxPos int
		_ = db.QueryRow("SELECT COALESCE(MAX(position), -1) FROM playlist_tracks WHERE playlist_id = ?", pl.ID).Scan(&maxPos)
		for idx, tr := range tracks {
			_, _ = db.Exec("INSERT INTO playlist_tracks (playlist_id, position, media_id, media_title, media_author, media_thumb, media_duration) VALUES (?, ?, ?, ?, ?, ?, ?)",
				pl.ID, maxPos+1+idx, tr.VideoID, tr.Title, tr.Author, tr.Thumb, tr.Duration)
		}
		if pl.CoverURL == "" && len(tracks) > 0 {
			_, _ = db.Exec("UPDATE playlists SET cover_url = ? WHERE id = ?", tracks[0].Thumb, pl.ID)
		}
		updated, _ := fetchPlaylistDetail(pubID, me)
		writeJSON(w, http.StatusOK, updated)
		return

	case "save":
		if me == "" {
			writeErr(w, http.StatusUnauthorized, "Çalma listesi kaydetmek için giriş yapmalısınız.")
			return
		}
		if pl.OwnerUsername == me {
			writeErr(w, http.StatusBadRequest, "Kendi oluşturduğunuz çalma listesini kaydedemezsiniz.")
			return
		}
		if !pl.IsPublic {
			writeErr(w, http.StatusForbidden, "Gizli bir çalma listesi kaydedilemez.")
			return
		}
		if r.Method == http.MethodDelete {
			_, _ = db.Exec("DELETE FROM saved_playlists WHERE username = ? AND playlist_id = ?", me, pl.ID)
		} else {
			_, _ = db.Exec("INSERT IGNORE INTO saved_playlists (username, playlist_id) VALUES (?, ?)", me, pl.ID)
		}
		updated, _ := fetchPlaylistDetail(pubID, me)
		writeJSON(w, http.StatusOK, updated)
		return
	}

	writeErr(w, http.StatusNotFound, "Bilinmeyen çalma listesi uç noktası.")
}
