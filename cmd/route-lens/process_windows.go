package main

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"
)

func prepareCommand(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}

func startupRegistration(path string) (string, error) {
	if !strings.ContainsAny(path, " \t") {
		return path, nil
	}
	input, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return "", err
	}
	buffer := make([]uint16, 32768)
	size, err := windows.GetShortPathName(input, &buffer[0], uint32(len(buffer)))
	if err == nil && size < uint32(len(buffer)) {
		short := windows.UTF16ToString(buffer[:size])
		if short != "" && !strings.ContainsAny(short, " \t") {
			extension := filepath.Ext(short)
			return strings.TrimSuffix(short, extension) + strings.ToLower(extension), nil
		}
	}
	return "", fmt.Errorf("Clash 的 PowerShell 启动入口需要无空格路径；请用 --install-dir 选择没有空格的安装目录")
}

func detachProcess(cmd *exec.Cmd) {
	const detachedProcess = 0x00000008
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: detachedProcess | syscall.CREATE_NEW_PROCESS_GROUP,
	}
}
