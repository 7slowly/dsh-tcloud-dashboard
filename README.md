# 转发节点监控（DSH 插件）

侧栏点开即看这台主机**转发出去的节点/线路**：Reality、Hysteria2 四条线路的探活、10 项巡检、连接客户端、线路速率、告警与日志。主机 CPU/内存/磁盘不在范围内。

设计遵循伟伦准则：先确认变化点，再用最小契约与组合根落地。

## 调研结论

「节点监控」不需要重新做：`/Users/lukachihanbao/Study/lighthouse-dashboard/` 里已有一整套
`node_guard.py`（5 秒探活自愈）、`watchdog.py`（10 项巡检：服务/端口/Reality 握手/Hy2 真实隧道）、
`dash.py`（节点面板）、`email_alert.py`（邮件通道）。本插件只是**适配器 + 视图**，不重复采集。

DSH 插件市场缓存的 544 个插件里没有专门的转发节点监控插件。公网搜索这次未跑成（搜索接口 402）。

## 主机聚合端点

`dash.py` 新增 `GET /api/nodes`，聚合 watchdog 持久化的 10 项巡检结果 + `stats()` 的实时部分 +
`alerts_data()`，避免面板进程跑耗时的隧道测试：

```json
{
  "ts": 1730000000, "checked_at": 1730000000,
  "checks": [{ "name": "Reality-v4握手", "ok": true, "detail": "..." }],
  "healthy": 10, "total": 10,
  "nodes": { "reality": {}, "hy2": {} },
  "services": {}, "tcp_clients": [], "hy2_recent": 0,
  "rx_bps": 0, "tx_bps": 0, "history": [], "traffic": {},
  "alerts": { "recent": [], "report": "" },
  "availability": { "window_hours": 24, "lines": [], "summary": {} }
}
```

主机侧需自行部署该端点并重启面板服务；`TCLOUD_DASH_URL` / `TCLOUD_DASH_USER` / `TCLOUD_DASH_PASS` 由凭据库或环境变量提供，代码内不含任何机器地址或密码。
**该端点可选**：没有它的主机，插件自动降级到 `/api/stats` + `/api/alerts`，只是没有逐项巡检结果。

## 架构

```text
接口层    index.js       /state、/logs、/settings（解析、鉴权、序列化、Basic auth 代理）
应用层    sources.js     collectSources() 统一失败契约
领域层    Source 端口     { id, label, kind, collect(context) }
基础设施  sources.js      /api/nodes 适配器（含旧端点降级）、/api/logs、TC3 签名
组合根    apply(ctx, cfg) 选择适配器、注入服务、绑定路由
Client    client.js      --tc-* token 契约 → 皮肤策略 → 视图注册表 → 组件
```

扩展点（Cordis 服务，别人零侵入注册）：`tcloudSources`（Host 数据源）、`tcloudViews`（Client 视图）、`tcloudSkins`（Client 皮肤）。组件只依赖 `--tc-*`，皮肤负责映射到 `--dsw-alias-*`。

## 视图

节点（默认，**24 小时线路健康时间线** + 四条线路 + 10 项巡检 + 节点配置 + 服务）／线路（速率大图、客户端、流量）／告警（巡检报告 + 事件）／日志（xray / access / hy2，按需代理）／设置（凭据、Config、数据源状态）。

## 零侵入配置

1. **静态项**：`Config` schema → 插件管理页表单：`skin`、`refreshSec`、`region`、`enableNodeDashboard`（默认 true）、`enableCvm` / `enableLighthouse`（默认 false）。
2. **密钥**：环境变量或 DSH 凭据库，面板「设置」可运行时改写，接口不回显。
   `TCLOUD_DASH_URL`、`TCLOUD_DASH_USER`、`TCLOUD_DASH_PASS`、`TENCENTCLOUD_*`。**首次安装必须配置 `TCLOUD_DASH_URL` 与 `TCLOUD_DASH_PASS`**，否则节点数据源会显示未配置。
3. **扩展视图／皮肤／数据源**：`inject: ['tcloudViews']` / `['tcloudSkins']` / `['tcloudSources']` 后 `register(...)`，契约见 `client.js` / `sources.js`。

## 状态契约

主机另有 `GET /api/nodes/health`（200/503，可接 Uptime Kuma 复用状态页与告警通道）。

`GET /dsh-tcloud/api/state` → `{ ok, ts, config, settings, sources: [{ id, label, kind, ok, error, data }] }`；
`GET /dsh-tcloud/api/logs?svc=xray|access|hy2` → `{ ok, svc, text }`；
`POST /dsh-tcloud/api/settings` 写凭据。三条精确路由都经过 `connection.admit`，Host 半 5 秒缓存；
路径刻意放在独立的 `/dsh-tcloud/api` 前缀下，避免落到 `/api` 共享 RPC 通道返回纯文本 404。

`availability` 由主机从 `alerts.jsonl` 聚合：每条线路给出 24 小时逐格状态、可用率、异常/恢复/自愈次数、MTTR、最近故障；`summary` 含告警通道推送成功/失败。插件只呈现，不解析巡检报告 Markdown。没有 `/api/nodes` 的主机降级到 `/api/stats`，此时不显示时间线。

验收：24h 无故障时四条线路 100% / 0 次异常；出现 down/up 事件时能算出可用率与 MTTR；竖屏下时间线不溢出、明暗主题可读。

## 从开源方案借鉴了什么（见 [RESEARCH.md](<RESEARCH.md>)）

| 借鉴点 | 来源 | 落地 |
| --- | --- | --- |
| `stable_id`（线路改名/重排不打断时间线） | xray-checker | `/api/nodes` 的 `availability.lines[].stable_id`；时间线按 stable_id 索引 |
| 指标形状：`last_success` / `error_total{reason}` | batonogov/xray-health-exporter | `summary.last_success`、`error_reasons`、`channels` 明细 |
| 「在线」口径写进文档 | marzban-exporter / Hysteria2 `/online` | `availability.definitions` + UI「瞬时连接数（非活跃用户数）」 |
| 现成集成面，不重写告警通道/状态页 | xray-checker 的 Uptime Kuma 端点 | 主机 `GET /api/nodes/health`，全绿 200、有故障 503（Basic Auth） |
| 采集器自监控 | 3x-ui-exporter `scrape_success{source}` | 设置视图数据源状态 + 数据陈旧提示 |

**刻意不做**：不引入 Prometheus/Grafana 全家桶、不重写隧道探测内核（watchdog 已稳定）、不引入面板/用户体系、不把不同口径的「在线数」混成一个数字。

## 文件

[index.js](<index.js>) · [sources.js](<sources.js>) · [client.js](<client.js>) · [package.json](<package.json>) · [cordis.patch.yml](<cordis.patch.yml>)
