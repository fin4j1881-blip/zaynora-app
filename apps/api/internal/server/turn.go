package server

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/pion/logging"
	"github.com/pion/turn/v4"
)

var (
	turnSecret   string
	turnRealm    string
	turnPublicIP string
	turnPort     int
	turnServer   *turn.Server
)

func detectLocalIPv4() string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return "127.0.0.1"
	}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			if ipNet, ok := a.(*net.IPNet); ok {
				if v4 := ipNet.IP.To4(); v4 != nil && !v4.IsLoopback() {
					return v4.String()
				}
			}
		}
	}
	return "127.0.0.1"
}

// StartTurnServer launches an embedded self-hosted STUN/TURN UDP relay on VDS/localhost.
func StartTurnServer() {
	turnRealm = strings.TrimSpace(os.Getenv("ZAYNORA_TURN_REALM"))
	if turnRealm == "" {
		turnRealm = "zaynora.example.com"
	}
	turnSecret = strings.TrimSpace(os.Getenv("ZAYNORA_TURN_SECRET"))
	if turnSecret == "" {
		turnSecret = generateToken()
	}
	turnPublicIP = strings.TrimSpace(os.Getenv("ZAYNORA_PUBLIC_IP"))
	if turnPublicIP == "" {
		turnPublicIP = detectLocalIPv4()
	}
	turnPort = 3478
	if p, err := strconv.Atoi(strings.TrimSpace(os.Getenv("ZAYNORA_TURN_PORT"))); err == nil && p > 0 {
		turnPort = p
	}

	udpConn, err := net.ListenPacket("udp4", fmt.Sprintf("0.0.0.0:%d", turnPort))
	if err != nil {
		log.Printf("Uyarı: Yerleşik STUN/TURN UDP:%d başlatılamadı (%v); harici veya P2P ICE kullanılacak.", turnPort, err)
		return
	}

	relayIP := net.ParseIP(turnPublicIP)
	if relayIP == nil {
		relayIP = net.ParseIP("127.0.0.1")
	}

	loggerFactory := logging.NewDefaultLoggerFactory()
	srv, err := turn.NewServer(turn.ServerConfig{
		Realm:         turnRealm,
		LoggerFactory: loggerFactory,
		AuthHandler:   turn.NewLongTermAuthHandler(turnSecret, loggerFactory.NewLogger("turn")),
		PacketConnConfigs: []turn.PacketConnConfig{
			{
				PacketConn: udpConn,
				RelayAddressGenerator: &turn.RelayAddressGeneratorStatic{
					RelayAddress: relayIP,
					Address:      "0.0.0.0",
				},
			},
		},
	})
	if err != nil {
		_ = udpConn.Close()
		log.Printf("Uyarı: TURN sunucusu oluşturulamadı: %v", err)
		return
	}
	turnServer = srv
	fmt.Printf("Yerleşik STUN/TURN sunucusu aktif: %s:%d (realm=%s)\n", turnPublicIP, turnPort, turnRealm)
}

func handleRTCIceServers(w http.ResponseWriter, r *http.Request) {
	if currentUsername(r) == "" {
		writeErr(w, http.StatusUnauthorized, "Sesli bağlantı için giriş yapmalısınız.")
		return
	}

	host := strings.TrimSpace(os.Getenv("ZAYNORA_PUBLIC_IP"))
	if host == "" {
		reqHost := strings.TrimSpace(r.Header.Get("X-Forwarded-Host"))
		if idx := strings.Index(reqHost, ","); idx > 0 {
			reqHost = strings.TrimSpace(reqHost[:idx])
		}
		if reqHost == "" {
			reqHost = r.Host
		}
		if h, _, err := net.SplitHostPort(reqHost); err == nil {
			reqHost = h
		}
		if reqHost != "" && reqHost != "localhost" && reqHost != "127.0.0.1" && reqHost != "[::1]" {
			host = reqHost
		} else {
			host = turnPublicIP
		}
	}
	if host == "" {
		host = "127.0.0.1"
	}
	port := turnPort
	if port == 0 {
		port = 3478
	}

	iceServers := []map[string]any{
		{"urls": []string{fmt.Sprintf("stun:%s:%d", host, port), "stun:stun.l.google.com:19302"}},
	}

	if turnSecret != "" {
		if user, pass, err := turn.GenerateLongTermCredentials(turnSecret, 12*time.Hour); err == nil {
			turnURL := fmt.Sprintf("turn:%s:%d?transport=udp", host, port)
			if custom := strings.TrimSpace(os.Getenv("ZAYNORA_TURN_URLS")); custom != "" {
				var urls []string
				for _, u := range strings.Split(custom, ",") {
					if trimmed := strings.TrimSpace(u); trimmed != "" {
						urls = append(urls, trimmed)
					}
				}
				if len(urls) > 0 {
					iceServers = append(iceServers, map[string]any{
						"urls":       urls,
						"username":   user,
						"credential": pass,
					})
				}
			} else {
				iceServers = append(iceServers, map[string]any{
					"urls":       []string{turnURL},
					"username":   user,
					"credential": pass,
				})
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{"ice_servers": iceServers})
}
