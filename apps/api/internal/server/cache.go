package server

import (
	"encoding/json"
	"strconv"
	"sync"
	"time"

	"wave/internal/model"
)

type cachedPermsEntry struct {
	ctx     *communityPermsCtx
	expires time.Time
}

type cachedSessionEntry struct {
	username string
	expires  time.Time
}

type cachedMembersSet struct {
	members map[string]bool
	banned  map[string]bool
	expires time.Time
}

type cachedCommMeta struct {
	comm    model.Community
	expires time.Time
}

type cachedChanMeta struct {
	commID  int
	kind    string
	expires time.Time
}

type cachedUserCard struct {
	user    model.User
	expires time.Time
}

type cachedNickEntry struct {
	nick    string
	expires time.Time
}

var (
	perfMu          sync.RWMutex
	permsCtxCache   = make(map[int]cachedPermsEntry)
	commMemberSets  = make(map[int]cachedMembersSet)
	commMetaByPub   = make(map[string]cachedCommMeta)
	chanMetaCache   = make(map[int]cachedChanMeta)
	userCardCache   = make(map[string]cachedUserCard)
	nickCache       = make(map[string]cachedNickEntry)
	sessionTokCache = make(map[string]cachedSessionEntry)

	usersCacheMu   sync.RWMutex
	usersJSONBytes []byte
	usersCacheExp  time.Time
)

func invalidateCommunityCaches(commID int) {
	if commID <= 0 {
		return
	}
	perfMu.Lock()
	delete(permsCtxCache, commID)
	delete(commMemberSets, commID)
	for pub, cm := range commMetaByPub {
		if cm.comm.ID == commID {
			delete(commMetaByPub, pub)
		}
	}
	for chID, ch := range chanMetaCache {
		if ch.commID == commID {
			delete(chanMetaCache, chID)
		}
	}
	nickCache = make(map[string]cachedNickEntry)
	perfMu.Unlock()
	if botGW != nil {
		botGW.InvalidateBotCaches("", commID)
	}
}

func getChannelMetaCached(chID int) (commID int, kind string, ok bool) {
	if chID <= 0 {
		return 0, "", false
	}
	now := time.Now()
	perfMu.RLock()
	if cm, found := chanMetaCache[chID]; found && now.Before(cm.expires) {
		perfMu.RUnlock()
		return cm.commID, cm.kind, true
	}
	perfMu.RUnlock()
	var cID int
	var k string
	if db.QueryRow("SELECT community_id, kind FROM community_channels WHERE id = ?", chID).Scan(&cID, &k) != nil {
		return 0, "", false
	}
	perfMu.Lock()
	chanMetaCache[chID] = cachedChanMeta{commID: cID, kind: k, expires: now.Add(30 * time.Second)}
	perfMu.Unlock()
	return cID, k, true
}

func getUserCardCached(username string) (model.User, error) {
	now := time.Now()
	perfMu.RLock()
	if entry, ok := userCardCache[username]; ok && now.Before(entry.expires) {
		perfMu.RUnlock()
		return entry.user, nil
	}
	perfMu.RUnlock()
	u, err := fetchUserByUsername(username)
	if err != nil {
		return u, err
	}
	if u.IsBot {
		enrichBotUser(&u)
	}
	perfMu.Lock()
	if len(userCardCache) > 3000 {
		userCardCache = make(map[string]cachedUserCard)
	}
	userCardCache[username] = cachedUserCard{user: u, expires: now.Add(15 * time.Second)}
	perfMu.Unlock()
	return u, nil
}

func getMemberNicknameCached(commID int, username string) string {
	key := strconv.Itoa(commID) + ":" + username
	now := time.Now()
	perfMu.RLock()
	if entry, ok := nickCache[key]; ok && now.Before(entry.expires) {
		perfMu.RUnlock()
		return entry.nick
	}
	perfMu.RUnlock()
	var nick string
	_ = db.QueryRow("SELECT COALESCE(nickname, '') FROM community_members WHERE community_id = ? AND username = ?", commID, username).Scan(&nick)
	perfMu.Lock()
	if len(nickCache) > 4000 {
		nickCache = make(map[string]cachedNickEntry)
	}
	nickCache[key] = cachedNickEntry{nick: nick, expires: now.Add(15 * time.Second)}
	perfMu.Unlock()
	return nick
}

