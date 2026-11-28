package server

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"wave/internal/textutil"
	"wave/internal/uploads"
)

func handleUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	uname := currentUsername(r)
	if uname == "" {
		writeErr(w, http.StatusUnauthorized, "Dosya yüklemek için giriş yapmalısınız.")
		return
	}
	if !allowUserRate("upload:"+uname, 8, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "Çok sık dosya yüklüyorsunuz. Biraz bekleyin.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 5<<20)
	if err := r.ParseMultipartForm(5 << 20); err != nil {
		writeErr(w, http.StatusBadRequest, "Görsel en fazla 5 MB olabilir.")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Dosya okunamadı.")
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 5<<20))
	if err != nil || len(data) == 0 {
		writeErr(w, http.StatusBadRequest, "Boş dosya.")
		return
	}
	ext, _, secErr := uploads.ValidateBytes(data, "img", true)
	if secErr != "" {
		writeErr(w, http.StatusBadRequest, secErr)
		return
	}
	_ = os.MkdirAll(uploadsRootDir, 0755)
	name := generateToken()[:24] + ext
	if err := os.WriteFile(uploadsPath(name), data, 0644); err != nil {
		writeErr(w, http.StatusInternalServerError, "Dosya kaydedilemedi.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": "/uploads/" + name})
}

func saveCommunityAttachmentFile(w http.ResponseWriter, r *http.Request, maxMB int) (url, origName string, size int64, mimeType string, errMsg string) {
	if maxMB <= 0 {
		maxMB = 5
	}
	maxBytes := int64(maxMB) << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes+(1<<20))
	if err := r.ParseMultipartForm(maxBytes + (1 << 20)); err != nil {
		return "", "", 0, "", fmt.Sprintf("Dosya boyutu sınırı aşılıyor (maks. %d MB).", maxMB)
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		return "", "", 0, "", "Yüklenecek dosya okunamadı."
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil || len(data) == 0 {
		return "", "", 0, "", "Boş dosya yüklenemez."
	}
	if int64(len(data)) > maxBytes {
		return "", "", 0, "", fmt.Sprintf("Dosya boyutu en fazla %d MB olabilir.", maxMB)
	}
	ext, detected, secErr := uploads.ValidateBytes(data, hdr.Filename, false)
	if secErr != "" {
		return "", "", 0, "", secErr
	}
	buf := make([]byte, 12)
	_, _ = rand.Read(buf)
	savedName := "att_" + hex.EncodeToString(buf) + ext
	_ = os.MkdirAll(uploadsRootDir, 0755)
	if err := os.WriteFile(uploadsPath(savedName), data, 0644); err != nil {
		return "", "", 0, "", "Dosya diske yazılamadı."
	}
	cleanOrig := textutil.TruncateRunes(filepath.Base(strings.TrimSpace(hdr.Filename)), 180)
	if cleanOrig == "" {
		cleanOrig = savedName
	}
	return "/uploads/" + savedName, cleanOrig, int64(len(data)), detected, ""
}

func handleAdminUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	if err := r.ParseMultipartForm(2 << 20); err != nil {
		writeErr(w, http.StatusBadRequest, "Rozet görseli en fazla 2 MB olabilir.")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Dosya okunamadı.")
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 2<<20))
	if err != nil || len(data) == 0 {
		writeErr(w, http.StatusBadRequest, "Boş dosya.")
		return
	}
	ext, _, secErr := uploads.ValidateBytes(data, "badge", true)
	if secErr != "" {
		writeErr(w, http.StatusBadRequest, secErr)
		return
	}
	_ = os.MkdirAll(uploadsPath("badges"), 0755)
	buf := make([]byte, 12)
	_, _ = rand.Read(buf)
	name := hex.EncodeToString(buf) + ext
	if err := os.WriteFile(uploadsPath("badges", name), data, 0644); err != nil {
		writeErr(w, http.StatusInternalServerError, "Rozet görseli kaydedilemedi.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"url": "/uploads/badges/" + name})
}

func handleDMUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	me := currentUsername(r)
	if me == "" {
		writeErr(w, http.StatusUnauthorized, "Dosya yüklemek için giriş yapmalısınız.")
		return
	}
	if !allowUserRate("dm_upload:"+me, 8, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "Çok sık dosya yüklüyorsunuz. Biraz bekleyin.")
		return
	}
	attURL, origName, size, mimeType, errMsg := saveCommunityAttachmentFile(w, r, 10)
	if errMsg != "" {
		writeErr(w, http.StatusBadRequest, errMsg)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"url":  attURL,
		"name": origName,
		"size": size,
		"type": mimeType,
	})
}
