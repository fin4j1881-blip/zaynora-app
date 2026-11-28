package server

import "sort"

// ==================== BLUETOOTH-STYLE LISTEN SYNC ====================
func (h *Hub) JoinListenSync(listener, host string) (prevHost string) {
	if listener == "" || host == "" || listener == host {
		return ""
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if prev, ok := h.listenHostOf[listener]; ok {
		if prev == host {
			return ""
		}
		prevHost = prev
		if set := h.listenFollowers[prev]; set != nil {
			delete(set, listener)
			if len(set) == 0 {
				delete(h.listenFollowers, prev)
			}
		}
	}
	h.listenHostOf[listener] = host
	if h.listenFollowers[host] == nil {
		h.listenFollowers[host] = make(map[string]bool)
	}
	h.listenFollowers[host][listener] = true
	return prevHost
}

func (h *Hub) LeaveListenSync(listener string) (prevHost string) {
	if listener == "" {
		return ""
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	prev, ok := h.listenHostOf[listener]
	if !ok {
		return ""
	}
	delete(h.listenHostOf, listener)
	if set := h.listenFollowers[prev]; set != nil {
		delete(set, listener)
		if len(set) == 0 {
			delete(h.listenFollowers, prev)
		}
	}
	return prev
}

func (h *Hub) GetListenFollowers(host string) []string {
	h.mu.RLock()
	defer h.mu.RUnlock()
	set := h.listenFollowers[host]
	out := make([]string, 0, len(set))
	for u := range set {
		out = append(out, u)
	}
	sort.Strings(out)
	return out
}

func (h *Hub) GetListenHost(listener string) string {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.listenHostOf[listener]
}

func (h *Hub) DisconnectHostListeners(host string) []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	set := h.listenFollowers[host]
	if len(set) == 0 {
		return nil
	}
	out := make([]string, 0, len(set))
	for u := range set {
		out = append(out, u)
		if h.listenHostOf[u] == host {
			delete(h.listenHostOf, u)
		}
	}
	delete(h.listenFollowers, host)
	sort.Strings(out)
	return out
}
