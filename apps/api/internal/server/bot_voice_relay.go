package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
	"wave/internal/textutil"
)

const (
	maxBotStreamBytes     = 24 * 1024 * 1024 // 24 MB per active track
	botStreamBroadcastMin = 16 * 1024        // Start broadcasting once 16 KB arrives
	botStreamTTL          = 15 * time.Minute
)

type BotAudioStream struct {
	ID          string
	CommunityID int
	ChannelID   int
	BotUsername string
	ContentType string
	CreatedAt   time.Time

	mu      sync.Mutex
	cond    *sync.Cond
	buf     []byte
	done    bool
	aborted bool
}

func (s *BotAudioStream) appendBytes(p []byte) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.aborted || len(s.buf) >= maxBotStreamBytes {
		return false
	}
	remain := maxBotStreamBytes - len(s.buf)
	if len(p) > remain {
		p = p[:remain]
	}
	s.buf = append(s.buf, p...)
	s.cond.Broadcast()
	return true
}

func (s *BotAudioStream) finish(aborted bool) {
	s.mu.Lock()
	s.done = true
	if aborted {
		s.aborted = true
	}
	s.cond.Broadcast()
	s.mu.Unlock()
}

type BotAudioRelay struct {
	mu      sync.RWMutex
	byID    map[string]*BotAudioStream
	byOwner map[string]string // "chID:botUsername" -> streamID
}

var botAudioRelay = newBotAudioRelay()

func newBotAudioRelay() *BotAudioRelay {
	r := &BotAudioRelay{
		byID:    make(map[string]*BotAudioStream),
		byOwner: make(map[string]string),
	}
	go r.gcLoop()
	return r
}

func (r *BotAudioRelay) gcLoop() {
	for range time.Tick(2 * time.Minute) {
		now := time.Now()
		r.mu.Lock()
		for id, st := range r.byID {
			if now.Sub(st.CreatedAt) > botStreamTTL {
				st.finish(true)
				delete(r.byID, id)
				key := strconv.Itoa(st.ChannelID) + ":" + st.BotUsername
				if r.byOwner[key] == id {
					delete(r.byOwner, key)
				}
			}
		}
		r.mu.Unlock()
	}
}

func (r *BotAudioRelay) Create(commID, chID int, botUsername, contentType string) *BotAudioStream {
	var raw [10]byte
	_, _ = rand.Read(raw[:])
	id := "bst_" + hex.EncodeToString(raw[:])
	if contentType == "" {
		contentType = "audio/webm"
	}
	st := &BotAudioStream{
		ID:          id,
		CommunityID: commID,
		ChannelID:   chID,
		BotUsername: botUsername,
		ContentType: contentType,
		CreatedAt:   time.Now(),
		buf:         make([]byte, 0, 64*1024),
	}
	st.cond = sync.NewCond(&st.mu)

	ownerKey := strconv.Itoa(chID) + ":" + botUsername
	r.mu.Lock()
	if prevID, ok := r.byOwner[ownerKey]; ok {
		if prev, exists := r.byID[prevID]; exists {
			prev.finish(true)
			delete(r.byID, prevID)
		}
	}
	r.byID[id] = st
	r.byOwner[ownerKey] = id
	r.mu.Unlock()
	return st
}

func (r *BotAudioRelay) StopForBot(chID int, botUsername string) {
	ownerKey := strconv.Itoa(chID) + ":" + botUsername
	r.mu.Lock()
	if prevID, ok := r.byOwner[ownerKey]; ok {
		if prev, exists := r.byID[prevID]; exists {
			prev.finish(true)
			delete(r.byID, prevID)
		}
		delete(r.byOwner, ownerKey)
	}
	r.mu.Unlock()
}

func (r *BotAudioRelay) Get(id string) *BotAudioStream {
	r.mu.RLock()
	st := r.byID[id]
	r.mu.RUnlock()
	return st
}

func sanitizeAudioContentType(raw string) string {
	ct := strings.ToLower(strings.TrimSpace(strings.Split(raw, ";")[0]))
	switch ct {
	case "audio/webm", "video/webm":
		return "audio/webm"
	case "audio/mpeg", "audio/mp3":
		return "audio/mpeg"
	case "audio/ogg", "audio/opus", "application/ogg":
		return "audio/ogg"
	case "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac":
		return "audio/mp4"
	case "audio/wav", "audio/x-wav":
		return "audio/wav"
	case "audio/flac":
		return "audio/flac"
	default:
		return "audio/webm"
	}
}

