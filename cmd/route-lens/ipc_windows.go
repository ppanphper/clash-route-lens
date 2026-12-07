package main

import (
	"context"
	"net"

	"github.com/Microsoft/go-winio"
)

func ipcPaths(raw object, _ bool) []string {
	if path, _ := raw["external-controller-pipe"].(string); path != "" {
		return []string{path}
	}
	return nil
}

func dialIPC(ctx context.Context, path string) (net.Conn, error) {
	return winio.DialPipeContext(ctx, path)
}
