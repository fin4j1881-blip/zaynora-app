package server

import (
	"database/sql"
	"log"
	"math/rand/v2"
	"net/http"
	"time"

	"wave/internal/model"
)

const chestTrialHours = 24

var chestCategoryColumn = map[string]string{
	"avatar":    "active_avatar_decor",
	"card":      "active_effect",
	"nameplate": "active_nameplate",
}

// activeChestTrial returns the effect a user is currently trying from the daily chest, or "".
func activeChestTrial(username string) string {
	var id string
	_ = db.QueryRow(`SELECT effect_id FROM daily_effect_chest
		WHERE username = ? AND restored = 0 AND expires_at > NOW()`, username).Scan(&id)
	return id
}

// userCanUseEffect reports whether a user may equip an effect: owned, or an active chest trial.
func userCanUseEffect(u model.User, id string) bool {
	return userOwnsEffect(u, id) || (id != "" && activeChestTrial(u.Username) == id)
}

type chestTrial struct {
	EffectID     string           `json:"effect_id"`
	Category     string           `json:"category"`
	Effect       model.EffectItem `json:"effect"`
	ExpiresAt    int64            `json:"expires_at"`
	RemainingSec int64            `json:"remaining_sec"`
}

func fetchChestState(username string) (available bool, nextInSec int64, trial *chestTrial) {
	var lastIsToday, restored int
	var effID, cat string
	var expiresUnix, nowUnix, midnightUnix int64
	err := db.QueryRow(`SELECT last_open_date = CURDATE(), restored, effect_id, category,
			UNIX_TIMESTAMP(expires_at), UNIX_TIMESTAMP(NOW()), UNIX_TIMESTAMP(CURDATE() + INTERVAL 1 DAY)
		FROM daily_effect_chest WHERE username = ?`, username).
		Scan(&lastIsToday, &restored, &effID, &cat, &expiresUnix, &nowUnix, &midnightUnix)
	if err == sql.ErrNoRows {
		return true, 0, nil
	}
	if err != nil {
		return false, 0, nil
	}
	available = lastIsToday == 0
	if !available {
		nextInSec = max(0, midnightUnix-nowUnix)
	}
	if restored == 0 && expiresUnix > nowUnix {
		ef, _ := model.FindEffect(effID)
		trial = &chestTrial{EffectID: effID, Category: cat, Effect: ef, ExpiresAt: expiresUnix, RemainingSec: expiresUnix - nowUnix}
	}
	return available, nextInSec, trial
}

// handleChestStatus serves GET /api/chest.
func handleChestStatus(w http.ResponseWriter, r *http.Request) {
	me := currentUsername(r)
	if me == "" {
		writeJSON(w, http.StatusOK, map[string]any{"available": false, "logged_in": false})
		return
	}
	available, next, trial := fetchChestState(me)
	writeJSON(w, http.StatusOK, map[string]any{"available": available, "logged_in": true, "next_open_in_sec": next, "trial": trial})
}

