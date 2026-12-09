package main

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"go.yaml.in/yaml/v3"
)

type managedOptions struct {
	InstallDir string
	VergeDir   string
	ConfigPath string
	Port       int
}

var defaultWebUIs = []string{
	"https://metacubex.github.io/metacubexd/#/setup?http=true&hostname=%host&port=%port&secret=%secret",
	"https://yacd.metacubex.one/?hostname=%host&port=%port&secret=%secret",
	"https://board.zash.run.place/#/setup?http=true&hostname=%host&port=%port&secret=%secret",
}

func userDataDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support"), nil
	case "windows":
		return os.Getenv("APPDATA"), nil
	default:
		if root := os.Getenv("XDG_DATA_HOME"); root != "" {
			return root, nil
		}
		return filepath.Join(home, ".local", "share"), nil
	}
}

func (o *managedOptions) resolve() error {
	root, err := userDataDir()
	if err != nil {
		return err
	}
	if o.InstallDir == "" {
		o.InstallDir = filepath.Join(root, "clash-route-lens")
	}
	if o.VergeDir == "" {
		o.VergeDir = filepath.Join(root, "io.github.clash-verge-rev.clash-verge-rev")
	}
	if o.ConfigPath == "" {
		o.ConfigPath = filepath.Join(o.VergeDir, "clash-verge.yaml")
	}
	for _, value := range []*string{&o.InstallDir, &o.VergeDir, &o.ConfigPath} {
		*value, err = filepath.Abs(*value)
		if err != nil {
			return err
		}
	}
	return nil
}

func executableName() string {
	if runtime.GOOS == "windows" {
		return "route-lens.exe"
	}
	return "route-lens"
}

func (o managedOptions) executable() string {
	return filepath.Join(o.InstallDir, executableName())
}

func (o managedOptions) arguments(mode string) []string {
	return []string{mode, "--install-dir", o.InstallDir, "--verge-dir", o.VergeDir, "--config", o.ConfigPath, "--port", strconv.Itoa(o.Port)}
}

func copyExecutable(source, target string) error {
	source, err := filepath.Abs(source)
	if err != nil || source == target {
		return err
	}
	in, err := os.Open(source)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(out, in)
	closeErr := out.Close()
	if copyErr != nil {
		return copyErr
	}
	return closeErr
}

func yamlField(mapping *yaml.Node, key string) *yaml.Node {
	for i := 0; i < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == key {
			return mapping.Content[i+1]
		}
	}
	node := &yaml.Node{}
	mapping.Content = append(mapping.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key}, node)
	return node
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\"'\"'") + "'"
}

func batchQuote(value string) string {
	return "\"" + strings.ReplaceAll(value, "%", "%%") + "\""
}

func startupScript(o managedOptions, previous string) string {
	args := o.arguments("--managed")
	if runtime.GOOS == "windows" {
		lines := []string{"@echo off", "setlocal DisableDelayedExpansion", "chcp 65001 >nul"}
		if previous != "" {
			command := "call "
			if strings.EqualFold(filepath.Ext(previous), ".ps1") {
				command = "powershell -File "
			}
			lines = append(lines, "pushd "+batchQuote(filepath.Dir(previous)), command+batchQuote(previous), "popd")
		}
		command := batchQuote(o.executable())
		for _, arg := range args {
			command += " " + batchQuote(arg)
		}
		return strings.Join(append(lines, command, ""), "\r\n")
	}
	lines := []string{"#!/bin/sh"}
	if previous != "" {
		lines = append(lines, "(cd "+shellQuote(filepath.Dir(previous))+" && bash "+shellQuote(previous)+")")
	}
	command := "exec " + shellQuote(o.executable())
	for _, arg := range args {
		command += " " + shellQuote(arg)
	}
	return strings.Join(append(lines, command, ""), "\n")
}

func installManaged(o managedOptions) error {
	settingsPath := filepath.Join(o.VergeDir, "verge.yaml")
	content, err := os.ReadFile(settingsPath)
	if err != nil {
		return fmt.Errorf("请先运行 Clash Verge 完成初始化，然后退出客户端再接入：%w", err)
	}
	var document yaml.Node
	if err := yaml.Unmarshal(content, &document); err != nil {
		return err
	}
	if len(document.Content) == 0 || document.Content[0].Kind != yaml.MappingNode {
		return fmt.Errorf("请使用 Clash Verge 的 verge.yaml 设置文件")
	}
	if err := os.MkdirAll(o.InstallDir, 0o755); err != nil {
		return err
	}
	source, err := os.Executable()
	if err != nil {
		return err
	}
	extension := ".sh"
	if runtime.GOOS == "windows" {
		extension = ".bat"
	}
	hook := filepath.Join(o.InstallDir, "clash-startup"+extension)
	settings := document.Content[0]
	startup := yamlField(settings, "startup_script")
	previous := ""
	if startup.Tag == "!!str" {
		previous = startup.Value
	}
	alreadyRegistered := previous == hook
	if current, err := os.Stat(previous); err == nil {
		if target, err := os.Stat(hook); err == nil {
			alreadyRegistered = os.SameFile(current, target)
		}
	}
	script := startupScript(o, previous)
	installedOptions := o
	if alreadyRegistered {
		existing, err := os.ReadFile(hook)
		if err != nil {
			return err
		}
		// The generated manager command is last; preserve the chained hook above it.
		oldLines := strings.TrimRight(string(existing), "\r\n")
		newLines := strings.TrimRight(startupScript(o, ""), "\r\n")
		// The final argument is the registered port, including during a port change.
		installedOptions.Port, err = strconv.Atoi(strings.Trim(oldLines[strings.LastIndex(oldLines, " ")+1:], "'\""))
		if err != nil {
			return fmt.Errorf("读取已登记的页面端口：%w", err)
		}
		script = oldLines[:strings.LastIndex(oldLines, "\n")+1] + newLines[strings.LastIndex(newLines, "\n")+1:] + "\n"
	}
	if info, err := readServiceInfo(installedOptions.Port); err == nil && sameExecutable(info.Executable, o.executable()) {
		if err := stopService(installedOptions); err != nil {
			return err
		}
	}
	if err := copyExecutable(source, o.executable()); err != nil {
		return err
	}
	if err := os.WriteFile(hook, []byte(script), 0o755); err != nil {
		return err
	}
	registeredPath, err := startupRegistration(hook)
	if err != nil {
		return err
	}
	*startup = yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: registeredPath}
	panels := yamlField(settings, "web_ui_list")
	if panels.Kind != yaml.SequenceNode {
		*panels = yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		// Keep the built-in dashboard choices from Clash Verge v2.5.10.
		for _, address := range defaultWebUIs {
			panels.Content = append(panels.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: address})
		}
	}
	address := serviceAddress(o.Port) + "/"
	found := false
	for _, panel := range panels.Content {
		found = found || panel.Value == address
	}
	if !found {
		panels.Content = append(panels.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: address})
	}
	var result bytes.Buffer
	encoder := yaml.NewEncoder(&result)
	encoder.SetIndent(2)
	if err := encoder.Encode(&document); err != nil {
		return err
	}
	if err := encoder.Close(); err != nil {
		return err
	}
	if err := os.WriteFile(settingsPath, result.Bytes(), 0o600); err != nil {
		return err
	}
	fmt.Printf("已接入 Clash Verge。\n启动脚本：%s\n下次启动 Clash 时，Route Lens 会自动启动并检查更新。\n查询页面：http://127.0.0.1:%d/\n", hook, o.Port)
	return nil
}
