# 随 Clash 启动与更新

v0.4.0 提供首次接入入口。每台电脑完成一次接入后，Clash Verge 启动时会自动运行 Route Lens，并检查 GitHub Release 中适合当前系统与处理器的原生包。

## 首次接入

1. 先运行 Clash Verge 完成初始化，再退出客户端。此前手动运行的旧版 Route Lens 也在首次接入前退出。
2. 下载对应系统的 Route Lens 原生 ZIP 并解压。
3. macOS 双击 `接入 Clash Verge.command`；Windows 双击 `接入 Clash Verge.cmd`；Linux 执行 `./install.sh`。
4. 启动 Clash Verge，从 Web UI 列表打开新增的 `http://127.0.0.1:17891/`。

安装入口会将可执行程序放入当前用户的数据目录，写入 Clash Verge 的 `startup_script`，并加入本机网页入口。已有面板列表保留；默认面板仍可继续使用。已有启动脚本会由新入口先执行。共享订阅保持原样，手机继续使用原订阅。

首次接入时退出 Clash，是为了让客户端下次启动读取刚登记的设置。Clash 运行期间持有自己的设置对象，因此安装步骤安排在客户端退出后完成。

| 系统 | 安装目录 | Clash 启动入口 |
| --- | --- | --- |
| macOS | `~/Library/Application Support/clash-route-lens/` | `clash-startup.sh` |
| Windows | `%APPDATA%\clash-route-lens\` | `clash-startup.bat` |
| Linux | `$XDG_DATA_HOME/clash-route-lens/`，默认 `~/.local/share/clash-route-lens/` | `clash-startup.sh` |

命令行安装入口：

```bash
./route-lens --install
```

自定义 Clash 数据目录、组件目录或页面端口可通过 `--verge-dir`、`--install-dir`、`--port` 指定。`--config` 指定最终配置文件。安装时指定的路径与端口会写入启动脚本。

## 每次启动 Clash 时的流程

1. Clash 执行启动入口，入口拉起短时后台更新程序并返回。
2. 更新程序确认本机读取服务已运行。运行中的同版本服务直接复用。
3. 等待 Clash 核心控制接口就绪，再通过 GitHub Release API 查询版本。下载请求优先经过当前 Clash 的 HTTP / mixed 代理入口。
4. 发现新版时，下载对应原生 ZIP，读取其中的可执行程序，并运行其 `--version` 确认版本。
5. 让当前读取服务退出，替换安装目录中的程序，再启动新版。临时下载目录随后清理。
6. 网页继续使用 17891。已打开的 v0.4.0 及后续页面会在同步时发现组件版本变化并自动刷新。

后台更新程序完成检查后退出，日常保持一个读取服务进程。它负责本机文件读取和网页服务，代理流量继续使用现有 Mihomo 核心。关闭 Clash 后读取服务仍可保留；再次启动 Clash 时复用或更新它。

启动入口使用稳定的 `--managed` 参数。更新程序运行于安装目录中的固定管理副本，便于 Windows 替换读取服务的可执行文件。安装目录保留当前程序与一个管理副本，历史版本目录数量为零。

更新检查访问 GitHub Release 与发布包；域名查询仅访问本机读取接口。核心就绪等待上限为 45 秒，超时会记录到日志。当前 GitHub 版本等于或早于已安装版本时，保持当前程序。版本源连接异常时，已启动的本机服务继续提供页面，具体原因写入日志。

## 日常入口与记录

- 查询页面：`http://127.0.0.1:17891/`，安装后加入 Clash 的 Web UI 列表。
- `startup.log`：本次 Clash 启动触发的版本检查与更新结果。
- `service.log`：当前读取服务的启动信息。
- `GET /api/local/info`：应用标识、组件版本、当前可执行文件路径。
- `POST /api/local/shutdown`：供更新程序退出当前读取服务使用。

两个管理接口与现有 API 共用本机绑定、Host 和 Origin 检查。退出请求仅作用于 Route Lens 服务。

## 与 9097 网页更新的关系

9097 继续属于 Mihomo 控制器，原有静态网页更新功能保留。本方案使用 17891 的本机自动页面；原生组件与内嵌网页作为同一版本升级。Clash Verge 的客户端升级仍走原有渠道，Route Lens 的更新由其启动入口从 Route Lens Release 获取。

## 发布

先构建静态页面包及各平台原生 ZIP，将它们上传到同一个 GitHub Release 草稿，准备齐全后发布。更新程序从 `/releases/latest` 读取稳定发布的版本与资产列表，按 `route-lens-系统-架构.zip` 选择包。

首次安装使用带接入功能的 v0.4.0 原生包。后续版本沿用同一启动入口与安装目录。

## 原生接入依据

Clash Verge Rev v2.5.10 的 `src-tauri/src/utils/init.rs` 中，`startup_script` 根据扩展名选择 bash 或 PowerShell，等待脚本退出。`utils/resolve/mod.rs` 先执行启动脚本，再初始化服务与核心。Route Lens 将更新工作放在后台并重定向日志，让启动脚本及时返回，随后在后台等待核心接口就绪。Windows 入口采用客户端已支持的 `.bat`。含空格路径优先登记系统提供的短路径；若系统未生成可用短路径，安装提示通过 `--install-dir` 指定没有空格的目录。

同版本 `src/components/setting/mods/web-ui-viewer.tsx` 定义了默认 Web UI 列表及 `web_ui_list` 用法，安装程序沿用这些默认入口。