func getCommunityByPublicIDFast(pubID, viewer string) (model.Community, error) {
	now := time.Now()
	perfMu.RLock()
	if cm, ok := commMetaByPub[pubID]; ok && now.Before(cm.expires) {
		c := cm.comm
		perfMu.RUnlock()
		isMem, _ := getCommunityMemberAndBanStatusCached(c.ID, viewer)
		c.IsMember = isMem
		return c, nil
	}
	perfMu.RUnlock()

	c, err := fetchCommunityByPublicID(pubID, viewer)
	if err == nil {
		perfMu.Lock()
		commMetaByPub[pubID] = cachedCommMeta{comm: c, expires: now.Add(6 * time.Second)}
		perfMu.Unlock()
	}
	return c, err
}

func invalidateSessionToken(tok string) {
	if tok == "" {
		return
	}
	perfMu.Lock()
	delete(sessionTokCache, tok)
	perfMu.Unlock()
}

func invalidateSessionUser(username string) {
	if username == "" {
		return
	}
	perfMu.Lock()
	for k, v := range sessionTokCache {
		if v.username == username {
			delete(sessionTokCache, k)
		}
	}
	perfMu.Unlock()
}

func invalidateUsersCache() {
	usersCacheMu.Lock()
	usersJSONBytes = nil
	usersCacheExp = time.Time{}
	usersCacheMu.Unlock()
	perfMu.Lock()
	userCardCache = make(map[string]cachedUserCard)
	perfMu.Unlock()
}

func getAllUsersJSONCached() ([]byte, error) {
	now := time.Now()
	usersCacheMu.RLock()
	if len(usersJSONBytes) > 0 && now.Before(usersCacheExp) {
		out := usersJSONBytes
		usersCacheMu.RUnlock()
		return out, nil
	}
	usersCacheMu.RUnlock()

	users, err := fetchAllUsers()
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(users)
	if err != nil {
		return nil, err
	}
	usersCacheMu.Lock()
	usersJSONBytes = raw
	usersCacheExp = now.Add(2 * time.Second)
	usersCacheMu.Unlock()
	return raw, nil
}

func getCommunityPermsCtxCached(comm model.Community) *communityPermsCtx {
	now := time.Now()
	perfMu.RLock()
	if entry, ok := permsCtxCache[comm.ID]; ok && now.Before(entry.expires) {
		perfMu.RUnlock()
		return entry.ctx
	}
	perfMu.RUnlock()

	ctx := buildCommunityPermsCtx(comm)
	perfMu.Lock()
	permsCtxCache[comm.ID] = cachedPermsEntry{ctx: ctx, expires: now.Add(6 * time.Second)}
	perfMu.Unlock()
	return ctx
}

func getCommunityMemberAndBanStatusCached(commID int, uname string) (isMem bool, isBanned bool) {
	if commID <= 0 || uname == "" {
		return false, false
	}
	now := time.Now()
	perfMu.RLock()
	if entry, ok := commMemberSets[commID]; ok && now.Before(entry.expires) {
		m := entry.members[uname]
		b := entry.banned[uname]
		perfMu.RUnlock()
		return m, b
	}
	perfMu.RUnlock()

	mSet := make(map[string]bool)
	if rows, err := db.Query("SELECT username FROM community_members WHERE community_id = ?", commID); err == nil {
		for rows.Next() {
			var u string
			if rows.Scan(&u) == nil {
				mSet[u] = true
			}
		}
		rows.Close()
	}
	bSet := make(map[string]bool)
	if rows, err := db.Query("SELECT username FROM community_bans WHERE community_id = ?", commID); err == nil {
		for rows.Next() {
			var u string
			if rows.Scan(&u) == nil {
				bSet[u] = true
			}
		}
		rows.Close()
	}

	perfMu.Lock()
	commMemberSets[commID] = cachedMembersSet{members: mSet, banned: bSet, expires: now.Add(6 * time.Second)}
	perfMu.Unlock()
	return mSet[uname], bSet[uname]
}
