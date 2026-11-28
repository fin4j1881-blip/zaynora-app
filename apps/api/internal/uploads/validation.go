package uploads

import (
	"archive/zip"
	"bytes"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"path/filepath"
	"strings"
)

var allowedAttExt = map[string]bool{
	".png": true, ".jpg": true, ".jpeg": true, ".webp": true, ".gif": true,
	".pdf": true, ".txt": true, ".md": true, ".json": true, ".csv": true,
	".zip": true, ".mp3": true, ".wav": true, ".ogg": true, ".mp4": true, ".webm": true,
}

var dangerousInnerExts = map[string]bool{
	".exe": true, ".bat": true, ".cmd": true, ".com": true, ".msi": true, ".dll": true,
	".scr": true, ".pif": true, ".vbs": true, ".vbe": true, ".js": true, ".jse": true,
	".wsf": true, ".wsh": true, ".ps1": true, ".psm1": true, ".sh": true, ".bash": true,
	".php": true, ".phtml": true, ".phar": true, ".asp": true, ".aspx": true, ".jsp": true,
	".hta": true, ".lnk": true, ".reg": true, ".jar": true, ".py": true, ".rb": true,
	".pl": true, ".cgi": true, ".elf": true, ".so": true, ".dylib": true, ".html": true,
	".htm": true, ".svg": true, ".xhtml": true, ".xml": true, ".swf": true,
}

func hasExecutableOrScriptSignature(data []byte) bool {
	if len(data) >= 2 && data[0] == 'M' && data[1] == 'Z' {
		return true // Windows PE / EXE / DLL
	}
	if len(data) >= 4 {
		if data[0] == 0x7f && data[1] == 'E' && data[2] == 'L' && data[3] == 'F' {
			return true // Linux ELF binary
		}
		// Mach-O / Java class
		if (data[0] == 0xfe && data[1] == 0xed && data[2] == 0xfa && (data[3] == 0xce || data[3] == 0xcf)) ||
			((data[0] == 0xce || data[0] == 0xcf) && data[1] == 0xfa && data[2] == 0xed && data[3] == 0xfe) ||
			(data[0] == 0xca && data[1] == 0xfe && data[2] == 0xba && data[3] == 0xbe) {
			return true
		}
		// Windows .lnk shortcut
		if data[0] == 0x4c && data[1] == 0x00 && data[2] == 0x00 && data[3] == 0x00 && len(data) >= 8 && data[4] == 0x01 && data[5] == 0x14 {
			return true
		}
	}
	if len(data) >= 2 && data[0] == '#' && data[1] == '!' {
		return true // Unix shebang script
	}
	headLen := len(data)
	if headLen > 4096 {
		headLen = 4096
	}
	low := strings.ToLower(string(data[:headLen]))
	for _, marker := range []string{"<?php", "<?=", "<script", "<svg", "<!doctype html", "<html", "<iframe", "<object", "<embed", "javascript:"} {
		if strings.Contains(low, marker) {
			return true
		}
	}
	return false
}

func verifyRealImageBytes(data []byte, ext string) bool {
	if ext == ".webp" {
		return len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	}
	cfg, fmtName, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 12000 || cfg.Height > 12000 {
		return false
	}
	switch ext {
	case ".png":
		return fmtName == "png"
	case ".jpg", ".jpeg":
		return fmtName == "jpeg"
	case ".gif":
		return fmtName == "gif"
	}
	return false
}

func verifySafeZipArchive(data []byte) string {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "Bozuk veya geçersiz ZIP arşivi güvenlik nedeniyle reddedildi."
	}
	if len(zr.File) > 300 {
		return "ZIP arşivi çok fazla dosya içeriyor (maks. 300)."
	}
	var totalUncompressed uint64
	for _, f := range zr.File {
		name := strings.ReplaceAll(f.Name, "\\", "/")
		if strings.Contains(name, "..") || strings.HasPrefix(name, "/") {
			return "ZIP arşivinde tehlikeli dosya yolu tespit edildi."
		}
		innerExt := strings.ToLower(filepath.Ext(name))
		if dangerousInnerExts[innerExt] {
			return "ZIP arşivi çalıştırılabilir veya tehlikeli dosya (" + innerExt + ") içeremez."
		}
		totalUncompressed += f.UncompressedSize64
		if totalUncompressed > 150<<20 {
			return "ZIP arşivi sıkıştırılmamış boyut sınırını aşıyor (zip-bomb koruması)."
		}
	}
	return ""
}

func ValidateBytes(data []byte, rawName string, imagesOnly bool) (safeExt, safeMime, errMsg string) {
	if len(data) == 0 {
		return "", "", "Boş dosya yüklenemez."
	}
	if hasExecutableOrScriptSignature(data) {
		return "", "", "Güvenlik taraması: çalıştırılabilir dosya, betik veya zararlı içerik engellendi."
	}
	detected := http.DetectContentType(data)
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(rawName)))
	if dangerousInnerExts[ext] {
		return "", "", "Bu dosya uzantısına (" + ext + ") güvenlik nedeniyle izin verilmiyor."
	}
	if imagesOnly {
		extByMime := map[string]string{
			"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif",
		}[detected]
		if extByMime == "" || !verifyRealImageBytes(data, extByMime) {
			return "", "", "Yalnızca geçerli PNG, JPG, WEBP veya GIF görselleri yüklenebilir."
		}
		return extByMime, detected, ""
	}
	if ext == "" {
		ext = map[string]string{
			"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
			"application/pdf": ".pdf", "text/plain; charset=utf-8": ".txt", "application/zip": ".zip",
		}[detected]
	}
	if !allowedAttExt[ext] {
		return "", "", "Bu dosya türüne güvenlik nedeniyle izin verilmiyor."
	}
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".gif":
		if !verifyRealImageBytes(data, ext) {
			return "", "", "Görsel dosyası doğrulama testinden geçemedi (bozuk veya sahte uzantı)."
		}
	case ".pdf":
		if len(data) < 5 || !bytes.HasPrefix(data, []byte("%PDF-")) {
			return "", "", "Geçersiz PDF başlığı tespit edildi."
		}
	case ".zip":
		if msg := verifySafeZipArchive(data); msg != "" {
			return "", "", msg
		}
	}
	return ext, detected, ""
}

func SafeFileHandler(next http.Handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Clean(r.URL.Path)
		if strings.Contains(r.URL.Path, "..") || strings.Contains(r.URL.Path, "\x00") || strings.Contains(clean, "..") {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		ext := strings.ToLower(filepath.Ext(clean))
		if dangerousInnerExts[ext] {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=604800")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'; script-src 'none'; sandbox")
		isInlineMedia := ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp" || ext == ".gif" ||
			ext == ".mp3" || ext == ".wav" || ext == ".ogg" || ext == ".mp4" || ext == ".webm"
		if !isInlineMedia && ext != "" {
			w.Header().Set("Content-Disposition", "attachment")
		}
		next.ServeHTTP(w, r)
	}
}
