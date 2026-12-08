# 实现说明

## 组成

- `src/config.ts`：解析完整 YAML，提取选路字段和入口。
- `src/engine.ts`：纯计算的 TypeScript 匹配器，按 Mihomo v1.19.33 规则语义实现。
- `src/data.ts`：读取配置地址、YAML/text provider 和 GeoSite/GeoIP protobuf 数据。
- `src/controller.ts`：读取本机 `/proxies`，并提供网页更新使用的 `/upgrade/ui`。
- `src/updater.ts`：读取 GitHub 发布版本，并按数字比较版本号。
- `src/main.ts`：表单、原生端口下拉框、匹配过程与组选择。
- `cmd/route-lens/`：本机配置读取、核心 IPC 读取、规则缓存读取和内嵌页面服务。
- `scripts/build-native.py`：构建各平台的本机组件。

## 推演与网络

匹配器使用输入的域名、端口、连接属性和已经载入的数据。需要解析域名才能判断 IP 规则时，返回待补充状态。独立匹配器没有网络调用。

页面的配置读取请求发给用户填写的订阅源。规则库读取请求发给配置指定的数据源。组选择读取发给本机控制接口。页面查询操作只更新计算结果和读取本机组选择。

v0.2.0 的本机自动模式将上述读取统一到同源 `/api/local/` 接口：由本机组件读取最终配置文件与规则缓存，并转读核心当前组选择。静态模式沿用手动配置来源。具体流程见 [本机读取组件](local-reader.md)。

## 与内核行为的对应

参考文件来自 `MetaCubeX/mihomo` 的 `v1.19.33`：

- `rules/parser.go`
- `rules/logic/logic.go`
- `rules/common/domain.go`
- `rules/common/domain_suffix.go`
- `rules/common/port.go`
- `rules/common/ipcidr.go`
- `rules/common/geoip.go`
- `tunnel/tunnel.go`

本工程采用浏览器内的独立实现。测试范围内的匹配行为已核对，版本差异和额外规则以对应提示呈现。实际连接中的嗅探、hosts 改写、UDP 出站能力和远端 DNS 查询另行核对。

## 分发

`external-ui-url` 负责工具 ZIP。`external-ui-name` 将工具放入专用 UI 子目录。Mihomo 首次检查空目录时下载；v0.3.0 起，静态页面打开并连接本机核心后检查发布版本，发现新版时调用 `/upgrade/ui` 覆盖同一目录并刷新。具体流程见 [网页自动更新](ui-updates.md)。

发布仓库为 `ppanphper/clash-route-lens`，Release 的稳定资源名为 `route-lens.zip`。配置组合 `external-ui: ui` 与 `external-ui-name: route-lens` 对应磁盘目录 `ui/route-lens/` 和浏览器路径 `/ui/route-lens/`。首次加入 UI 配置后重启核心，使 HTTP 路由完成初始化。Clash Verge 的外部控制器须在本机启用。

配置订阅单独由页面读取。这使各台电脑能够共享工具版本和订阅来源，同时读取各自本机的策略选择。配置源需要具备浏览器可读的响应与 CORS。

页面打开或点击“读取订阅”时刷新配置并重建端口下拉框。活动订阅切换由使用者在页面中选取对应来源；本机覆写内容可通过导入最终生成配置纳入推演。
