package server

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"wave/internal/model"
)

type SSEClient struct {
	ch       chan string
	username string
	roomID   int
}

type commMembersCacheEntry struct {
	members []string
	expires time.Time
}

// Hub manages SSE streams, multi-tab presence, rooms, community broadcasts, voice rosters, and listen sync.
type Hub struct {
	mu               sync.RWMutex
	clients          map[*SSEClient]bool
	offlineTimers    map[string]*time.Timer
	voiceChannels    map[int]map[string]model.VoiceParticipant // channelID -> username -> participant
	voiceCommunity   map[int]int                               // channelID -> communityID
	voiceStartedAt   map[int]int64                             // channelID -> unix ms when first user entered
	voiceAudio       map[int]map[string]*model.VoiceBotAudio   // channelID -> botUsername -> active bot audio
	listenHostOf     map[string]string                         // listener -> host
	listenFollowers  map[string]map[string]bool                // host -> set of listeners
	commMembersMu    sync.RWMutex
	commMembersCache map[int]commMembersCacheEntry
	db               *sql.DB
}

func NewHub(database *sql.DB) *Hub {
	return &Hub{
		clients:          make(map[*SSEClient]bool),
		offlineTimers:    make(map[string]*time.Timer),
		voiceChannels:    make(map[int]map[string]model.VoiceParticipant),
		voiceCommunity:   make(map[int]int),
		voiceStartedAt:   make(map[int]int64),
		voiceAudio:       make(map[int]map[string]*model.VoiceBotAudio),
		listenHostOf:     make(map[string]string),
		listenFollowers:  make(map[string]map[string]bool),
		commMembersCache: make(map[int]commMembersCacheEntry),
		db:               database,
	}
}

func (h *Hub) SetClientRoom(username string, roomID int) {
	if username == "" {
		return
	}
	h.mu.Lock()
	for cl := range h.clients {
		if cl.username == username {
			cl.roomID = roomID
		}
	}
	h.mu.Unlock()
}

func (h *Hub) GetTrafficCounts() (sseClients, onlineUsers, voiceUsers, voiceChannels int) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	sseClients = len(h.clients)
	onlineSet := map[string]bool{}
	for cl := range h.clients {
		if cl.username != "" {
			onlineSet[cl.username] = true
		}
	}
	onlineUsers = len(onlineSet)
	for _, members := range h.voiceChannels {
		if len(members) > 0 {
			voiceChannels++
			voiceUsers += len(members)
		}
	}
	return
}

// ==================== SSE SENDERS ====================
func formatSSE(eventType string, payload any) string {
	b, _ := json.Marshal(map[string]any{"type": eventType, "data": payload})
	return fmt.Sprintf("data: %s\n\n", b)
}

func (h *Hub) Broadcast(eventType string, payload any) {
	if eventType == "users_changed" {
		invalidateUsersCache()
	}
	msg := formatSSE(eventType, payload)
	h.mu.RLock()
	defer h.mu.RUnlock()
	for cl := range h.clients {
		select {
		case cl.ch <- msg:
		default:
		}
	}
}

func (h *Hub) SendToUsers(usernames []string, eventType string, payload any) {
	if len(usernames) == 0 {
		return
	}
	targets := make(map[string]bool, len(usernames))
	for _, u := range usernames {
		targets[strings.ToLower(strings.TrimSpace(u))] = true
	}
	msg := formatSSE(eventType, payload)
	h.mu.RLock()
	defer h.mu.RUnlock()
	for cl := range h.clients {
		if targets[cl.username] {
			select {
			case cl.ch <- msg:
			default:
			}
		}
	}
}

func (h *Hub) BroadcastToRoom(roomID int, eventType string, payload any) {
	if roomID <= 0 {
		return
	}
	msg := formatSSE(eventType, payload)
	h.mu.RLock()
	defer h.mu.RUnlock()
	for cl := range h.clients {
		if cl.roomID == roomID {
			select {
			case cl.ch <- msg:
			default:
			}
		}
	}
}

func (h *Hub) InvalidateCommunityMembers(communityID int) {
	h.commMembersMu.Lock()
	delete(h.commMembersCache, communityID)
	h.commMembersMu.Unlock()
}

func (h *Hub) getCommunityMembersCached(communityID int) []string {
	now := time.Now()
	h.commMembersMu.RLock()
	if entry, ok := h.commMembersCache[communityID]; ok && now.Before(entry.expires) {
		h.commMembersMu.RUnlock()
		return entry.members
	}
	h.commMembersMu.RUnlock()

	rows, err := h.db.Query("SELECT username FROM community_members WHERE community_id = ?", communityID)
	if err != nil {
		return nil
	}
	var members []string
	for rows.Next() {
		var u string
		if rows.Scan(&u) == nil {
			members = append(members, u)
		}
	}
	rows.Close()

	h.commMembersMu.Lock()
	h.commMembersCache[communityID] = commMembersCacheEntry{members: members, expires: now.Add(5 * time.Second)}
	h.commMembersMu.Unlock()
	return members
}

func (h *Hub) BroadcastToCommunity(communityID int, eventType string, payload any) {
	if communityID <= 0 || h.db == nil {
		return
	}
	if eventType == "community_changed" || eventType == "community_removed" || eventType == "community_deleted" {
		h.InvalidateCommunityMembers(communityID)
		invalidateCommunityCaches(communityID)
	}
	go func() {
		members := h.getCommunityMembersCached(communityID)
		h.SendToUsers(members, eventType, payload)
	}()
}
