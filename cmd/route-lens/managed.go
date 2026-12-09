package main

import (
	"archive/zip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

var releaseAPI = "https://api.github.com/repos/ppanphper/clash-route-lens/releases/latest"

type serviceInfo struct {
	Application string `json:"application"`
	Version     string `json:"version"`
	Executable  string `json:"executable"`
}

type nativeRelease struct {
	Tag    string `json:"tag_name"`
	Assets []struct {
		Name string `json:"name"`
		URL  string `json:"browser_download_url"`
	} `json:"assets"`
}

func startBackground(executable string, args []string, logPath string) error {
	output, err := os.OpenFile(logPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer output.Close()
	command := exec.Command(executable, args...)
	command.Stdout, command.Stderr = output, output
	detachProcess(command)
	if err := command.Start(); err != nil {
		return err
	}
	return command.Process.Release()
}

func launchManager(o managedOptions) error {
	managerName := "route-lens-manager"
	if runtime.GOOS == "windows" {
		managerName += ".exe"
	}
	manager := filepath.Join(o.InstallDir, managerName)
	// The worker runs from a separate file so Windows can replace the service executable.
	if err := copyExecutable(o.executable(), manager); err != nil {
		return err
	}
	return startBackground(manager, o.arguments("--manage-worker"), filepath.Join(o.InstallDir, "startup.log"))
}

func serviceAddress(port int) string {
	return fmt.Sprintf("http://127.0.0.1:%d", port)
}

func readServiceInfo(port int) (serviceInfo, error) {
	client := &http.Client{Timeout: time.Second, Transport: &http.Transport{Proxy: nil}}
	defer client.CloseIdleConnections()
	response, err := client.Get(serviceAddress(port) + "/api/local/info")
	if err != nil {
		return serviceInfo{}, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return serviceInfo{}, fmt.Errorf("本机读取服务返回 HTTP %d", response.StatusCode)
	}
	var info serviceInfo
	err = json.NewDecoder(response.Body).Decode(&info)
	if err == nil && info.Application != "route-lens" {
		err = fmt.Errorf("端口 %d 正由其他应用使用", port)
	}
	return info, err
}

func sameExecutable(first, second string) bool {
	first, second = filepath.Clean(first), filepath.Clean(second)
	if runtime.GOOS == "windows" {
		return strings.EqualFold(first, second)
	}
	return first == second
}

func stopService(o managedOptions) error {
	info, err := readServiceInfo(o.Port)
	if err != nil {
		return err
	}
	if !sameExecutable(info.Executable, o.executable()) {
		return fmt.Errorf("请先退出端口 %d 上的旧 Route Lens，再启动 Clash", o.Port)
	}
	client := &http.Client{Timeout: 4 * time.Second, Transport: &http.Transport{Proxy: nil}}
	defer client.CloseIdleConnections()
	response, err := client.Post(serviceAddress(o.Port)+"/api/local/shutdown", "application/json", strings.NewReader("{}"))
	if err != nil {
		return err
	}
	response.Body.Close()
	if response.StatusCode != http.StatusNoContent {
		return fmt.Errorf("读取组件退出时返回 HTTP %d", response.StatusCode)
	}
	for range 50 {
		if _, err := readServiceInfo(o.Port); err != nil {
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}
	return fmt.Errorf("读取组件仍在退出中，请稍后启动 Clash")
}

func ensureService(o managedOptions, wantedVersion string) error {
	if info, err := readServiceInfo(o.Port); err == nil {
		if !sameExecutable(info.Executable, o.executable()) {
			return fmt.Errorf("请先退出端口 %d 上的旧 Route Lens，再启动 Clash", o.Port)
		}
		if info.Version == wantedVersion {
			return nil
		}
		if err := stopService(o); err != nil {
			return err
		}
	}
	connection, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", o.Port), time.Second)
	if err == nil {
		connection.Close()
		return fmt.Errorf("请先退出端口 %d 上的旧读取组件，再启动 Clash", o.Port)
	}
	args := []string{"--no-open", "--config", o.ConfigPath, "--port", strconv.Itoa(o.Port)}
	if err := startBackground(o.executable(), args, filepath.Join(o.InstallDir, "service.log")); err != nil {
		return err
	}
	for range 50 {
		info, err := readServiceInfo(o.Port)
		if err == nil && sameExecutable(info.Executable, o.executable()) && info.Version == wantedVersion {
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}
	return fmt.Errorf("请查看 %s 中的启动信息", filepath.Join(o.InstallDir, "service.log"))
}

func newerVersion(next, current string) (bool, error) {
	parse := func(value string) ([3]int, error) {
		var result [3]int
		parts := strings.Split(strings.TrimPrefix(value, "v"), ".")
		if len(parts) != len(result) {
			return result, fmt.Errorf("版本格式应为 major.minor.patch：%s", value)
		}
		for i, part := range parts {
			number, err := strconv.Atoi(part)
			if err != nil || number < 0 {
				return result, fmt.Errorf("版本格式应为 major.minor.patch：%s", value)
			}
			result[i] = number
		}
		return result, nil
	}
	a, err := parse(next)
	if err != nil {
		return false, err
	}
	b, err := parse(current)
	if err != nil {
		return false, err
	}
	for i := range a {
		if a[i] != b[i] {
			return a[i] > b[i], nil
		}
	}
	return false, nil
}

func nativeAssetName() string {
	osName := runtime.GOOS
	if osName == "darwin" {
		osName = "macos"
	}
	return fmt.Sprintf("route-lens-%s-%s.zip", osName, runtime.GOARCH)
}

func updateClient(o managedOptions) (*http.Client, error) {
	deadline := time.Now().Add(45 * time.Second)
	for time.Now().Before(deadline) {
		raw, _, err := (&app{configPath: o.ConfigPath}).readConfig()
		if err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			_, general, coreErr := coreState(ctx, raw, runtime.GOOS == "darwin" && filepath.Base(o.VergeDir) == "io.github.clash-verge-rev.clash-verge-rev")
			cancel()
			if coreErr == nil {
				transport := http.DefaultTransport.(*http.Transport).Clone()
				for _, key := range []string{"mixed-port", "port"} {
					port, err := strconv.Atoi(fmt.Sprint(general[key]))
					if err == nil && port > 0 {
						transport.Proxy = http.ProxyURL(&url.URL{Scheme: "http", Host: fmt.Sprintf("127.0.0.1:%d", port)})
						break
					}
				}
				return &http.Client{Transport: transport, Timeout: 90 * time.Second}, nil
			}
		}
		time.Sleep(time.Second)
	}
	return nil, fmt.Errorf("版本检查等待 Clash 核心就绪超时；读取服务已运行，下次启动 Clash 时继续检查更新")
}

func downloadRequest(ctx context.Context, client *http.Client, address string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", "clash-route-lens/"+version)
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	if response.StatusCode != http.StatusOK {
		response.Body.Close()
		return nil, fmt.Errorf("版本源返回 HTTP %d", response.StatusCode)
	}
	return response, nil
}

func downloadExecutable(client *http.Client, address, directory string) (string, error) {
	response, err := downloadRequest(context.Background(), client, address)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	archivePath := filepath.Join(directory, "release.zip")
	archive, err := os.Create(archivePath)
	if err != nil {
		return "", err
	}
	_, copyErr := io.Copy(archive, response.Body)
	closeErr := archive.Close()
	if copyErr != nil {
		return "", copyErr
	}
	if closeErr != nil {
		return "", closeErr
	}
	reader, err := zip.OpenReader(archivePath)
	if err != nil {
		return "", err
	}
	defer reader.Close()
	for _, file := range reader.File {
		if file.Name != executableName() {
			continue
		}
		input, err := file.Open()
		if err != nil {
			return "", err
		}
		defer input.Close()
		target := filepath.Join(directory, executableName())
		output, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			return "", err
		}
		_, copyErr := io.Copy(output, input)
		closeErr := output.Close()
		if copyErr != nil {
			return "", copyErr
		}
		return target, closeErr
	}
	return "", fmt.Errorf("发布包中缺少 %s", executableName())
}

func replaceExecutable(source, target string) error {
	var err error
	for range 30 {
		err = os.Rename(source, target)
		if err == nil || runtime.GOOS != "windows" {
			return err
		}
		// Windows releases the executable handle just after the HTTP listener closes.
		time.Sleep(100 * time.Millisecond)
	}
	return err
}

func manageStartup(o managedOptions) error {
	if err := ensureService(o, version); err != nil {
		return err
	}
	log.Printf("Route Lens %s 已就绪：%s/", version, serviceAddress(o.Port))
	log.Print("等待 Clash 核心就绪后检查更新")
	client, err := updateClient(o)
	if err != nil {
		return err
	}
	defer client.CloseIdleConnections()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	response, err := downloadRequest(ctx, client, releaseAPI)
	if err != nil {
		log.Printf("版本检查：%v", err)
		return nil
	}
	var release nativeRelease
	err = json.NewDecoder(response.Body).Decode(&release)
	response.Body.Close()
	if err != nil {
		return err
	}
	newer, err := newerVersion(release.Tag, version)
	if err != nil {
		return err
	}
	if !newer {
		log.Printf("已安装版本 %s，发布版本 %s", version, release.Tag)
		return nil
	}
	assetURL := ""
	for _, asset := range release.Assets {
		if asset.Name == nativeAssetName() {
			assetURL = asset.URL
			break
		}
	}
	if assetURL == "" {
		return fmt.Errorf("发布版本 %s 中缺少 %s", release.Tag, nativeAssetName())
	}
	directory, err := os.MkdirTemp(o.InstallDir, ".update-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(directory)
	executable, err := downloadExecutable(client, assetURL, directory)
	if err != nil {
		return err
	}
	command := exec.Command(executable, "--version")
	prepareCommand(command)
	output, err := command.Output()
	if err != nil {
		return err
	}
	nextVersion := strings.TrimPrefix(release.Tag, "v")
	if strings.TrimSpace(string(output)) != "Route Lens "+nextVersion {
		return fmt.Errorf("发布包版本需与 %s 对应", release.Tag)
	}
	if err := stopService(o); err != nil {
		return err
	}
	if err := replaceExecutable(executable, o.executable()); err != nil {
		return err
	}
	if err := ensureService(o, nextVersion); err != nil {
		return err
	}
	log.Printf("已更新至 Route Lens %s", nextVersion)
	return nil
}
