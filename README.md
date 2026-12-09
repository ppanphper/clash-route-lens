# Route Lens · 选路查询

输入域名，从自动同步的端口下拉框选择入口，查看 Mihomo 的命中规则、子规则、策略组、前置代理和出口节点。

源码：[ppanphper/clash-route-lens](https://github.com/ppanphper/clash-route-lens)。下载：[最新 Release](https://github.com/ppanphper/clash-route-lens/releases/latest)。

## 本机自动模式

v0.4.0 支持由 Clash Verge 自动启动和更新本机读取组件。页面和配置接口放在同一个本机地址，直接读取 Clash Verge 最终生成配置、本机规则缓存和核心当前选择。日常使用直接选端口、填域名，订阅生成与更新继续交给 Sub-Store 和 Clash Verge。

组件是本机文件读取器与页面服务，代理流量仍由现有的单个 Mihomo 核心处理。目标域名只作为匹配字符串。

### 首次使用

1. 先运行 Clash Verge 完成初始化并应用订阅，再退出客户端。
2. 下载与你的系统和处理器对应的原生 ZIP 并解压。
3. 运行包内的接入入口，按提示完成一次安装。
4. 启动 Clash Verge，从 Web UI 列表打开新增的本机页面。

| 系统 | 安装包 | 首次接入 |
| --- | --- | --- |
| macOS Apple Silicon | `route-lens-macos-arm64.zip` | 双击 `接入 Clash Verge.command` |
| macOS Intel | `route-lens-macos-amd64.zip` | 双击 `接入 Clash Verge.command` |
| Windows x64 | `route-lens-windows-amd64.zip` | 双击 `接入 Clash Verge.cmd` |
| Linux x64 | `route-lens-linux-amd64.zip` | 执行 `./install.sh` |

页面地址：

```text
http://127.0.0.1:17891/
```

安装入口会将该地址加入 Clash Verge 的 Web UI 列表，并登记启动脚本。每次启动 Clash，读取服务会在后台运行并检查新版本。更新覆盖原生组件与内嵌网页，版本相同时复用当前服务。各电脑读取各自的配置和选择，共享订阅保持原样。

首次安装完成后，日常只需启动 Clash。启动流程与更新记录见 [随 Clash 启动与更新](docs/managed-startup.md)。原有手动运行方式 `./route-lens` 仍可使用。

macOS 首次打开下载的组件时，按系统提示确认运行。自定义启动参数：

```bash
./route-lens --config /path/to/clash-verge.yaml
./route-lens --port 17892
./route-lens --no-open
```

### 自动同步方式

- 页面打开时读取 Clash Verge 最终配置，包括客户端覆写后的监听入口、主规则、子规则和组定义。
- 页面可见时每 5 秒同步；回到页面和点击“查看路径”时立即同步。
- 端口增加或删除后，下拉框自动重建；原选中端口仍存在时保留选择。
- 核心策略组切换后，已有查询结果自动重算。
- 默认入口端口和策略组选择来自本机核心实时接口。
- GeoSite / GeoIP DAT 与 YAML/text 规则集按查询需要从本机缓存载入。

“配置来源”展开后显示实际读取的文件路径。默认使用 Clash Verge Rev 数据目录中的 `clash-verge.yaml`；服务模式使用用户数据目录中的最终配置与规则缓存。配置写入、核心应用和规则缓存同步由 Clash Verge 完成，面板在下一次同步时读取结果。

macOS 优先连接当前用户的 Clash Verge 服务 socket，再尝试配置中的 socket 或本机 TCP 控制接口。Windows 使用配置中的 named pipe 或本机 TCP 控制接口。控制密钥由组件从本机配置读取，浏览器只接收选路字段与策略选择。

## 日常查询

1. 填写域名，例如 `google.com`。
2. 从下拉框选择入口，例如 `1181`。
3. 点击“查看路径”。

“本机核心与推演选择”显示实时选择，也支持指定本次计算的组成员。推演选择只影响页面内的计算。

出现“需要真实目标 IP”时，在“连接参数”中手动填写。出现本机规则数据读取提示时，先在 Clash Verge 完成规则数据下载，或导入对应文件。

## Sub-Store 与静态 Web UI

本机自动模式直接读取 Clash Verge 生成文件，Sub-Store 保持原有的完整配置生成流程。下列三项配置用于静态 Web UI 的下载分发：

```yaml
external-ui: ui
external-ui-name: route-lens
external-ui-url: "https://github.com/ppanphper/clash-route-lens/releases/latest/download/route-lens.zip"
```

将它们放在引用模板的顶层，与 `dns`、`rules`、`proxy-groups` 同级。也可在已有 Mihomo 脚本最终输出 `$content = ProxyUtils.yaml.dump(yaml)` 之前加入：

```javascript
yaml['external-ui'] = 'ui'
yaml['external-ui-name'] = 'route-lens'
yaml['external-ui-url'] = 'https://github.com/ppanphper/clash-route-lens/releases/latest/download/route-lens.zip'
```

Mihomo 应用配置时会为首次使用的空目录下载静态工具包。首次加入 UI 配置后启用本机外部控制器并重启核心。静态页面入口：

```text
http://%host:%port/ui/route-lens/#host=%host&port=%port&secret=%secret
```

将这个入口加入 Clash Verge 的 Web UI 列表，客户端会带入本机控制地址和密钥。v0.3.0 起，打开或刷新静态面板时自动检查一次 GitHub Release 版本；发现新版后，页面调用本机核心的 `/upgrade/ui`，由核心下载网页包、覆盖 `ui/route-lens/`，完成后自动刷新。版本相同时仅检查版本。页面地址和安装目录始终固定，日常订阅继续使用上面的三项固定配置。

页脚显示版本检查和安装进度。“本机核心与推演选择”中的“检查更新”支持手动再次检查。网络或控制接口返回错误时，页脚显示原因，可在恢复连接后再次检查。

从 v0.1.0 / v0.2.0 首次升级：打开旧静态页面，在“本机核心与推演选择”中连接核心，点击“更新工具”，完成后刷新一次。后续版本由页面自动检查。首次安装的电脑会直接获得带自动检查功能的版本。

静态模式保留手动订阅读取和文件导入。跨域订阅读取要求配置源提供 CORS 许可；本机自动模式使用同源接口。静态页面提供“打开本机自动模式”入口。

`route-lens.zip` 是静态页面包。各系统的原生 ZIP 包含本机组件及内嵌页面，在本机启动组件后即可自动读取配置。Mihomo 的 UI 下载配置只负责静态文件分发。

自动更新覆盖 Mihomo 托管的静态网页。`17891` 上的本机组件与内嵌页面由 v0.4.0 的 Clash 启动入口自动更新。两种方式使用各自的入口，静态页面更新细节见 [网页自动更新](docs/ui-updates.md)。

## 结果依据与适配范围

- 查询默认为 TCP / 443，规则推演面向 `rule` 模式。
- `IN-PORT` 使用入口端口，`DST-PORT` 使用目标端口。
- `SUB-RULE` 按配置顺序进入子规则，并保留匹配路径。
- 多成员组采用核心选择或明确指定的推演选择；唯一成员可以直接展开。
- `dialer-proxy` 先展开前置，再显示落地节点。
- 缺少 IP、规则数据或策略定义时，结果停在对应位置并提示补充。

规则计算采用基于 Mihomo v1.19.33 语义的独立 TypeScript 实现，覆盖常见域名规则、端口规则、IP-CIDR、GEOIP、GEOSITE、IP-ASN、YAML/text 规则集、AND/OR/NOT、SUB-RULE 和常见策略组。ASN 由连接参数提供；负载均衡使用明确指定的本次推演成员。

地理数据读取 DAT。MRS、MMDB、完整 Go 正则、嗅探与 hosts 改写等行为属于后续适配项。实际公网出口、远端 DNS 行为和连通性由网络实测确认。

## 开发与打包

需要 Node.js、pnpm、Go 1.26 和 Python 3。

```bash
pnpm install
python3 scripts/build-native.py --output ./outputs
python3 scripts/package.py --output ./outputs
```

跨平台构建：

```bash
python3 scripts/build-native.py --output ./outputs --target darwin-arm64 --target darwin-amd64 --target windows-amd64 --target linux-amd64
```

`pnpm build` 执行 TypeScript 检查与 Vite 构建。原生打包脚本会构建页面并嵌入 Go 程序。开发页面预览可用 `pnpm dev`；本机读取功能通过原生组件入口验证。所有发布包附带对应源码与许可证。

接口与目录说明见 [本机读取组件](docs/local-reader.md)，已执行的验证见 [验证记录](docs/verification.md)。
