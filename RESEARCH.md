# 服务器 VPN/代理节点「观测数据采集」开源方案调研

> 调研日期：2026-12-07。目标：为「单台云服务器上的双协议转发节点（Xray Reality + Hysteria2），已有自写巡检、秒级自愈与轻量 Python 面板」找同类/更成熟的社区方案，重点看**观测数据层面**。
>
> **方法**：只使用项目官方 GitHub 仓库（README / docs / 源码）、GitHub 官方 REST API、官方文档站。`web_search` 在本环境不可用（DeepSeek 402），因此全部结论均直接由 `web_fetch` 抓取一手源得到；star 数取自 GitHub `search/repositories` API 的 `stargazers_count` 字段，为抓取时点快照，会随时间变化。GitHub `core` API（`/repos/<owner>/<repo>`）在调研中触发未认证限流（403），故 star 数均来自 `search/repositories` 结果，仓库存在性同时由官方 README/文档站交叉验证。
>
> **Star 与仓库核验所用 API 查询（一手源）**：
> [面板/后端](https://api.github.com/search/repositories?q=3x-ui+OR+marzban+OR+remnawave+in:name&sort=stars&per_page=20) ·
> [XrayR/V2bX/Hiddify](https://api.github.com/search/repositories?q=XrayR+OR+V2bX+OR+Hiddify-Manager+in:name&sort=stars&per_page=10) ·
> [Xray exporter](https://api.github.com/search/repositories?q=xray+exporter&sort=stars&per_page=10) ·
> [clash/mihomo/v2ray exporter](https://api.github.com/search/repositories?q=clash-exporter+OR+mihomo-exporter+OR+v2ray-exporter+in:name&sort=stars&per_page=15) ·
> [3x-ui/hysteria2 exporter](https://api.github.com/search/repositories?q=hysteria-docs+OR+3x-ui-exporter+OR+hysteria2-exporter+in:name&sort=stars&per_page=10) ·
> [通用监控](https://api.github.com/search/repositories?q=nezha+OR+komari+OR+serverstatus+OR+uptime-kuma+in:name&sort=stars&per_page=25) ·
> [Prometheus exporter 大盘](https://api.github.com/search/repositories?q=prometheus+exporter+clash+OR+mihomo+OR+v2ray+in:name,description&sort=stars&per_page=25) ·
> [Xray-core](https://api.github.com/search/repositories?q=Xray-core+in:name+user:XTLS&per_page=3) ·
> [sing-box](https://api.github.com/search/repositories?q=sing-box+in:name+user:SagerNet&per_page=3) ·
> [Hysteria2](https://api.github.com/search/repositories?q=hysteria+in:name&sort=stars&per_page=10) ·
> [mihomo](https://api.github.com/search/repositories?q=mihomo+in:name+user:MetaCubeX&per_page=3)

---

## 0. 结论速览

| 与你最相关 | 项目 | 一句话 | 关系 |
| --- | --- | --- | --- |
| ⭐⭐⭐ | [kutovoys/xray-checker](https://github.com/kutovoys/xray-checker) | 用内嵌 Xray-core 真实走一遍隧道，输出 `xray_proxy_status` / `xray_proxy_latency_ms` | 与你的 watchdog「真实隧道访问 generate_204」几乎同构，且更成熟（订阅自动发现、状态页、Prometheus、Pushgateway、Uptime Kuma 端点） |
| ⭐⭐⭐ | [batonogov/xray-health-exporter](https://github.com/batonogov/xray-health-exporter) | 同上思路的 Prometheus exporter，支持 REALITY 分享链接与原生 Xray JSON | 直接可借鉴指标设计（TTFB、http_status、error reason、last_success） |
| ⭐⭐⭐ | [Hysteria2 Traffic Stats API](https://hysteria.network/docs/advanced/Traffic-Stats-API/) | 官方 HTTP API：`/traffic` `/online` `/dump/streams` | 补齐你 Hysteria2 侧的**客户端在线数/连接数/每流明细**，不需要自己抓日志 |
| ⭐⭐⭐ | [Xray-core stats + API](https://xtls.github.io/config/api.html) / [metrics expvars](https://xtls.github.io/en/config/metrics.html) | 官方 gRPC StatsService + `/debug/vars` expvars + Observatory 延迟探测 | 补齐 Xray 侧流量、在线用户/IP、进程健康、出站 RTT/抖动 |
| ⭐⭐ | [Mistgate](https://github.com/Mistgate/mistgate) | 面向「少量服务器+家人朋友」的面板，正是 Hysteria2 + VLESS REALITY，每 5 分钟从客户端视角检查每个协议并显示隧道延迟 | 与你的部署形态最像，告警/健康检查设计值得抄 |
| ⭐⭐ | [nike38rus/3x-ui-exporter](https://github.com/nike38rus/3x-ui-exporter) | 把 3x-ui + Xray 的 API/expvars/gRPC 三源合一的 exporter | 指标字典最完整（节点在线、节点 RTT、客户端在线、balancer、Observatory RTT mean/min/max/deviation） |
| ⭐⭐ | [cppla/ServerStatus](https://github.com/cppla/ServerStatus) | 中文轻量探针，含三网延迟、服务监测、SSL 证书检查、Watchdog 规则告警、HTTP API | 与「轻量服务器 + 节点观测」最接近的通用方案 |
| ⭐ | [prometheus/blackbox_exporter](https://github.com/prometheus/blackbox_exporter) | HTTP/HTTPS/DNS/TCP/ICMP/gRPC 黑盒探测 | 可直接替代「TLS 握手/端口探活」的自写代码 |

**一句话判断**：社区没有「一个开箱即用覆盖 Xray Reality + Hysteria2 + 真实隧道质量 + 秒级自愈」的轻量单体，主流做法是 **核心 stats API（拿流量/在线） + 黑盒隧道探活 exporter（拿可用率/延迟） + Prometheus/Grafana + Uptime Kuma/告警** 四层组合；你现在缺的主要是第 2/3 层的标准化沉淀，以及把 10 项巡检结果变成**时间序列与可用率**，而不是再加一套面板。

---

## (a) 代理面板 / 后端自带遥测

### 3X-UI — [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) · ★ 51,362
- **定位**：Xray-core 的开源 Web 控制面板，从单机 VPS 到多节点部署；[README](https://raw.githubusercontent.com/MHSanaei/3x-ui/main/README.md)。
- **观测数据**：按 inbound / client / outbound 的**流量统计**（可重置）、**客户端在线状态（live online status）**、IP 限制/HWID 设备限制、多节点管理、REST API（带作用域与可过期 token）、Telegram/Discord 机器人用于远程监控、Fail2ban 集成。最值得注意的是 README 的 `XUI_TUNNEL_HEALTH_MONITOR` 一组环境变量：探测 URL（默认 `https://www.cloudflare.com/cdn-cgi/trace`）、可指定 `XUI_TUNNEL_HEALTH_PROXY=socks5://127.0.0.1:1080` 让探针**穿过本地 Xray inbound 走真实隧道**、30s 间隔、10s 超时、连续 3 次失败重启 Xray、重启冷却 5m。
- **与现状关系**：**重复 + 可借鉴**。你的 watchdog/node_guard 与它的 tunnel health monitor 是同一套思路（穿隧道探测 + 失败重启）；它把「间隔/超时/连续失败次数/冷却」参数化了，值得抄这 5 个参数与「重启会掉所有客户端」的警告。社区工具还有 [3x-ui-exporter](https://github.com/nike38rus/3x-ui-exporter)（README 中列为 Community Tools）。
- **来源**：[官方 README](https://raw.githubusercontent.com/MHSanaei/3x-ui/main/README.md)、[star 查询](https://api.github.com/search/repositories?q=3x-ui+OR+marzban+OR+remnawave+in:name&sort=stars&per_page=20)。

### Marzban — [Gozargah/Marzban](https://github.com/Gozargah/Marzban) · ★ 7,559
- **定位**：基于 Xray-core 的统一 GUI 代理管理面板（Python + React），[README](https://raw.githubusercontent.com/Gozargah/Marzban/master/README.md)。
- **观测数据**：README 明确列出「**System monitoring and traffic statistics**」、流量/到期限制、周期流量限额、完整 REST API（`/docs`、`/redoc`、`/openapi.json` 由 `DOCS=True` 开启）、多节点（[Marzban-node](https://github.com/Gozargah/Marzban-node) ★325）、Telegram Bot 通知、**Webhook 通知**（`user_created/user_updated/user_deleted/user_limited/user_expired/user_disabled/user_enabled`，`NOTIFY_REACHED_USAGE_PERCENT` 默认 80%、`NOTIFY_DAYS_LEFT` 默认 3 天、`NUMBER_OF_RECURRENT_NOTIFICATIONS` 重试 3 次、间隔 180s）。
- **与现状关系**：**可借鉴告警通道模型**：事件型 webhook + 阈值型通知（用量 80%、到期前 N 天）+ 失败重试，正是 `/api/alerts` 可以长成的样子。其观测指标被 [kutovoys/marzban-exporter](https://github.com/kutovoys/marzban-exporter) 标准化成 Prometheus 指标（见 (c)）。
- **来源**：[官方 README](https://raw.githubusercontent.com/Gozargah/Marzban/master/README.md)、[star 查询](https://api.github.com/search/repositories?q=3x-ui+OR+marzban+OR+remnawave+in:name&sort=stars&per_page=20)。

### Hiddify Manager — [hiddify/Hiddify-Manager](https://github.com/hiddify/Hiddify-Manager) · ★ 9,794
- **定位**：面向重过滤环境的多用户反审查面板，Xray + sing-box 双核心，20+ 协议（含 Reality、Hysteria2），[README](https://raw.githubusercontent.com/hiddify/Hiddify-Manager/dev/README.md)。
- **观测数据**：用户数据/时间限额、**个人用户页显示用量**、Telegram 机器人提供「server status」、多服务器（node）接入父面板；工具箱含 **config tester、clean IP scanner、Reality domain scanner、WARP、自定义 outbound**。README 未给出逐项监控指标清单 → **具体遥测字段未验证**。
- **与现状关系**：**互补（探测工具箱）**：clean IP scanner / Reality domain scanner 是「节点可用性」之外的链路质量维度；但整套面板对单机双协议转发节点过重，不必迁移。
- **来源**：[官方 README](https://raw.githubusercontent.com/hiddify/Hiddify-Manager/dev/README.md)、[star 查询](https://api.github.com/search/repositories?q=XrayR+OR+V2bX+OR+Hiddify-Manager+in:name&sort=stars&per_page=10)。

### Remnawave — [remnawave/panel](https://github.com/remnawave/panel) · ★ 5,439
- **定位**：构建在 Xray-core 上的代理管理面板，[README](https://raw.githubusercontent.com/remnawave/panel/main/README.md) 极简，仅指向 [docs.rw](https://docs.rw/)（抓取首页只返回标题）。
- **观测数据**：**未验证**（官方 README/首页未列指标）。旁证：[Mistgate 官方 README 的面板对比表](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md) 把 Remnawave 标为「✅ status, Prometheus」——这是第三方作者的说法，不作为一手结论；xray-checker 的 [topics](https://api.github.com/search/repositories?q=xray+exporter&sort=stars&per_page=10) 里也把它列为相关生态（`remnawave`）。
- **与现状关系**：**暂不建议参考**，除非后续核到 docs.rw 的 API/指标文档。
- **来源**：[官方 README](https://raw.githubusercontent.com/remnawave/panel/main/README.md)、[官方文档站](https://docs.rw/)、[star 查询](https://api.github.com/search/repositories?q=3x-ui+OR+marzban+OR+remnawave+in:name&sort=stars&per_page=20)。

### XrayR / V2bX（机场后端，向面板上报遥测）
- [XrayR-project/XrayR](https://github.com/XrayR-project/XrayR) · ★ 2,794：GitHub API `description` 已写「**项目已废弃**」，[star 查询](https://api.github.com/search/repositories?q=XrayR+OR+V2bX+OR+Hiddify-Manager+in:name&sort=stars&per_page=10)；README 路径 404。
- [InazumaV/V2bX](https://github.com/InazumaV/V2bX) · ★ 392，`archived: true`：多内核 V2board 节点服务端，[README](https://raw.githubusercontent.com/InazumaV/V2bX/master/README.md) 明确「**不再维护**」。
- **观测数据（V2bX README 功能表）**：**在线人数统计**、在线 IP 数限制、TCP 连接数限制、节点端口级/用户级限速、跨节点 IP 限制、审计规则，覆盖 v2ray/trojan/shadowsocks/hysteria 四种内核。这类后端本质是把核心 stats 汇总后向 V2board/SSPanel 面板**上报**流量与在线数。
- **与现状关系**：**只借鉴数据模型**（在线人数、连接数、在线 IP 数正是你 `/api/stats` 想补的字段）；两个项目均已废弃/归档，不要引入。

### Mistgate — [Mistgate/mistgate](https://github.com/Mistgate/mistgate) · ★ 341（新项目，beta）
- **定位**：面向「自己的几台服务器 + 家人朋友」的自托管小 VPN 面板，原生 **Hysteria2 + VLESS REALITY (xray-core)**，两个 Go 二进制 + SQLite + systemd，[README](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md)。
- **观测数据**：**每 5 分钟从客户端视角连到每个节点的每个协议**，展示「穿过每条隧道的延迟」；节点上的 doctor 跑 **23 项主机检查**并给出修复建议；流量与共享端口计数器；WARP 出口检查；可选「从某国/某网络内部是否可打开服务器」的 Globalping/志愿者探针/TSPU 可达性检查；Telegram 告警（节点上下线、检查失败、备份失败、agent 计划待确认）；更新灰度以健康检查为闸门（canary 5 分钟）。README 对比表还称 3x-ui 有「✅ tunnel monitor (opt-in)」、Remnawave 有「✅ status, Prometheus」（第三方视角）。
- **与现状关系**：**最像你的部署形态 + 最值得抄的产品化模式**：把「节点 × 协议」做成健康矩阵、延迟按隧道维度展示、主机侧 doctor 与客户端侧探测分层、告警只通知不做变更。但项目 beta（v0.1.0 于 2026-10-03），不建议替换现有自愈链路。
- **来源**：[官方 README](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md)、[star 查询](https://api.github.com/search/repositories?q=reality+checker+OR+proxy+health+check+in:name,description&sort=stars&per_page=10)。

---

## (b) 核心自身的 stats / API 能力（观测数据的真正源头）

### Xray-core — [XTLS/Xray-core](https://github.com/XTLS/Xray-core) · ★ 43,365
- **定位**：用户 443 端口 REALITY 节点的核心，[star 查询](https://api.github.com/search/repositories?q=Xray-core+in:name+user:XTLS&per_page=3)。
- **gRPC API**：官方 [API 接口文档](https://xtls.github.io/config/api.html) 说明 `api` 配置（v1.8.12 起可只配 `ApiObject` 的 `listen`），支持 `HandlerService`（增删 inbound/outbound/用户）、`RoutingService`（含 `bi` 查均衡器统计、`sib` 断来源 IP 连接、`bo` 强制选中 outbound）、`LoggerService`、`StatsService`、`ReflectionService`。
- **StatsService 真实接口**：[`app/stats/command/command.proto` 源码](https://raw.githubusercontent.com/XTLS/Xray-core/main/app/stats/command/command.proto) 给出 `GetStats` / `GetStatsOnline` / `QueryStats`（带 `pattern`、`reset`）/ `GetSysStats`（NumGoroutine、NumGC、Alloc、TotalAlloc、Sys、Mallocs、Frees、LiveObjects、PauseTotalNs、Uptime）/ `GetStatsOnlineIpList`（IP→计数 map）/ `GetAllOnlineUsers` / `GetUsersStats`（`UserStat{email, ips[{ip,last_seen}], traffic{uplink,downlink}}`）。**即原生就能给「在线用户、在线 IP 及最后出现时间、每用户上下行流量、进程运行时健康」**，比自己解析日志可靠。
- **统计项**：[官方 Statistics 文档](https://xtls.github.io/en/config/stats.html) 列出 `user>>>[email]>>>traffic>>>uplink/downlink`、`inbound>>>[tag]>>>traffic>>>uplink/downlink`、`outbound>>>[tag]>>>traffic>>>uplink/downlink`，需配合 `policy` 开关；「用户未填 Email 则不统计」是重要坑。
- **更轻的 HTTP 出口**：[官方 Metrics 文档](https://xtls.github.io/en/config/metrics.html) 的 `metrics.listen` 提供 `/debug/vars` expvars，含 `stats`（inbound/outbound/user 全部计数）与 `observatory`（每个 outbound 的 `alive`、`delay`(ms)、`last_seen_time`、`last_try_time`），另有 `/debug/pprof/`；文档还给出 [Netdata go_expvar 配置示例](https://xtls.github.io/en/config/metrics.html)，可直接画 inbound/outbound 流量与 Observatory 延迟曲线。
- **出站探活/延迟（不用自己写）**：[官方 Observatory 文档](https://xtls.github.io/en/config/observatory.html) 的 `observatory` 用 HTTPing 探测 outbound（`probeUrl: https://www.google.com/generate_204`、`probeInterval: 10s`、`enableConcurrency`）；`burstObservatory` 用随机化探测（`destination` 默认 `https://connectivitycheck.gstatic.com/generate_204`、`interval` 平均 1m 最小 10s、`sampling` 保留最近 10 次、`timeout` 5s、`httpMethod` HEAD），并明确解释故障判定需 1~2 个探测周期、恢复只需 1 次成功探测，还提示固定周期探测会造成行为指纹。**这和用户 watchdog 的 google/generate_204 是同一个探针 URL 家族**。
- **与现状关系**：**强烈互补**。你现在靠外部巡检推断「节点是否活着」；开 `stats` + `api` + `metrics` + `observatory` 后，可直接拿到权威的流量/在线用户/在线 IP/出站 RTT，把 `/api/stats` 从「自造口径」升级为「核心口径」。

### sing-box — [SagerNet/sing-box](https://github.com/SagerNet/sing-box) · ★ 40,667
- **定位**：通用代理平台，[star 查询](https://api.github.com/search/repositories?q=sing-box+in:name+user:SagerNet&per_page=3)。
- **Clash API**：[官方 Clash API 文档](https://sing-box.sagernet.org/configuration/experimental/clash-api/) 的字段清单为 `external_controller`、`external_ui`、`external_ui_download_url`、`external_ui_download_detour`、`secret`、`default_mode`、`access_control_allow_origin`、`access_control_allow_private_network`、`store_mode`、`store_selected`、`store_fakeip`、`cache_file`、`cache_id`——即提供与 Clash/mihomo 同构的外部控制 REST API（可用 `secret` 鉴权、可挂 Web UI）。**具体端点逐项未在官方文档正文核到（页面正文被导航截断）→ 标注「部分未验证」**；端点语义可对照下方 [mihomo 官方 API 文档](https://wiki.metacubex.one/en/api/)。
- **V2Ray API**：[官方 V2Ray API 文档](https://sing-box.sagernet.org/configuration/experimental/v2ray-api/) 字段清单为 `listen` 与 `stats.{enabled,inbounds,outbounds,users}`——**明确把「inbound/outbound/user 统计」作为一等 API 暴露**（同样，正文细节未逐项核到）。
- **与现状关系**：**备选/借鉴**。若将来把 Hysteria2/Reality 统一到 sing-box，可少写一层适配器；当前双核心并存时不必引入。

### Hysteria2 (apernet/hysteria) — [HyNetworks/hysteria](https://github.com/HyNetworks/hysteria) · ★ 23,331
> 仓库说明：官方 [README](https://raw.githubusercontent.com/HyNetworks/hysteria/master/README.md) 与 [官方文档站](https://hysteria.network/docs/advanced/Traffic-Stats-API/) 的 GitHub 链接仍写 `apernet/hysteria`，而 GitHub API 当前返回的 `full_name` 为 `HyNetworks/hysteria`（组织更名/重定向）；[star 查询](https://api.github.com/search/repositories?q=hysteria+in:name&sort=stars&per_page=10)。README 自述「built-in support for custom authentication, **traffic statistics & access control**」。
- **官方 Traffic Stats API**：[文档](https://hysteria.network/docs/advanced/Traffic-Stats-API/) 明确四个端点（设置 secret 时需 `Authorization` 头）：
  - `GET /traffic`：client ID → `{tx, rx}` 的 JSON map；`?clear=1` 可在返回后清零（**天然适合做 rate/增量采集**）；
  - `GET /online`：**在线客户端 → 连接数**的 map（文档特别说明这里的「连接数」是 Hysteria 客户端实例/设备数，不是活跃代理连接数）；
  - `GET /dump/streams`：每条 QUIC stream 的 `state`、`auth`(用户)、`connection`/`stream` ID、`req_addr`、`hooked_req_addr`(嗅探域名)、`tx`/`rx`、`initial_at`、`last_active_at`；加 `Accept: text/plain` 得到类 `ss -atn` 的输出；
  - `POST /kick`：踢下线客户端列表（控制面，非观测）。
- **开启方式**：[官方 Full Server Config](https://hysteria.network/docs/advanced/Full-Server-Config/) 目录含「Traffic Stats API (HTTP)」章节，但抓取正文在该章节前被截断；第三方 [cadl/hysteria2-exporter README](https://raw.githubusercontent.com/cadl/hysteria2-exporter/main/README.md) 给出配置示例 `trafficStats: {listen: ":9999", secret: "..."}` ——**该配置字段未从官方页面正文直接核到，标注「部分未验证」**，端点本身是官方一手源。
- **与现状关系**：**最直接的互补**。你的 8443 节点目前大概只有「端口/进程活不活」；开 `trafficStats` 后立刻得到**客户端在线数（设备数）、每客户端 tx/rx 累计、每条流的生命周期与请求目标**，足以把 `/api/nodes` 与 `/api/stats` 的 Hysteria2 部分做实。注意 `/traffic?clear=1` 会清零，采集端要用单调累计或自行做差。

### mihomo / Clash — [MetaCubeX/mihomo](https://github.com/MetaCubeX/mihomo) · ★ 36,407（**star 归属存疑，见下**）
> ⚠️ 数据一致性警告：GitHub API 对 `MetaCubeX/mihomo` 返回的 `description` 是「A simple Python Pydantic model for Honkai: Star Rail parsed data from the Mihomo API」，[官方仓库 README](https://raw.githubusercontent.com/MetaCubeX/mihomo/main/README.md) 内容也是星穹铁道数据模型，语言为 Python；但 [mihomo 官方文档站](https://wiki.metacubex.one/config/general/) 把这个 URL 作为内核仓库、把 [MetaCubeX/Meta-Docs](https://github.com/MetaCubeX/Meta-Docs) 作为文档仓库，并给出完整的 Clash API。属于**一手源之间的元数据错配**，因此该 star 数不作为可信结论（记为「未验证」）。以下 API 能力以官方文档站为准。
- **外部控制 API**：[全局配置文档](https://wiki.metacubex.one/config/general/) 给出 `external-controller: 127.0.0.1:9090`、`secret`、`external-controller-tls`、`external-controller-unix/pipe`、`external-ui`、CORS、`unified-delay`（统一延迟 = 计算 RTT 以消除握手差异）等。
- **[官方 API 文档](https://wiki.metacubex.one/en/api/) 的观测端点**（Bearer `${secret}`）：
  - `/traffic`（WS/GET，每秒推送）：`up`/`down` 字节每秒、`upTotal`/`downTotal` 累计；
  - `/memory`：`inuse`、`oslimit`；`/logs`（结构化日志 `time/level/message/fields`）；`/version`；
  - `/connections`（WS/GET，`interval` 默认 1000ms）：`downloadTotal`、`uploadTotal`、`memory` 与**活跃连接数组**（`id`、`metadata`（源/目的地址、协议、进程名）、`upload`/`download`、`start`、`chains`、`rule`、`rulePayload`）——即**连接数与逐连接流量**；
  - `/proxies`：每个节点/策略组的 `alive`、`history[{time,delay}]`（延迟历史）、`udp/xudp/tfo/mptcp/smux`、`extra`（按测试 URL 分组的延迟历史）、`now/all/testUrl/expectedStatus/fixed`；`/group/{name}/delay` 与 `/proxies/{name}/delay`：带 `?url=&timeout=5000&expected=200/204` 返回**延迟 (ms)**；`/providers/proxies/.../healthcheck` 触发健康检查；
  - `/rules` 的 `extra` 含 `hitCount/hitAt/missCount/missAt`；`/configs` 返回运行配置。
- **与现状关系**：**概念借鉴**。如果你的插件也做「节点列表 + 探活」，`/proxies` 的 `alive + history[delay]` 与 `unified-delay` 是「延迟/抖动/可用率时间线」最成熟的数据模型；mihomo 是客户端内核，不是你服务器侧 443/8443 的采集源。

---

## (c) Prometheus exporter / 可视化

### 直接面向 Xray / 隧道的 exporter

| 项目 | ★ | 观测数据（来自官方 README） | 与现状关系 |
| --- | --- | --- | --- |
| [kutovoys/xray-checker](https://github.com/kutovoys/xray-checker) · [README](https://raw.githubusercontent.com/kutovoys/xray-checker/main/README.md) | 953 | 内嵌 Xray Core 真实连 VLESS/VMess/Trojan/Shadowsocks/**Hysteria2**/SOCKS/HTTP/WireGuard；Prometheus `xray_proxy_status{protocol,address,name,stable_id,sub_name,group_name,instance}`、`xray_proxy_latency_ms`（[指标文档](https://xray-checker.kutovoy.dev/integrations/metrics/)）；**REST API**：`/api/v1/public/proxies`（`online`、`latencyMs`、`lastCheck`）、`/api/v1/status`（`total/online/offline/avgLatencyMs`）、`/api/v1/proxies`、`/config/{stableId}`（200 OK / 503 Failed）、`/api/v1/system/info`（version/uptime）、`/api/v1/docs`（[API 文档](https://xray-checker.kutovoy.dev/usage/api-reference/)）；订阅自动更新、公开状态页、Pushgateway、Uptime Kuma 集成端点、Basic Auth | **重复度最高但值得借鉴**：`/api/v1/status` 与你 `/api/stats` 几乎同形，`stable_id` 保证重排/重启后序列不串，`lastCheck` 与 `avgLatencyMs` 是时间线/可用率的起点 |
| [batonogov/xray-health-exporter](https://github.com/batonogov/xray-health-exporter) · [README](https://raw.githubusercontent.com/batonogov/xray-health-exporter/main/README.md) | 8 | 内嵌 Xray-core（无外部进程）测 VLESS/VMess/Trojan/SS、原生 Xray JSON、订阅；`xray_tunnel_up`、`xray_tunnel_latency_seconds`(TTFB)、`xray_tunnel_latency_histogram_seconds`、`xray_tunnel_check_total{result}`、`xray_tunnel_last_success_timestamp`、`xray_tunnel_http_status`、`xray_tunnel_error_total{reason}`、`xray_subscription_*`（刷新健康/服务器数）、`xray_exporter_leader`；`http`/`ip`/`download` 三种检查法、失败退避、Pushgateway、Helm/ServiceMonitor、现成 Grafana dashboard.json 与告警规则 | **可借鉴指标设计**：`last_success_timestamp`（距今多久没成功）、`error_total{reason}`（失败原因分类）、TTFB 直方图，正好把你的 10 项巡检结果结构化 |
| [compassvpn/xray-exporter](https://github.com/compassvpn/xray-exporter) · [README](https://raw.githubusercontent.com/compassvpn/xray-exporter/main/README.md) | 24 | 读 Xray gRPC Stats API：`xray_traffic_{uplink,downlink}_bytes_total{dimension=inbound/outbound/user,target}`、`xray_uptime_seconds`、`xray_goroutines`、`xray_memstats_*`、`xray_up`；解析 access log 得 `xray_unique_users`、`xray_total_connections`、`xray_requested_domain_ip_total`、`xray_outbound_requests_total`、`xray_asns_total`/`countries`/`cities`；附 [Grafana 23181](https://grafana.com/grafana/dashboards/23181-compassvpn-dashboard/) | **互补**：把 (b) 的 stats 直接 Prometheus 化；README 还给出完整的 `api/stats/policy/routing` 配置样例 |
| [wi1dcard/v2ray-exporter](https://github.com/wi1dcard/v2ray-exporter) · [README](https://raw.githubusercontent.com/wi1dcard/v2ray-exporter/master/README.md) | 142 | 老牌：V2Ray/V2Fly Stats API → `v2ray_up`、`v2ray_uptime_seconds`、`v2ray_goroutines`、`v2ray_memstats_*`、`v2ray_traffic_*_bytes_total{dimension,target}`；附 [Grafana 11545](https://grafana.com/grafana/dashboards/11545) 与 [dashboard.json](https://github.com/wi1dcard/v2ray-exporter/blob/master/dashboard.json) | **重复**：compassvpn 是它的现代续作（README 致谢它），无需重复造 |
| [moyalx/3xray-exporter](https://github.com/moyalx/3xray-exporter) · [star 查询](https://api.github.com/search/repositories?q=xray+exporter&sort=stars&per_page=10) | 4 | 描述：从 3x-ui 面板 API + xray core metrics 采集 | 重复/小众，仅登记 |
| [nike38rus/3x-ui-exporter](https://github.com/nike38rus/3x-ui-exporter) · [README](https://raw.githubusercontent.com/nike38rus/3x-ui-exporter/main/README.md) | 0 | 三源合一（3x-ui `/panel/api/...`、Xray `/debug/vars`、gRPC `ListOutbounds`/`GetBalancerInfo`），无缓存 pull-based；`xui_node_online`、`xui_node_latency_seconds`、`xui_node_online_clients`、`xui_node_cpu_percent`/`memory`/`uptime`、`xui_client_online`、`xui_open_sockets{tcp,udp}`、`xui_inbound_traffic_bytes_total`、`xui_observatory_outbound_{alive,delay,rtt_mean,rtt_min,rtt_max,rtt_deviation,probe_samples,probe_failed_samples}`、`xui_balancer_health/state`、`xui_exporter_scrape_success{source}`；Grafana v2/classic JSON 与 Quality Score（可靠性 50% + RTT 稳定性 30% + 延迟 20%） | **最值得抄的指标字典**：`rtt_deviation` 与失败样本比，就是用户问的「抖动」；`per-source scrape_success` 是采集器自监控的好模式 |
| [m4l3vich/3x-ui-prometheus-exporter](https://github.com/m4l3vich/3x-ui-prometheus-exporter) · [star 查询](https://api.github.com/search/repositories?q=hysteria-docs+OR+3x-ui-exporter+OR+hysteria2-exporter+in:name&sort=stars&per_page=10) | 10 | 描述：把 3X-UI 的每客户端流量用量与在线时间导出到 Prometheus | 备选（README 未逐项核验） |
| [cadl/hysteria2-exporter](https://github.com/cadl/hysteria2-exporter) · [README](https://raw.githubusercontent.com/cadl/hysteria2-exporter/main/README.md) | 3 | 多实例轮询 Hysteria2 Traffic Stats API：`hysteria2_up`、`hysteria2_api_response_duration_seconds`、`hysteria2_client_bytes_{transmitted,received}_total{client_id}`、`hysteria2_client_connections`、`hysteria2_clients_online_total`、可选 `hysteria2_stream_*`（bytes/active/lifetime/idle，高基数警告）、scrape 诊断；附告警规则示例 | **互补**：把你 8443 的 `/traffic` `/online` `/dump/streams` 直接指标化；README 给出 `trafficStats` 配置样例 |
| [kutovoys/marzban-exporter](https://github.com/kutovoys/marzban-exporter) · [README](https://raw.githubusercontent.com/kutovoys/marzban-exporter/main/README.md) | 81 | `marzban_nodes_status`、`marzban_nodes_{uplink,downlink}`、`marzban_user_{data_limit,used_traffic,lifetime_used_traffic,expiration_date,online}`（online = 最近 2 分钟）、`marzban_core_started`、`marzban_panel_{mem_total,mem_used,cpu_cores,cpu_usage,total_users,users_active}`、`marzban_panel_{incoming,outgoing}_bandwidth_speed`；`INACTIVITY_TIME` 默认 2 分钟 | **可借鉴「在线」定义**：把「在线」显式定义为「最近 N 分钟有活动」，避免歧义 |

### Clash / mihomo 侧

| 项目 | ★ | 观测数据 | 与现状关系 |
| --- | --- | --- | --- |
| [zxh326/clash-exporter](https://github.com/zxh326/clash-exporter) · [README](https://raw.githubusercontent.com/zxh326/clash-exporter/main/README.md) | 177 | `clash_info{version,premium}`、`clash_{download,upload}_bytes_total`、`clash_active_connections`、`clash_network_traffic_bytes_total{source,destination,policy,type}`、`clash_tracing_{rule_match,dns_request,proxy_dial}_duration_milliseconds` 直方图；[Grafana 18530](https://grafana.com/grafana/dashboards/18530-clash-dashboard/) 与 `grafana/dashboard.json`；README 明确警告 destination 维度会造成高基数/高内存 | **可借鉴**：`active_connections` + 按 policy 的流量拆分 + 拨号耗时直方图；以及「默认关掉高基数标签」的克制 |
| [elonzh/clash_exporter](https://github.com/elonzh/clash_exporter) · [star 查询](https://api.github.com/search/repositories?q=clash-exporter+OR+mihomo-exporter+OR+v2ray-exporter+in:name&sort=stars&per_page=15) | 12 | Clash Exporter for Prometheus（README 未逐项核验） | 重复/小众 |
| [WhereAreBugs/mihomo-prometheus-exporter](https://github.com/WhereAreBugs/mihomo-prometheus-exporter) · [star 查询](https://api.github.com/search/repositories?q=clash-exporter+OR+mihomo-exporter+OR+v2ray-exporter+in:name&sort=stars&per_page=15) | 6 | **mihomo-exporter 存在性已验证**；具体指标未验证 | 登记 |
| [etnperlong/mihomo-exporter](https://github.com/etnperlong/mihomo-exporter) · [README](https://raw.githubusercontent.com/etnperlong/mihomo-exporter/main/README.md) | 2 | 「暴露 Mihomo **proxy latency、availability、provider health**、exporter health 为 Prometheus 指标」；异步快拓扑/慢延迟探测、scrape 只读缓存快照不回调 Mihomo；Grafana dashboard 与 alert rules、`docs/metrics.md` | **可借鉴架构**：探测与抓取解耦（scrape 不触发探测），避免 Prometheus 拉取放大探测压力 |
| [tiancheng91/mihomo-exporter](https://github.com/tiancheng91/mihomo-exporter) · [star 查询](https://api.github.com/search/repositories?q=clash-exporter+OR+mihomo-exporter+OR+v2ray-exporter+in:name&sort=stars&per_page=15) | 2 | 描述：mihomo 指标，支持 Prometheus 或 Influx | 登记（README 未核验） |

### Grafana 面板 / 通用 Prometheus 侧
- 已核到**存在的官方 Grafana 面板**：[23181 CompassVPN Dashboard](https://grafana.com/grafana/dashboards/23181-compassvpn-dashboard/)（[来自 xray-exporter README](https://raw.githubusercontent.com/compassvpn/xray-exporter/main/README.md)）、[18530 Clash Dashboard](https://grafana.com/grafana/dashboards/18530-clash-dashboard/)（[来自 clash-exporter README](https://raw.githubusercontent.com/zxh326/clash-exporter/main/README.md)）、[11545](https://grafana.com/grafana/dashboards/11545)（[来自 v2ray-exporter README](https://raw.githubusercontent.com/wi1dcard/v2ray-exporter/master/README.md)）、[batonogov `grafana/dashboard.json`](https://github.com/batonogov/xray-health-exporter/blob/main/grafana/dashboard.json) 与 [nike38rus `grafana-3x-ui.v2.json`](https://github.com/nike38rus/3x-ui-exporter/blob/main/grafana-3x-ui.v2.json)。xray-checker 官方文档站的「[Grafana Dashboards](https://xray-checker.kutovoy.dev/integrations/grafana/)」标为 **WIP** → 该项目的 Grafana 面板**未验证为可用**。
- [prometheus/node_exporter](https://github.com/prometheus/node_exporter) ★ 14,013 / [prometheus/blackbox_exporter](https://github.com/prometheus/blackbox_exporter) ★ 5,983（[star 查询](https://api.github.com/search/repositories?q=prometheus+exporter+clash+OR+mihomo+OR+v2ray+in:name,description&sort=stars&per_page=25)）：xray-checker [官方文档](https://xray-checker.kutovoy.dev/integrations/alternatives/) 明确建议把 `xray-checker` 与 `node-exporter` 的 scrape job 并列，形成「主机指标 + 隧道指标」两层；[Prometheus 集成文档](https://xray-checker.kutovoy.dev/integrations/prometheus/) 还给出 `METRICS_PUSH_URL` 走 Pushgateway 的写法（NAT/无法被拉取的场景）。
- **与现状关系**：**别重复造可视化**。若只想要「节点可用率/时间线」，用现成 exporter + Prometheus + 上述 dashboard 即可；你的 Python 面板保留为「轻量本地视图 + 自愈入口」。

---

## (d) 通用轻量服务器监控（与「节点观测」的关系）

| 项目 | ★ | 观测数据 | 与现状关系 |
| --- | --- | --- | --- |
| [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) · [README](https://raw.githubusercontent.com/louislam/uptime-kuma/master/README.md) | 95,294 | HTTP(s)/TCP/HTTP(s) Keyword/**HTTP(s) Json Query**/Websocket/Ping/DNS/Push/Docker 容器监控；**20 秒间隔**；90+ 通知渠道（Telegram、Discord、Gotify、Slack、Pushover、SMTP…）；多状态页、域名映射状态页、**Ping chart、证书信息**、代理支持、2FA | **互补，且几乎免改造**：xray-checker 官方给出[对接方式](https://xray-checker.kutovoy.dev/integrations/uptime-kuma/)——用 `http://localhost:2112/config/{stableId}` 做 HTTP(s) 监控，200=通、503=断，建议重试 3 次；你的 watchdog 也可直接吐一个 `/health` 给 Kuma，省掉自写「可用率/时间线/告警通道」 |
| [nezhahq/nezha](https://github.com/nezhahq/nezha) · [README](https://raw.githubusercontent.com/nezhahq/nezha/master/README.md) | 10,454 | 哪吒监控：系统状态、**HTTP（SSL 证书变更/临期/过期）、TCP、Ping**、推送告警、定时任务、Web 终端；[中文文档](https://nezhahq.github.io/index.html) | **互补（主机层）**：证书与 TCP/Ping 探活可直接覆盖你 10 项巡检里的「服务/端口/TLS 握手」；但不理解 Xray/REALITY/Hysteria2 协议，隧道是否真通仍需 xray-checker 类工具 |
| [komari-monitor/komari](https://github.com/komari-monitor/komari) · [README](https://raw.githubusercontent.com/komari-monitor/komari/main/README.md) | 7,503 | 轻量自托管服务器监控，**1 秒级实时数据**、轻量 agent、Web 面板、历史图表、主题/插件、Web 终端；[文档](https://www.komari.wiki/) | **互补（秒级频率）**：与你的 node_guard 秒级自愈节奏最接近的通用采集频率；同样不含协议语义 |
| [cppla/ServerStatus](https://github.com/cppla/ServerStatus) · [README](https://raw.githubusercontent.com/cppla/ServerStatus/main/README.md) | 4,686 | 中文版轻量探针：**多节点在线状态、资源占用、三网延迟、服务监测、SSL 证书检查、Watchdog 告警、HTTP API、Web 配置管理**；客户端 `INTERVAL=1` 秒采样、`PROBEPORT`、`PING_PACKET_HISTORY_LEN=100` 丢包历史、`CU/CT/CM` 三网探测地址；服务页 HTTP/HTTPS/TCP 监测**测到目标端口的 TCP 建连耗时**并区分「待探测/连接失败/成功」；证书检查记录签发机构、到期时间、剩余天数、域名匹配，7/3/1 天提醒档位；Watchdog 用 Go `expr` 规则（字段含 `cpu/memory/load/network_*/ping_10010,ping_189,ping_10086/tcp_count/udp_count/online4/online6` 等），**每节点每条规则独立通知冷却**；HTTP API `/api/health`、`/json/stats.json`、`/api/servers`、`/api/monitors`、`/api/sslcerts`、`/api/watchdog`、`/api/openapi.json`；月流量按接口逐次读数、重启识别 | **最贴近「轻量服务器 + 节点观测」的通用方案，且 API 形状与你 `/api/stats`、`/api/nodes`、`/api/alerts` 高度同构**：可借鉴「规则表达式 + 通知冷却 + 三网延迟 + 证书到期档位 + 25 秒离线判定宽限期」这些细节 |
| [cokemine/ServerStatus-Hotaru](https://github.com/cokemine/ServerStatus-Hotaru) · [star 查询](https://api.github.com/search/repositories?q=nezha+OR+komari+OR+serverstatus+OR+uptime-kuma+in:name&sort=stars&per_page=25) | 未逐一记录 | 云探针/多服务器云监控（同系列分支） | 同类变体，登记 |

**关系小结**：这一层看「机器/端口/证书/网络」，(b)(c) 层看「协议/隧道/用户」。两者是**正交互补**：通用监控不知道 REALITY 握手是否被识别、generate_204 是否真穿隧道；代理核心 stats 也不知道 CPU/证书/三网延迟。你的 10 项巡检横跨两层，拆开后各用成熟工具会更省事。

---

## (e) 探活 / 握手 / 隧道质量检测类工具

1. **[kutovoys/xray-checker](https://github.com/kutovoys/xray-checker)**（★953）——最贴合。
   - [官方 Features](https://xray-checker.kutovoy.dev/intro/features/)：支持 VLESS/VMess/Trojan/Shadowsocks/**Hysteria2**、SOCKS/HTTP/HTTPS 正向代理、WireGuard（用户态）；订阅自动更新（base64/JSON/分享链接/JSON 数组/配置目录/balancer 分组）；Prometheus 状态+延迟指标、Pushgateway、公开状态页、REST API/OpenAPI、**面向 Uptime Kuma 等监控系统的端点自动生成**、TTFB 延迟测量、Basic Auth。
   - [官方 Check Methods](https://xray-checker.kutovoy.dev/configuration/check-methods/) 三法：`ip`（默认，比直连与穿代理的出口 IP 是否不同，**能确认代理真的生效/识别透明代理**）、`status`（请求 `PROXY_STATUS_CHECK_URL=http://cp.cloudflare.com/generate_204` 验状态码，最快最省流量）、`download`（下载 ≥51200 字节，验数据传输能力）；三者都以 **TTFB** 计延迟。
   - [官方架构](https://raw.githubusercontent.com/kutovoys/xray-checker/main/docs/src/content/docs/intro/architecture.md)：内嵌 Xray Core 进程 + 本地 SOCKS5 端口（不对外暴露）、Subscription Manager / Proxy Checker / Metrics System / Web Server；本地 SOCKS5 端口只监听本机。
   - **与现状关系**：**几乎完全重复你的 watchdog 10 项中的「真实隧道访问 google/generate_204」**，但多了订阅发现、状态页、Prometheus、Pushgateway、per-proxy 稳定 ID；建议把它当指标/接口设计参考，或直接作为独立探针接入你的告警。
2. **[batonogov/xray-health-exporter](https://github.com/batonogov/xray-health-exporter)**（★8）——[README](https://raw.githubusercontent.com/batonogov/xray-health-exporter/main/README.md)：支持 `vless://...&security=reality&pbk=...&sni=google.com` 形式的 REALITY 隧道与 XHTTP/gRPC/WS/HTTPUpgrade/mKCP；`http`/`ip`/`download` 三法，默认 `check_url: https://www.google.com`，TTFB 直方图、HTTP 状态码、分类错误计数、失败退避（`max_backoff` 5m、`backoff_multiplier` 2.0）、`RUN_ONCE` 模式（供 CI/脚本，退出码 0/1）、现成告警规则（`XrayTunnelDown`、`XrayHighLatency`、`XrayNoRecentCheck`）。**与现状关系**：「失败退避 + 最近成功时间 + 退出码」是自愈脚本很值得抄的三点。
3. **[prometheus/blackbox_exporter](https://github.com/prometheus/blackbox_exporter)**（★5,983）——[README](https://raw.githubusercontent.com/prometheus/blackbox_exporter/master/README.md)：HTTP/HTTPS/DNS/TCP/ICMP/gRPC 黑盒探测，`/probe?target=&module=` 返回 `probe_success` 与各阶段耗时（`probe_duration_seconds`、DNS/connect/TLS/首字节分段时序），支持 `hostname` 参数设 Host 头与 **TLS SNI**、TLS/Basic Auth 保护端点。**与现状关系**：**重复**：你的「端口探活 + TLS 握手」可以交给它；但它无法验证「隧道内能否访问外网」，所以仍需 (e).1/.2 或你的自写隧道探测。
4. **核心内置的探活/质量探测**：Xray [Observatory / burstObservatory](https://xtls.github.io/en/config/observatory.html)（HTTPing 到 generate_204，结果进 `/debug/vars` 的 `observatory.*.alive/delay`）；mihomo [`/proxies/{name}/delay`](https://wiki.metacubex.one/en/api/)（按 URL 测延迟、`history` 延迟历史、`unified-delay`）；Mistgate [「客户端视角」5 分钟检查 + 23 项 doctor](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md)；3x-ui 的 [tunnel health monitor](https://raw.githubusercontent.com/MHSanaei/3x-ui/main/README.md)。
5. **未验证/空白**：没有找到一个成熟的、专门做「**REALITY 握手特征检测**」并输出指标的独立开源项目；REALITY 的真实隧道检测都由「内嵌 Xray-core 起 SOCKS 入口再发 HTTP 请求」实现（xray-checker、batonogov/xray-health-exporter、Mistgate 均如此）。同理，**抖动（jitter）几乎没有作为一等指标导出**：最接近的是 [nike38rus/3x-ui-exporter](https://raw.githubusercontent.com/nike38rus/3x-ui-exporter/main/README.md) 的 `xui_observatory_outbound_rtt_deviation_seconds` 与 `xui_observatory_outbound_rtt_mean/min/max_seconds`（来自 Xray burstObservatory），以及 [Xray Observatory](https://xtls.github.io/en/config/observatory.html) 的「sampling 最近 N 次探测结果」概念；[clash-exporter](https://raw.githubusercontent.com/zxh326/clash-exporter/main/README.md) 的 dial 耗时直方图也可近似。

---

## 对本插件的启发

### 值得借鉴的数据与模式
1. **优先接核心原生 stats，别再靠日志/外部推断**：
   - Xray 侧开 `stats` + `api` + `policy` + `metrics.listen`，用 [StatsService](https://raw.githubusercontent.com/XTLS/Xray-core/main/app/stats/command/command.proto) 拿 `GetAllOnlineUsers` / `GetStatsOnlineIpList` / `GetUsersStats`（在线 IP 带 `last_seen`、每用户上下行），用 [`/debug/vars`](https://xtls.github.io/en/config/metrics.html) 拿 `stats.*` 与 `observatory.*`；
   - Hysteria2 侧开 [`trafficStats`](https://hysteria.network/docs/advanced/Traffic-Stats-API/)，用 `/traffic`（tx/rx 累计，`?clear=1` 需谨慎）、`/online`（设备数 = 在线客户端）、`/dump/streams`（每流 req_addr/生命周期）。
   - 这两步能把「客户端在线、连接数、流量」从估算变成核心口径，直接喂 `/api/stats` `/api/nodes`。
2. **把 10 项巡检结果变成「指标 + 时间序列」，而不只是布尔**：
   - 抄 [batonogov](https://raw.githubusercontent.com/batonogov/xray-health-exporter/main/README.md) 的 `up` / TTFB `latency_seconds` + histogram / `check_total{result}` / `last_success_timestamp` / `error_total{reason}` / `http_status`；
   - 抄 [xray-checker](https://xray-checker.kutovoy.dev/integrations/metrics/) 的 `stable_id`（节点重排/重启后序列不乱）与 [`/api/v1/status`](https://xray-checker.kutovoy.dev/usage/api-reference/) 的 `total/online/offline/avgLatencyMs`；
   - 抄 [nike38rus/3x-ui-exporter](https://raw.githubusercontent.com/nike38rus/3x-ui-exporter/main/README.md) 的 `rtt_mean/min/max/deviation` 与「失败样本比」→ 这就是用户要的**抖动**；以及 `xui_exporter_scrape_success{source}` 这种**采集器自监控**（哪个数据源挂了要能看出来）。
3. **明确「在线」的可配置定义**：[marzban-exporter](https://raw.githubusercontent.com/kutovoys/marzban-exporter/main/README.md) 用 `INACTIVITY_TIME=2` 分钟；Hysteria2 `/online` 是「设备数」而非活跃连接数——**口径写进文档**，避免 `/api/stats` 里的 online 歧义。
4. **告警与自愈的工程细节**：
   - 连续失败阈值 + 冷却 + 退避：3x-ui `XUI_TUNNEL_HEALTH_FAILURES=3` / `COOLDOWN=5m`、batonogov `max_backoff=5m, backoff_multiplier=2.0`、ServerStatus 每节点每规则独立冷却 + 25 秒离线宽限期 + 证书 7/3/1 天提醒档位；
   - 事件型 webhook + 阈值型告警：Marzban `NOTIFY_REACHED_USAGE_PERCENT=80` / `NOTIFY_DAYS_LEFT=3` / 3 次重试；
   - 探测与抓取解耦：[etnperlong/mihomo-exporter](https://raw.githubusercontent.com/etnperlong/mihomo-exporter/main/README.md) 的「scrape 读缓存快照、不触发探测」，避免拉取频率放大探测流量；Xray [burstObservatory](https://xtls.github.io/en/config/observatory.html) 的随机化探测周期还可降低行为指纹。
5. **现成集成面**：把探活结果映射成 [Uptime Kuma 单节点 HTTP 端点](https://xray-checker.kutovoy.dev/integrations/uptime-kuma/)（200/503）或 [Pushgateway](https://xray-checker.kutovoy.dev/integrations/prometheus/)，即可复用 90+ 告警通道、状态页、可用率时间线，而不用自己实现 `/api/alerts` 的通道层。
6. **数据模型**：[Mistgate](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md) 的「节点 × 协议」健康矩阵 + 按隧道显示延迟 + 主机 doctor 与客户端探测分层，是双人/多节点场景下最直观的 `/api/nodes` 形态；[cppla/ServerStatus](https://raw.githubusercontent.com/cppla/ServerStatus/main/README.md) 的 `expr` 规则告警则适合把「10 项巡检」升级为用户可配规则。

### 不该重复造的
1. **不要自己再写一套通用主机监控/状态页/通知通道**：Uptime Kuma（95k★）、Nezha、Komari、ServerStatus 已把 CPU/内存/证书/三网延迟/90+ 通知/状态页/历史图表做到极致；插件只需暴露一个符合约定的 health/metrics 端点。
2. **不要自己写 Prometheus exporter 框架与 Grafana 面板**：已有 [xray-exporter](https://github.com/compassvpn/xray-exporter)、[v2ray-exporter](https://github.com/wi1dcard/v2ray-exporter)、[clash-exporter](https://github.com/zxh326/clash-exporter)、[hysteria2-exporter](https://github.com/cadl/hysteria2-exporter)、[marzban-exporter](https://github.com/kutovoys/marzban-exporter) 与 [Grafana 23181/18530/11545](https://grafana.com/grafana/dashboards/23181-compassvpn-dashboard/)；若走 Prometheus 路线，直接输出兼容指标名比自造格式更划算。
3. **不要重新实现「内嵌 Xray-core 起 SOCKS 再发 HTTP」的隧道探测内核**：[xray-checker](https://github.com/kutovoys/xray-checker) 与 [batonogov/xray-health-exporter](https://github.com/batonogov/xray-health-exporter) 已覆盖 REALITY 分享链接、订阅、TTFB、失败退避、Pushgateway。你的 watchdog 若已稳定，保留即可，但**不要再往上加订阅解析/状态页/徽章/模板定制**这些它们已做的事。
4. **不要引入面板全家桶来替代单机双协议节点**：3x-ui / Marzban / Hiddify / Remnawave 都带数据库、用户体系、订阅与多节点管理，对「自己一台机器、两个端口」是数量级更重的依赖；[3x-ui 自己也声明](https://raw.githubusercontent.com/MHSanaei/3x-ui/main/README.md)「intended for personal use only … not in a production environment」。XrayR 已废弃、V2bX 已归档，更不要引入。
5. **别把「在线连接数」当成单一数字**：Hysteria2 `/online`、Xray `GetStatsOnlineIpList`、mihomo `/connections`、[compassvpn 的 access-log `xray_total_connections`](https://raw.githubusercontent.com/compassvpn/xray-exporter/main/README.md)（README 明确「每条 access log 行是一次连接打开，不是一条打开的连接」）口径都不同；先定口径再画曲线，否则时间线不可比。
6. **高基数标签要克制**：[clash-exporter README](https://raw.githubusercontent.com/zxh326/clash-exporter/main/README.md) 明确警告按 destination 采集会撑爆 Prometheus 内存，[cadl/hysteria2-exporter](https://raw.githubusercontent.com/cadl/hysteria2-exporter/main/README.md) 把 stream 级指标默认关闭并给 TTL，[compassvpn](https://raw.githubusercontent.com/compassvpn/xray-exporter/main/README.md) 把 per-user 流量设为 opt-in。插件若输出时间序列，默认只保留「节点/协议/方向/结果」这类低基数维度。

### 一个务实的分层建议（基于以上一手源）
- **数据源层**：Xray `stats/api/metrics/observatory` + Hysteria2 `trafficStats`（权威流量/在线/RTT）。
- **探测层**：现有 watchdog 保留「真实隧道 generate_204」，但结果按 xray-checker/batonogov 的指标形状落盘；TLS 握手/端口类交给 blackbox_exporter 或 Uptime Kuma TCP/证书监控。
- **存储/展示层**：轻量本地视图继续用 Python 面板；需要可用率时间线时把指标推给 Prometheus/Pushgateway 或复用现成 Grafana 面板。
- **告警/自愈层**：node_guard 保留秒级自愈；告警通道与状态页复用 Uptime Kuma / Telegram 类通道，并补上冷却、退避、失败原因分类。

---

## 未验证项与局限（诚实标注）

- **Remnawave** 的具体观测字段与 Prometheus 能力：官方 README 与 [docs.rw](https://docs.rw/) 首页未列，仅有 [Mistgate 对比表](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md) 的第三方说法 → **未验证**。
- **sing-box Clash API / V2Ray API** 的逐端点细节：官方文档页正文在抓取时被导航栏截断，只核到字段清单（`external_controller`/`secret`/`default_mode` 与 `stats.{enabled,inbounds,outbounds,users}`）→ **部分未验证**；端点语义以 [mihomo 官方 API 文档](https://wiki.metacubex.one/en/api/) 作同构参考，未声称二者完全等价。
- **Hysteria2 `trafficStats` 配置字段**：端点来自 [官方文档](https://hysteria.network/docs/advanced/Traffic-Stats-API/)；`trafficStats: {listen, secret}` 的写法来自 [cadl/hysteria2-exporter README](https://raw.githubusercontent.com/cadl/hysteria2-exporter/main/README.md)（第三方），官方 Full Server Config 正文抓取被截断 → **部分未验证**。
- **MetaCubeX/mihomo 的 star 数归属**：GitHub API `description`、官方仓库 README 与 [mihomo 官方文档站](https://wiki.metacubex.one/config/general/) 指向的仓库内容不一致（星穹铁道 Python 数据模型 vs Clash 内核文档），36,407 这个数字**不作为可信结论**。
- **xray-checker 的 Grafana 面板**：官方文档站标为 WIP → **未验证可用**。
- **Mistgate 的「23 项 doctor 检查」「5 分钟客户端视角探测」**：来自其[官方 README](https://raw.githubusercontent.com/Mistgate/mistgate/main/README.md) 自述，未逐项核对源码；项目为 beta。
- star 数为 2026-12-07 通过未认证 GitHub `search/repositories` API 取得的快照；`core` API 触发限流，未做二次复核。
- 本报告只做**公开资料调研**，未安装/运行任何项目，未验证任何项目在具体部署环境上的兼容性或性能开销。
