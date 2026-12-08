# 网页自动更新

## 使用方式

Sub-Store 引用模板或 Mihomo 操作脚本持续输出以下固定配置：

```yaml
external-ui: ui
external-ui-name: route-lens
external-ui-url: "https://github.com/ppanphper/clash-route-lens/releases/latest/download/route-lens.zip"
```

Mihomo 的网页入口固定为 `/ui/route-lens/`。在 Clash Verge 的 Web UI 列表中使用 README 中带控制地址和密钥占位符的入口；直接打开时也可在“本机核心与推演选择”中填写连接信息。

v0.1.0 / v0.2.0 页面先通过已有的“更新工具”完成一次升级并刷新。v0.3.0 及后续版本在打开时执行自动检查。

## 一次打开的流程

1. 页面加载，读取配置来源并连接本机核心。
2. 静态页面与核心同源、路径为 `/ui/route-lens/` 时，读取 GitHub 的 `releases/latest` 接口。
3. 页面版本从 `package.json` 构建生成，按主版本、次版本、修订版本的数字依次比较。
4. 发布版本更高时，调用同源核心的 `POST /upgrade/ui`，控制密钥仅用于核心请求。
5. 核心按照当前 `external-ui-url` 下载 ZIP，并覆盖 `ui/route-lens/` 中的内容。
6. 更新请求成功后，页面重新读取入口 HTML，更新浏览器缓存，再刷新原地址。

版本相同时直接继续使用。每次页面加载自动检查一次；手动“检查更新”可再次执行。检查与安装反馈独立显示在页脚。

## 请求与目录

版本检查请求使用 `cache: 'no-store'`、`credentials: 'omit'`、`referrerPolicy: 'no-referrer'` 和 `priority: 'low'`。GitHub 仅收到公开 Release 查询，域名输入、订阅地址和核心密钥留在既有本机处理流程。旧浏览器沿用默认请求优先级，版本检查流程保持相同。

网页包由 Mihomo 下载。内核下载成功并解压后，清理当前 UI 目录内容，再将新文件移入同一目录。文件夹名称始终是 `route-lens`，历史版本目录的创建步骤由此省去。

本机组件的 `17891` 页面由可执行文件内嵌资源提供；该入口沿用原生 ZIP 升级。网页更新逻辑适用于 Mihomo 托管的静态入口。

## 发布

发布前更新 `package.json` 版本，执行构建和打包，再将匹配版本的 `route-lens.zip` 放入 GitHub Release。Release 使用 `v主版本.次版本.修订版本` 标签。先在草稿 Release 上传产物，上传完成后发布；客户端随后即可发现新版。

## 内核依据

- [Mihomo v1.19.33 UI 更新接口](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/hub/route/upgrade.go)
- [Mihomo v1.19.33 UI 下载与覆盖](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/component/updater/update_ui.go)