// handleChestOpen serves POST /api/chest/open: once per day, equips a random unowned effect for 24 hours.
func handleChestOpen(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Sandığı açmak için giriş yapmalısın.")
		return
	}
	u, err := fetchUserByUsername(me)
	if err != nil || u.IsBot {
		writeErr(w, http.StatusNotFound, "Kullanıcı bulunamadı.")
		return
	}

	// Reject a second open before touching today's trial.
	if available, _, _ := fetchChestState(me); !available {
		writeErr(w, http.StatusConflict, "Bugünkü sandığını zaten açtın. Yarın yeni bir sandık seni bekliyor!")
		return
	}

	candidates := make([]model.EffectItem, 0)
	for _, ef := range getEffectiveCatalogEffects() {
		if _, ok := chestCategoryColumn[ef.Category]; ok && !userOwnsEffect(u, ef.ID) {
			candidates = append(candidates, ef)
		}
	}
	if len(candidates) == 0 {
		writeErr(w, http.StatusConflict, "Tüm efektlere zaten sahipsin — sandıkta deneyecek yeni bir şey kalmadı.")
		return
	}

	// Close yesterday's trial first so its previous value is restored correctly.
	restoreChestTrial(me)

	_, _ = db.Exec(`INSERT IGNORE INTO daily_effect_chest (username, last_open_date, expires_at, restored)
		VALUES (?, '2000-01-01', NOW(), 1)`, me)
	pick := candidates[rand.IntN(len(candidates))]
	col := chestCategoryColumn[pick.Category]
	u, _ = fetchUserByUsername(me)
	prev := map[string]string{"avatar": u.ActiveAvatarDecor, "card": u.ActiveEffect, "nameplate": u.ActiveNameplate}[pick.Category]
	if prev == "" {
		prev = "none"
	}

	// Atomic once-per-day claim.
	res, err := db.Exec(`UPDATE daily_effect_chest
		SET last_open_date = CURDATE(), effect_id = ?, category = ?, previous_value = ?,
			expires_at = NOW() + INTERVAL ? HOUR, restored = 0
		WHERE username = ? AND last_open_date < CURDATE()`, pick.ID, pick.Category, prev, chestTrialHours, me)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Sandık açılamadı.")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeErr(w, http.StatusConflict, "Bugünkü sandığını zaten açtın. Yarın yeni bir sandık seni bekliyor!")
		return
	}
	_, _ = db.Exec("UPDATE users SET "+col+" = ? WHERE username = ?", pick.ID, me)

	updated, _ := fetchUserByUsername(me)
	hub.Broadcast("users_changed", map[string]string{"username": me})
	_, next, trial := fetchChestState(me)
	writeJSON(w, http.StatusOK, map[string]any{"effect": pick, "trial": trial, "next_open_in_sec": next, "user": updated})
}

// restoreChestTrial ends a user's pending trial: if the trial effect is still equipped and
// the user has not bought it meanwhile, the previously equipped item comes back.
func restoreChestTrial(username string) {
	var effID, cat, prev string
	if db.QueryRow(`SELECT effect_id, category, previous_value FROM daily_effect_chest WHERE username = ? AND restored = 0`, username).
		Scan(&effID, &cat, &prev) != nil {
		return
	}
	res, err := db.Exec("UPDATE daily_effect_chest SET restored = 1 WHERE username = ? AND restored = 0", username)
	if err != nil {
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return
	}
	col, ok := chestCategoryColumn[cat]
	u, err := fetchUserByUsername(username)
	if !ok || err != nil || userOwnsEffect(u, effID) {
		return
	}
	current := map[string]string{"avatar": u.ActiveAvatarDecor, "card": u.ActiveEffect, "nameplate": u.ActiveNameplate}[cat]
	if current != effID {
		return
	}
	if prev != "none" && !userOwnsEffect(u, prev) {
		prev = "none"
	}
	_, _ = db.Exec("UPDATE users SET "+col+" = ? WHERE username = ?", prev, username)
	hub.Broadcast("users_changed", map[string]string{"username": username})
}

// StartChestExpiryWorker restores expired chest trials every minute.
func StartChestExpiryWorker() {
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			expireChestTrials()
			<-ticker.C
		}
	}()
}

func expireChestTrials() {
	defer func() {
		if rec := recover(); rec != nil {
			log.Println("chest expiry worker:", rec)
		}
	}()
	rows, err := db.Query("SELECT username FROM daily_effect_chest WHERE restored = 0 AND expires_at <= NOW() LIMIT 500")
	if err != nil {
		return
	}
	var names []string
	for rows.Next() {
		var n string
		if rows.Scan(&n) == nil {
			names = append(names, n)
		}
	}
	rows.Close()
	for _, n := range names {
		restoreChestTrial(n)
	}
	_, _ = db.Exec("DELETE v FROM room_queue_votes v LEFT JOIN room_queue q ON q.id = v.queue_id WHERE q.id IS NULL")
}
