package server

import (
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

func handlePing(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ts": time.Now().UnixMilli()})
}

var pingWSUpgrader = websocket.Upgrader{
	ReadBufferSize:  256,
	WriteBufferSize: 256,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

// handleWSPing provides a zero-DB, zero-mutex persistent WebSocket echo for accurate raw RTT measurement.
func handleWSPing(w http.ResponseWriter, r *http.Request) {
	conn, err := pingWSUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	conn.SetReadLimit(128)
	for {
		_ = conn.SetReadDeadline(time.Now().Add(45 * time.Second))
		mt, msg, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if mt == websocket.TextMessage && strings.HasPrefix(string(msg), "p") {
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if conn.WriteMessage(websocket.TextMessage, msg) != nil {
				return
			}
		}
	}
}
