//go:build !windows

package main

import (
	"os/exec"
	"syscall"
)

func prepareCommand(cmd *exec.Cmd) {}

func startupRegistration(path string) (string, error) { return path, nil }

func detachProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}
