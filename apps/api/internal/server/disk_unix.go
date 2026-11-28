//go:build !windows

package server

import "syscall"

func getOSDiskStats(path string) (drive string, totalBytes, freeBytes uint64) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return "/", 0, 0
	}
	totalBytes = st.Blocks * uint64(st.Bsize)
	freeBytes = st.Bavail * uint64(st.Bsize)
	return "/", totalBytes, freeBytes
}
