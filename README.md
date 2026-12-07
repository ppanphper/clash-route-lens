# Route Lens · 选路查询

通过域名和入口端口，在浏览器中推演 Mihomo 的规则与代理链路。端口下拉框来自完整配置的默认入口与 listeners。查询结果展示主规则、子规则、策略选择、前置代理和出口节点。

## 在 Clash Verge 中使用

源码：[ppanphper/clash-route-lens](https://github.com/ppanphper/clash-route-lens)。安装包：[最新 Release](https://github.com/ppanphper/clash-route-lens/releases/latest)。

准备两个地址：

- 工具包地址：本仓库 Releases 提供的 ZIP，供各台 Mihomo 下载页面。
- 配置订阅地址：Sub-Store 生成的完整 Mihomo YAML，供页面读取规则、入口和策略组。

### 1. 加入 Sub-Store 引用模板

将下面三项加入现有 Sub-Store 引用模板的顶层，与 `dns`、`rules`、`proxy-groups` 同级：

```yaml
external-ui: ui
external-ui-name: route-lens
external-ui-url: "https://github.com/ppanphper/clash-route-lens/releases/latest/download/route-lens.zip"
```

配置片段也可直接读取仓库的 [integration.yaml](integration.yaml)。ZIP 根目录包含 `index.html`、`assets/`；Mihomo 将它解压到 `ui/route-lens/`。

现有流水线使用“引用代理模板 → Mihomo 脚本”时，保留原顺序。脚本从 `$content` 读取完整 YAML，修改后再输出，即可保留上述三个字段。

如果更方便通过已有 Mihomo 脚本配置，可在最终的 `$content = ProxyUtils.yaml.dump(yaml)` **之前**加入下列三行；这里的 `yaml` 是现有脚本已解析的配置对象。两种方式任选一种：

```javascript
yaml['external-ui'] = 'ui'
yaml['external-ui-name'] = 'route-lens'
yaml['external-ui-url'] = 'https://github.com/ppanphper/clash-route-lens/releases/latest/download/route-lens.zip'
```

### 2. 更新订阅并启用本机入口

1. 在 Sub-Store 保存模板或脚本，刷新生成的完整配置。
2. 在 Clash Verge Rev 更新并应用该订阅，查看最终生成配置，确认三个 `external-ui` 字段存在。
3. 在 Clash Verge Rev 设置中启用外部控制器，地址绑定本机，例如 `127.0.0.1:9097`，沿用客户端控制密钥。此项在每台电脑设置一次。
4. 首次加入 UI 配置后重启一次 Mihomo 核心，让 `/ui/` 路径随控制接口初始化。

Mihomo 在应用配置时检查 `ui/route-lens/`：空目录触发下载，已有页面则继续使用。新版工具通过页面内的“更新工具”按钮下载，随后刷新页面。订阅刷新负责应用配置，工具升级由此按钮触发。

同一地址可供其他电脑使用；各台电脑仍使用自己的单个 Mihomo 核心和本机策略选择。

### 3. 添加客户端入口

在 Clash Verge Rev 的设置中打开 Web UI 列表，添加：

```text
http://%host:%port/ui/route-lens/#host=%host&port=%port&secret=%secret
```

Clash Verge Rev 2.5.10 会替换上述占位符。工具读取本机核心的策略组选择；现有核心继续承担代理流量。

首次打开页面，填写完整配置订阅地址并点击“读取订阅”。地址保存在当前浏览器，后续打开页面时重新读取配置。也可以通过“选择本机配置文件”载入当前生成配置。

端口下拉框随每次成功载入配置重新生成，来源是该配置的 `listeners` 和默认入口。页面保持打开期间，点击“读取订阅”即可同步新版端口。Clash 切换活动订阅后，请在工具中选择对应配置来源；客户端本机覆写后的实际入口以导入的 `clash-verge.yaml` 为准。

工具 ZIP 下载与页面读取配置是两次独立操作。浏览器读取跨域订阅要求配置服务返回适当的 CORS 响应；HTTP 403 表示配置源拒绝了本次读取。此时可使用本机配置文件，或由配置服务开放对应的读取方式。工具通过原始来源直接获取配置。

## 日常查询

1. 填写域名，例如 `google.com`。
2. 从下拉框选择入口，例如 `1181`。
3. 点击“查看路径”。

“本机核心与推演选择”中可以读取实际组选择，也可以指定本次计算的组成员。推演选择只影响页面内的计算。

出现“需要真实目标 IP”时，在“连接参数”中手动填写。出现“载入所需规则数据”时，点击按钮读取配置指定的规则库，或导入对应文件。域名查询阶段只计算规则；数据下载发生在明确的载入操作中。

## 结果依据

- 入口来自已载入配置，默认请求为 TCP / 443。
- `IN-PORT` 使用入口端口，`DST-PORT` 使用网站端口。
- `SUB-RULE` 按配置顺序进入子规则，并保留匹配路径。
- 多成员选择组使用本机核心的当前选择或明确指定的推演选择；唯一成员可以直接展开。
- `dialer-proxy` 会先展开前置，再显示落地节点。
- 缺少 IP、规则数据、策略定义时，结果停在对应位置并提示补充信息。
- 本机核心接口仅用于读取组选择；查询依据仍是页面载入的配置。要核对客户端覆写后的规则，请载入 `clash-verge.yaml`。

本版本覆盖当前配置所需的常见域名规则、端口规则、IP-CIDR、GEOIP、GEOSITE、IP-ASN、YAML/text 规则集、AND/OR/NOT、SUB-RULE，以及 select/url-test/fallback/load-balance 策略选择。ASN 由连接参数提供。负载均衡使用明确指定的本次推演成员。

GeoIP / GeoSite 读取 DAT 数据；地理数据库应与核心采用的数据一致。MRS、MMDB、完整 Go 正则及其他规则类型属于后续适配项，命中这些需要补齐的能力时会显示具体提示。实际 DNS 递归服务器、远端公网出口和连通性由网络实测确认。

## 本机数据

配置在浏览器内解析。推演模型保留规则、组名称、节点类型与前置引用。节点密码、UUID 和服务器凭据只存在于配置读取过程中的临时数据，查询模型仅采用选路字段。

订阅地址保存在 localStorage；控制接口与密钥保存在当前标签页的 sessionStorage，供页面刷新使用。页面资源随工具包一起提供。查询目标只作为匹配字符串。

## 开发与打包

```bash
pnpm install
pnpm dev
pnpm build
python3 scripts/package.py --output ./outputs
```

发布包包含静态页面、说明、接入配置以及 `source/` 下的对应源码。项目采用 GPL-3.0，规则行为参考 Mihomo v1.19.33 的实现。

## 安装机制依据

- [Mihomo UI 下载器](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/component/updater/update_ui.go)：安装目录拼接、空目录自动下载、ZIP 解压。
- [Mihomo HTTP 路由](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/hub/route/server.go)：`/ui/` 映射到 `external-ui` 目录。
- [Mihomo UI 更新接口](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/hub/route/upgrade.go)：`POST /upgrade/ui`。
- [Mihomo 配置加载](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/hub/hub.go)：启动时初始化控制接口与 UI 路径。
- [Clash Verge Rev Web UI 入口](https://github.com/clash-verge-rev/clash-verge-rev/blob/v2.5.10/src/components/setting/mods/web-ui-viewer.tsx)：替换 `%host`、`%port`、`%secret`。
