# 本机读取组件

## 目的

将面板与选路数据放在同一个本机 HTTP 地址，自动读取 Clash Verge 最终生成配置。浏览器访问本机接口，Sub-Store 的 HTTPS 地址继续由客户端订阅流程使用。

## 数据流程

1. Sub-Store 生成完整 Mihomo 配置。
2. Clash Verge 应用订阅和本机覆写，写出 `clash-verge.yaml`。
3. Route Lens 每次同步读取该文件，提取规则、监听端口、组定义与节点引用。
4. 组件通过本机 IPC 或本机 TCP 获取 `/configs` 和 `/proxies`，采用核心当前默认端口与组选择。
5. 浏览器从同源接口获取数据，重建端口列表并更新已有查询。

服务模式中的核心私有运行目录由 Clash Verge 管理。组件使用用户数据目录里的最终生成配置和规则缓存；面板展示实际来源路径。当前文件代表客户端输出，核心接口负责提供实时端口和策略选择。

## HTTP 接口

服务绑定 `127.0.0.1`，默认端口 `17891`。页面与 API 共享协议、主机、端口。

| 方法与路径 | 内容 |
| --- | --- |
| `GET /` | 内嵌页面 |
| `GET /ui/route-lens/` | 同一页面的兼容路径 |
| `GET /api/local/state` | 选路配置、组选择、配置来源与核心连接状态 |
| `GET /api/local/data?key=geosite` | 本机 `geosite.dat` |
| `GET /api/local/data?key=geoip` | 本机 `geoip.dat` |
| `GET /api/local/data?key=provider:名称` | 配置指定 `path` 的规则文件 |
| `GET /api/local/info` | 应用标识、版本与当前可执行文件路径 |
| `POST /api/local/shutdown` | 退出读取服务，供原生更新流程使用 |

状态响应结构：

```typescript
interface LocalState {
  config: RoutingConfig;
  proxies: Record<string, RuntimeProxy>;
  source: { path: string; label: string };
  core: { connected: boolean; mode?: string; message?: string };
  version: string;
}
```

配置在 Go 组件中按选路字段提取。节点密码、UUID、服务器连接凭据、控制密钥、订阅 URL 留在本机文件读取流程中。规则库地址在响应中映射到相对的本机 API 路径。API 返回 `Cache-Control: no-store`。

## 页面同步

页面打开、恢复可见、手动刷新与查询前读取本机状态。可见页面每 5 秒同步一次，后台页面恢复可见后即时读取。

配置发生变化时重建端口下拉框、规则数据容器和组定义。旧端口仍存在时保留选择。组选择发生变化时更新已有结果。查询所需 DAT 或规则文件通过本机接口读取，目标域名保持为计算输入。

## 安装与版本分发

本机组件与页面一起打包成各平台的原生 ZIP。每台电脑首次运行包内的接入入口后，Clash 启动脚本会自动管理组件。它使用现有 Mihomo 核心的读取接口，组件本身负责静态页面和本机文件读取。

Mihomo 的 `external-ui-url` 继续分发静态 `route-lens.zip`。本机组件由 Clash 启动入口检查 Release 并自动安装适配系统的原生包。两个包使用同一套前端源码。详见 [随 Clash 启动与更新](managed-startup.md)。

## 源码依据

- [Clash Verge 配置生成与应用](https://github.com/clash-verge-rev/clash-verge-rev/blob/v2.5.10/src-tauri/src/core/manager/config.rs)
- [Clash Verge 数据目录与 IPC 路径](https://github.com/clash-verge-rev/clash-verge-rev/blob/v2.5.10/src-tauri/src/utils/dirs.rs)
- [Mihomo 基础配置接口](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/hub/route/configs.go)
- [Mihomo UI 分发](https://github.com/MetaCubeX/mihomo/blob/v1.19.33/component/updater/update_ui.go)