// POST /api/bot/v1/communities/{pub_id}/voice/stream?channel_id=&username=&title=
// Bot pushes raw audio bytes (WebM/Opus, MP3, OGG, M4A) outbound to ZAYNORA.
// ZAYNORA relays them via same-origin /api/voice/bot-stream/{id} to all listeners in the channel.
func handleBotV1VoiceStreamPush(w http.ResponseWriter, r *http.Request, comm model.Community, bot model.BotApp) {
	q := r.URL.Query()
	reqChID, _ := strconv.Atoi(strings.TrimSpace(q.Get("channel_id")))
	reqUser := strings.TrimSpace(q.Get("username"))
	title := textutil.TruncateRunes(strings.TrimSpace(q.Get("title")), 140)
	if title == "" {
		title = textutil.TruncateRunes(strings.TrimSpace(r.Header.Get("X-Track-Title")), 140)
	}
	if title == "" {
		title = "Bot Ses Akışı"
	}
	ct := sanitizeAudioContentType(firstNonEmpty(q.Get("content_type"), r.Header.Get("Content-Type")))

	chID, _, code, errMsg := resolveVoiceChannelForBot(comm, bot, reqChID, reqUser)
	if errMsg != "" {
		writeErr(w, code, errMsg)
		return
	}
	if hub.GetVoiceChannelInCommunity(bot.BotUsername, comm.ID) != chID {
		joinBotToVoice(comm.ID, chID, bot)
	}

	stream := botAudioRelay.Create(comm.ID, chID, bot.BotUsername, ct)
	streamURL := "/api/voice/bot-stream/" + stream.ID
	bDisp := bot.DisplayName
	if nick := getMemberNicknameCached(comm.ID, bot.BotUsername); nick != "" {
		bDisp = nick
	}
	durSec, _ := strconv.ParseFloat(strings.TrimSpace(q.Get("duration_sec")), 64)
	audio := model.VoiceBotAudio{
		ChannelID:   chID,
		CommunityID: comm.ID,
		BotUsername: bot.BotUsername,
		BotDisplay:  bDisp,
		Mode:        "audio",
		StreamID:    stream.ID,
		URL:         streamURL,
		Title:       title,
		DurationSec: durSec,
		StartedAtMs: time.Now().UnixMilli(),
	}

	broadcasted := false
	emitPlay := func() {
		if broadcasted {
			return
		}
		broadcasted = true
		nowMs := time.Now().UnixMilli()
		audio.StartedAtMs = nowMs
		audio.ServerNowMs = nowMs
		hub.SetVoiceAudio(chID, &audio)
		hub.BroadcastToCommunity(comm.ID, "voice_bot_play", audio)
	}

	tmp := make([]byte, 32*1024)
	total := 0
	for {
		n, err := r.Body.Read(tmp)
		if n > 0 {
			if !stream.appendBytes(tmp[:n]) {
				break
			}
			total += n
			if !broadcasted && total >= botStreamBroadcastMin {
				emitPlay()
			}
		}
		if err != nil {
			break
		}
	}
	stream.finish(total == 0)
	if total == 0 {
		botAudioRelay.StopForBot(chID, bot.BotUsername)
		writeErr(w, http.StatusBadRequest, "Boş ses akışı gönderildi.")
		return
	}
	emitPlay()
	writeJSON(w, http.StatusOK, map[string]any{
		"status":       "ok",
		"stream_id":    stream.ID,
		"url":          streamURL,
		"bytes":        total,
		"content_type": ct,
		"audio":        audio,
	})
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

// GET /api/voice/bot-stream/{streamID}
// Same-origin progressive + Range-seekable audio endpoint for voice channel listeners.
func handleVoiceBotStreamServe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	id := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/voice/bot-stream/"), "/")
	if id == "" || strings.Contains(id, "/") {
		http.NotFound(w, r)
		return
	}
	st := botAudioRelay.Get(id)
	if st == nil {
		http.NotFound(w, r)
		return
	}

	st.mu.Lock()
	done := st.done
	aborted := st.aborted
	var snap []byte
	if done && !aborted {
		snap = st.buf
	}
	st.mu.Unlock()

	if aborted {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Content-Type", st.ContentType)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")

	// When fully buffered, serve with native Range (206 Partial Content) for instant seeking & M4A/MP4 support.
	if done {
		http.ServeContent(w, r, st.ID, st.CreatedAt, bytes.NewReader(snap))
		return
	}

	// Still streaming live from bot: progressive chunked flush as bytes arrive!
	w.Header().Set("Accept-Ranges", "none")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodHead {
		return
	}
	flusher, _ := w.(http.Flusher)
	ctx := r.Context()
	stopWake := context.AfterFunc(ctx, func() {
		st.mu.Lock()
		st.cond.Broadcast()
		st.mu.Unlock()
	})
	defer stopWake()
	offset := 0
	for {
		st.mu.Lock()
		for offset >= len(st.buf) && !st.done && !st.aborted {
			if ctx.Err() != nil {
				st.mu.Unlock()
				return
			}
			st.cond.Wait()
		}
		if st.aborted {
			st.mu.Unlock()
			return
		}
		if offset < len(st.buf) {
			chunk := make([]byte, len(st.buf)-offset)
			copy(chunk, st.buf[offset:])
			offset += len(chunk)
			st.mu.Unlock()
			if _, err := w.Write(chunk); err != nil {
				return
			}
			if flusher != nil {
				flusher.Flush()
			}
			continue
		}
		isDone := st.done
		st.mu.Unlock()
		if isDone {
			return
		}
	}
}
