package credentials

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

func HashPassword(password string) string {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	saltHex := hex.EncodeToString(salt)
	return saltHex + "$" + deriveHash(saltHex, password)
}

func deriveHash(saltHex, password string) string {
	sum := sha256.Sum256([]byte(saltHex + ":" + password))
	for i := 0; i < 4096; i++ {
		sum = sha256.Sum256(sum[:])
	}
	return hex.EncodeToString(sum[:])
}

func VerifyPassword(password, stored string) bool {
	parts := strings.SplitN(stored, "$", 2)
	if len(parts) != 2 {
		return false
	}
	return deriveHash(parts[0], password) == parts[1]
}
