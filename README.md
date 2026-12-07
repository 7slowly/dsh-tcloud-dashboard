# 转发节点监控

一个 DSH 插件。侧栏点开，即可看到服务器转发出去的四条线路是否健康。

面板显示 24 小时线路健康时间线、逐项巡检、连接客户端、线路速率、告警与日志。主机 CPU、内存、磁盘不在范围内。

---

## 概览

| | |
| --- | --- |
| 适用环境 | DSH Desktop（Electron + Cordis 4），Node.js 22 |
| 界面 | React 18（宿主提供）、纯 JavaScript、CSS 自定义属性 |
| 数据来源 | 主机节点面板的 `/api/nodes`；可选腾讯云 CVM / Lighthouse 云监控 |
| 依赖 | 无第三方运行时依赖，无构建步骤 |
| 仓库 | [7slowly/dsh-tcloud-dashboard](https://github.com/7slowly/dsh-tcloud-dashboard) |

插件只做**适配器与视图**。探活、巡检、自愈与采集由主机上的面板和守护脚本完成；插件不重复采集，也不解析巡检报告 Markdown。

没有 `/api/nodes` 的主机自动降级到 `/api/stats` + `/api/alerts`，逐项巡检与时间线不显示，其余功能照常。

## 安装

在 DSH 中安装本地 bundle：

```text
plugin_manager install_bundle <仓库目录>
```

或在插件管理页启用 `tcloud-dashboard` 行。客户端模块由 DSH 的模块加载器注入，无需重启应用。

**首次安装必须配置** `TCLOUD_DASH_URL` 与 `TCLOUD_DASH_PASS`，否则节点数据源显示「未配置」。代码内不含任何机器地址或密码。

## 配置

静态项由 `Config` schema 提供，安装后在插件管理页直接生成表单：

| 配置项 | 打开时的行为 | 默认 |
| --- | --- | --- |
| `skin` | 选择 token 映射策略 | `auto` |
| `refreshSec` | 设定面板轮询间隔（秒） | `15` |
| `region` | 指定云监控查询地域 | `ap-hongkong` |
| `enableNodeDashboard` | 启用节点面板数据源 | `true` |
| `enableCvm` | 启用 CVM 云监控数据源 | `false` |
| `enableLighthouse` | 启用 Lighthouse 云监控数据源 | `false` |

密钥从 DSH 凭据库或同名环境变量读取，面板「设置」可运行时改写，接口不回显：

```text
TCLOUD_DASH_URL      TCLOUD_DASH_USER      TCLOUD_DASH_PASS
TENCENTCLOUD_SECRET_ID                 TENCENTCLOUD_SECRET_KEY
TENCENTCLOUD_REGION                    TENCENTCLOUD_INSTANCE_IDS
```

地域优先级：凭据库／环境变量 → `Config` → 默认值。

## 视图

| 标签 | 内容 |
| --- | --- |
| 节点 | 24 小时线路健康时间线、四条线路、10 项巡检、节点配置、服务状态 |
| 线路 | 速率折线图、连接客户端、流量统计 |
| 告警 | 巡检报告、事件、告警通道明细、口径说明 |
| 日志 | xray / access / hy2，按需代理 |
| 设置 | 凭据、静态配置、数据源状态、健康端点 |

标签栏由视图注册表生成。窄栏下用容器查询改为两列或单列；皮肤只改 `--tc-*` token 映射，组件不引用宿主色值。

## 扩展

三个 Cordis 服务提供零侵入扩展点。声明 `inject` 后注册即可，无需改动本仓库：

```js
// 新增视图
export const inject = ['tcloudViews'];
export function apply(ctx) {
  ctx.effect(() => ctx.tcloudViews.register({
    id: 'custom', order: 50, label: 'view.custom',
    component: ({ model, t }) => /* React 元素 */,
  }), 'custom view');
}
```

```js
// 新增数据源（Host 半）
export const inject = ['tcloudSources'];
export function apply(ctx) {
  ctx.effect(() => ctx.tcloudSources.register({
    id: 'custom', label: 'Custom', kind: 'cloud',
    collect: async ({ settings, config }) => ({ instances: [], metrics: {} }),
  }), 'custom source');
}
```

`tcloudSkins` 接受 `{ id, label, radius, gap, shadow, tokens(dark) }`。视图收到 `model`：`sources`、`config`、`settings`、`availability`、`lines`、`clients`、`history`、`traffic`、`metric(id, name)`、`rate(id, out)`。

## 工作方式

```text
接口层    index.js       /state、/logs、/settings（解析、鉴权、序列化）
应用层    sources.js     collectSources() 统一失败契约
领域层    Source 端口     { id, label, kind, collect(context) }
基础设施  sources.js      /api/nodes 适配器、/api/logs 代理、TC3 签名
组合根    apply(ctx, cfg) 选择适配器、注入服务、绑定路由
Client    client.js      --tc-* token 契约 → 皮肤策略 → 视图注册表 → 组件
```

云服务器上的 `GET /api/nodes` 聚合巡检结果、实时状态与告警：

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

`availability` 由主机从 `alerts.jsonl` 聚合：每条线路给出 24 小时逐格状态、`stable_id`、可用率、异常／恢复／自愈次数、MTTR 与最近故障；`summary` 含告警通道成功／失败与失败原因；`definitions` 说明「在线」口径。

主机另有 `GET /api/nodes/health`，全绿返回 200、有故障返回 503（Basic Auth）。接入 Uptime Kuma 即可复用现成状态页与告警通道。

插件侧的精确路由：

```text
GET  /dsh-tcloud/api/state     → { ok, ts, config, settings, sources: [...] }
GET  /dsh-tcloud/api/logs      → { ok, svc, text }
POST /dsh-tcloud/api/settings  → 写入凭据
```

三条路由都经过 `connection.admit`；Host 半用 5 秒缓存合并请求。新旧两组前缀同时注册，避免模块热更新期间路径错配。

## 设计取舍

借鉴的开源方案与逐条来源见 [RESEARCH.md](<RESEARCH.md>)：

| 借鉴点 | 来源 | 落地 |
| --- | --- | --- |
| `stable_id` | xray-checker | 线路改名或重排不打断时间线 |
| `last_success`、`error_total{reason}` | batonogov/xray-health-exporter | 失败原因分类与通道明细 |
| 「在线」口径写进文档 | marzban-exporter / Hysteria2 `/online` | `definitions` 与「瞬时连接数」标注 |
| Uptime Kuma 端点 | xray-checker | `/api/nodes/health` 200/503 |
| `scrape_success{source}` | 3x-ui-exporter | 数据源状态与陈旧提示 |

刻意不做：不引入 Prometheus／Grafana 栈，不重写隧道探测内核，不引入面板／用户体系，不把不同口径的「在线数」混成一个数字。

## 验收

- 24 小时无故障时，四条线路显示 100% / 0 次异常
- 出现 down/up 事件时，可用率与 MTTR 计算正确
- 竖屏下时间线不溢出；明暗主题都可读
- 未配置凭据时显示明确提示，不显示空数据冒充正常

## 文件

[index.js](<index.js>) · [sources.js](<sources.js>) · [client.js](<client.js>) · [package.json](<package.json>) · [cordis.patch.yml](<cordis.patch.yml>) · [icon.svg](<icon.svg>) · [locale/](<locale>)
