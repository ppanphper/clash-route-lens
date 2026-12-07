//go:build !windows

package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"runtime"
)

func ipcPaths(raw object, useVergeService bool) []string {
	paths := []string{}
	if runtime.GOOS == "darwin" && useVergeService {
		paths = append(paths, fmt.Sprintf("/var/run/clash-verge-service/users/%d/verge-mihomo.sock", os.Getuid()))
	}
	if path, _ := raw["external-controller-unix"].(string); path != "" {
		paths = append(paths, path)
	}
	return paths
}

func dialIPC(ctx context.Context, path string) (net.Conn, error) {
	return (&net.Dialer{}).DialContext(ctx, "unix", path)
}
