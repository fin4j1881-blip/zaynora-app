package server

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"time"

	"wave/internal/credentials"
	"wave/internal/database"
	"wave/internal/model"
)

var englishUserRegexp = regexp.MustCompile(`^[a-z0-9._]{3,16}$`)

func generateToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func generateCode(prefix string, digits int) string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	var sb strings.Builder
	sb.WriteString(prefix)
	for i := 0; i < digits; i++ {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		sb.WriteByte(chars[n.Int64()])
	}
	return sb.String()
}

func handleBootstrap(w http.ResponseWriter, r *http.Request) {
	var mePtr *model.User
	uname := currentUsername(r)
	if uname != "" {
		if u, err := fetchUserByUsername(uname); err == nil {
			restoreActiveStatus(&u)
			mePtr = &u
		}
	}
	users, err := fetchAllUsers()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Kullanıcılar yüklenemedi.")
		return
	}
	rooms, err := fetchAllRooms()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Odalar yüklenemedi.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"me":            mePtr,
		"users":         users,
		"rooms":         rooms,
		"status_modes":  model.StatusModes,
		"effects":       getEffectiveCatalogEffects(),
		"friends_state": getFriendsPayload(uname),
		"is_admin_demo": requireAdmin(r),
	})
}

func handleRegister(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Username    string `json:"username"`
		DisplayName string `json:"display_name"`
		Email       string `json:"email"`
		BirthDate   string `json:"birth_date"`
		Password    string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz istek verisi.")
		return
	}
	uname := strings.ToLower(strings.TrimSpace(req.Username))
	if !englishUserRegexp.MatchString(uname) {
		writeErr(w, http.StatusBadRequest, "Kullanıcı adı yalnızca İngilizce harfler (a-z), rakam, nokta ve alt çizgi içerebilir (3-16 karakter).")
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email != "" && (!strings.Contains(email, "@") || !strings.Contains(email, ".") || len(email) > 150) {
		writeErr(w, http.StatusBadRequest, "Geçerli bir e-posta adresi girin.")
		return
	}
	bdate := strings.TrimSpace(req.BirthDate)
	if len(bdate) > 20 {
		bdate = bdate[:20]
	}
	if len(req.Password) < 4 {
		writeErr(w, http.StatusBadRequest, "Şifre en az 4 karakter olmalıdır.")
		return
	}
	disp := strings.TrimSpace(req.DisplayName)
	if disp == "" {
		disp = strings.ToUpper(uname[:1]) + uname[1:]
	}
	if len([]rune(disp)) > 24 {
		disp = string([]rune(disp)[:24])
	}

	var exists int
	if db.QueryRow("SELECT COUNT(*) FROM users WHERE username = ?", uname).Scan(&exists) == nil && exists > 0 {
		writeErr(w, http.StatusConflict, "Bu kullanıcı adı zaten alınmış.")
		return
	}

	pubID := database.GenerateUserPublicID(db)
	colors := []string{"#5B76E8", "#3B9C88", "#C87D55", "#9B6FD6", "#D46A8E", "#4A90B8"}
	color := colors[int(time.Now().UnixNano())%len(colors)]
	_, err := db.Exec(`INSERT INTO users (username, public_id, display_name, email, birth_date, password_hash, bio, avatar_color, accent_color, status, preferred_status, dm_privacy, share_activity, auto_open_video, credits, active_effect, active_avatar_decor, active_nameplate, name_font, name_gradient, owned_effects)
		VALUES (?, ?, ?, ?, ?, ?, 'Müzik ve video keşfinde.', ?, ?, 'online', 'online', 'everyone', 1, 0, 500, 'none', 'none', 'none', 'default', 'none', 'none')`,
		uname, pubID, disp, email, bdate, credentials.HashPassword(req.Password), color, color)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Kayıt oluşturulamadı.")
		return
	}
	database.LogCredit(db, uname, 500, "Hoş geldin kredisi")
	recordAdminLog("user", "user_registered", "@"+uname, disp, "Yeni hesap oluşturuldu (+500 başlangıç kredisi)")
	tok := createSession(w, r, uname)
	u, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusCreated, map[string]any{"user": u, "token": tok, "friends_state": getFriendsPayload(uname)})
}

func handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeErr(w, http.StatusBadRequest, "Geçersiz giriş bilgisi.")
		return
	}
	uname := strings.ToLower(strings.TrimSpace(req.Username))
	if !englishUserRegexp.MatchString(uname) {
		writeErr(w, http.StatusBadRequest, "Kullanıcı adı yalnızca İngilizce karakterler (a-z, 0-9, ., _) içermelidir.")
		return
	}
	var dbHash, pref string
	var isBot bool
	err := db.QueryRow("SELECT password_hash, preferred_status, COALESCE(is_bot, 0) FROM users WHERE username = ?", uname).Scan(&dbHash, &pref, &isBot)
	if isBot {
		writeErr(w, http.StatusForbidden, "Bot hesapları parola ile giriş yapamaz.")
		return
	}
	if err == sql.ErrNoRows || !credentials.VerifyPassword(req.Password, dbHash) {
		writeErr(w, http.StatusUnauthorized, "Kullanıcı adı veya şifre hatalı.")
		return
	}
	nextStatus := "online"
	if pref == "dnd" || pref == "offline" {
		nextStatus = pref
	}
	_, _ = db.Exec("UPDATE users SET status = ? WHERE username = ?", nextStatus, uname)
	tok := createSession(w, r, uname)
	u, _ := fetchUserByUsername(uname)
	hub.Broadcast("users_changed", map[string]string{"username": uname})
	writeJSON(w, http.StatusOK, map[string]any{"user": u, "token": tok, "friends_state": getFriendsPayload(uname)})
}

func handleLogout(w http.ResponseWriter, r *http.Request) {
	tok := extractToken(r)
	uname := currentUsername(r)
	if tok != "" {
		_, _ = db.Exec("DELETE FROM sessions WHERE token = ?", tok)
	}
	invalidateSessionToken(extractToken(r))
	http.SetCookie(w, &http.Cookie{Name: "zaynora_token", Value: "", Path: "/", HttpOnly: true, Secure: isHTTPSRequest(r), MaxAge: -1})
	if uname != "" {
		hub.ForceOffline(uname)
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleMe(w http.ResponseWriter, r *http.Request) {
	uname := currentUsername(r)
	if uname == "" {
		writeJSON(w, http.StatusOK, map[string]any{"user": nil})
		return
	}
	u, err := fetchUserByUsername(uname)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"user": nil})
		return
	}
	restoreActiveStatus(&u)
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}
