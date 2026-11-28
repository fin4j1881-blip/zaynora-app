//go:build windows

package server

import (
	"path/filepath"
	"syscall"
	"unsafe"
)

func getOSDiskStats(path string) (drive string, totalBytes, freeBytes uint64) {
	abs, err := filepath.Abs(path)
	if err != nil || len(abs) < 2 {
		abs = `C:\`
	}
	drive = filepath.VolumeName(abs)
	if drive == "" {
		drive = "C:"
	}
	root := drive + `\`
	ptr, err := syscall.UTF16PtrFromString(root)
	if err != nil {
		return drive, 0, 0
	}
	kernel32 := syscall.NewLazyDLL("kernel32.dll")
	proc := kernel32.NewProc("GetDiskFreeSpaceExW")
	var avail, total, free uint64
	r1, _, _ := proc.Call(
		uintptr(unsafe.Pointer(ptr)),
		uintptr(unsafe.Pointer(&avail)),
		uintptr(unsafe.Pointer(&total)),
		uintptr(unsafe.Pointer(&free)),
	)
	if r1 == 0 {
		return drive, 0, 0
	}
	return drive, total, free
}
