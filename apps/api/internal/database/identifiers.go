package database

import (
	"crypto/rand"
	"database/sql"
	"fmt"
	"math/big"
	"time"
)

func GenerateUserPublicID(db *sql.DB) string {
	for attempt := 0; attempt < 25; attempt++ {
		first, _ := rand.Int(rand.Reader, big.NewInt(9))
		rest, _ := rand.Int(rand.Reader, big.NewInt(100000000000))
		candidate := fmt.Sprintf("%d%011d", first.Int64()+1, rest.Int64())
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM users WHERE public_id = ?", candidate).Scan(&cnt) == nil && cnt == 0 {
			return candidate
		}
	}
	return fmt.Sprintf("%012d", time.Now().UnixNano()%1000000000000)
}

func GenerateBotDiscriminator(db *sql.DB, slug string) string {
	for i := 0; i < 40; i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(9000))
		if err != nil {
			break
		}
		cand := fmt.Sprintf("%04d", 1000+int(n.Int64()))
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM bots WHERE bot_slug = ? AND discriminator = ?", slug, cand).Scan(&cnt) == nil && cnt == 0 {
			return cand
		}
	}
	for i := 1; i <= 9999; i++ {
		cand := fmt.Sprintf("%04d", i)
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM bots WHERE bot_slug = ? AND discriminator = ?", slug, cand).Scan(&cnt) == nil && cnt == 0 {
			return cand
		}
	}
	return "0001"
}

func isAllDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, ch := range s {
		if ch < '0' || ch > '9' {
			return false
		}
	}
	return true
}

// GenerateCommunityPublicID creates a Discord-style 18-digit numeric community ID.
func GenerateCommunityPublicID(db *sql.DB) string {
	for attempt := 0; attempt < 30; attempt++ {
		tsPart := (time.Now().UnixMilli() - 1700000000000)
		if tsPart < 10000000000 {
			tsPart += 10000000000
		}
		rnd, _ := rand.Int(rand.Reader, big.NewInt(9000000))
		candidate := fmt.Sprintf("1%010d%07d", tsPart%10000000000, 1000000+rnd.Int64())
		if len(candidate) > 18 {
			candidate = candidate[:18]
		}
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM communities WHERE public_id = ?", candidate).Scan(&cnt) == nil && cnt == 0 {
			return candidate
		}
	}
	return fmt.Sprintf("1%017d", time.Now().UnixNano()%100000000000000000)
}

// GenerateChannelID creates a Discord-style 15-digit numeric channel ID (exact in JS Number & Go int64).
func GenerateChannelID(db *sql.DB) int64 {
	for attempt := 0; attempt < 30; attempt++ {
		tsPart := (time.Now().UnixMilli() - 1700000000000)
		if tsPart < 0 {
			tsPart = -tsPart
		}
		rnd, _ := rand.Int(rand.Reader, big.NewInt(90000))
		candidate := int64(100000000000000) + ((tsPart % 7999999999) * 100000) + int64(10000) + rnd.Int64()
		var cnt int
		if db.QueryRow("SELECT COUNT(*) FROM community_channels WHERE id = ?", candidate).Scan(&cnt) == nil && cnt == 0 {
			return candidate
		}
	}
	return int64(100000000000000) + (time.Now().UnixNano() % 799999999999999)
}
