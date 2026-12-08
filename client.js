/**
 * Client composition root — forwarding-node monitoring.
 *
 * Architecture (ports live with their consumer, not with the framework):
 *   token contract  -> --tc-* variables, the only styling dependency of components
 *   skin strategy   -> tcloudSkins service: maps --tc-* onto --dsw-alias-* per scheme
 *   view port       -> tcloudViews service: { id, label, order, component }
 *   composition root-> apply(): provide services, register built-ins, bind slots
 *
 * Data comes from the node dashboard's /api/nodes aggregate endpoint (with a
 * /api/stats + /api/alerts fallback). Host CPU/memory/disk are intentionally
 * out of scope; the point is the forwarded nodes and their lines.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-tcloud-dashboard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-tcloud';
    const PANEL = 'tcloud';
    const API = 'dsh-tcloud/api';
    const LEGACY_API = 'api/dsh-tcloud';

    /* ---------------------------------------------------------------- dictionaries */
    const zh = {
      'panel': '转发节点监控', 'title': '转发节点监控',
      'subtitle': '线路探活 · 连接 · 巡检', 'refresh': '刷新', 'loading': '正在读取节点数据…',
      'auto': '自动刷新', 'updated': '更新于 {time}', 'online': '节点在线', 'offline': '节点离线',
      'connecting': '读取中', 'skin': '皮肤', 'interval': '刷新间隔', 'seconds': '{n} 秒',
      'view.nodes': '节点', 'view.lines': '线路', 'view.alerts': '告警',
      'view.logs': '日志', 'view.settings': '设置',
      'healthy': '巡检健康', 'checks': '巡检项', 'checkedAt': '最近巡检',
      'lines': '转发线路', 'lineOk': '正常', 'lineFail': '异常', 'detail': '检查方式',
      'services': '服务状态', 'nodeConfig': '节点配置', 'noChecks': '未部署 /api/nodes 聚合端点或暂无巡检数据',
      'tcpClients': '当前连接客户端', 'hy2': '近期 Hy2 连接', 'ipClients': '客户端 IP',
      'lineRate': '线路连接速率', 'inbound': '下行 / 入站', 'outbound': '上行 / 出站',
      'traffic': '流量统计', 'today': '今日', 'month': '本月', 'down': '下行', 'up': '上行',
      'alerts': '最近告警', 'noAlerts': '暂无告警', 'alertsReport': '巡检报告',
      'logsTitle': '节点日志', 'logService': '日志来源', 'logLoading': '读取日志…',
      'settingsTitle': '数据源与凭据', 'settingsHint': '密钥写入 DSH 凭据库，不回显；留空表示不修改。',
      'dashUrl': '节点面板地址', 'dashUser': '面板用户名', 'dashPass': '面板密码 / Basic 认证',
      'secretId': '腾讯云 SecretId', 'secretKey': '腾讯云 SecretKey',
      'region': '地域（多个用逗号分隔）', 'instanceIds': '实例 ID 过滤（可选）',
      'save': '保存设置', 'saving': '保存中…', 'saveOk': '设置已保存，正在重新读取…',
      'saveFail': '保存失败：{error}', 'configTitle': '静态配置',
      'configHint': '由插件管理页的 Config schema 提供，安装后无需改代码',
      'sourcesTitle': '数据源状态', 'connected': '已连接', 'disconnected': '未连接',
      'sources': '数据源', 'endpoint': '聚合端点', 'history': '近 30 分钟',
      'noChart': '暂无历史数据', 'renderError': '渲染失败', 'noClients': '暂无活跃客户端',
      'port': '端口', 'protocol': '协议', 'sni': 'SNI', 'flow': 'Flow', 'obfs': '混淆',
      'ipv4': 'IPv4', 'ipv6': 'IPv6', 'listen': '监听',
      'timeline': '24 小时线路健康', 'timelineHint': '近 24 小时 · 每格 1 小时',
      'availability': '可用率', 'downEvents': '异常事件', 'recoveries': '恢复',
      'selfHealed': '自动自愈', 'mttr': '平均恢复', 'lastDown': '最近故障',
      'alertChannels': '告警通道', 'pushesOk': '推送成功', 'pushesFailed': '推送失败',
      'emailsOk': '邮件成功', 'noEvents': '近 24 小时无异常事件',
      'lineHealthy': '正常', 'lineDegraded': '曾异常', 'lineDown': '故障中', 'minutes': '{n} 分',
      'lastSuccess': '最近成功', 'errorReasons': '失败原因', 'channelDetail': '通道明细',
      'definitions': '口径说明', 'healthEndpoint': '健康端点', 'healthHint': '可接 Uptime Kuma 复用状态页与告警通道',
      'stale': '数据可能陈旧', 'channelsOk': '成功', 'channelsFailed': '失败',
      'instantConnections': '瞬时连接数',
    };
    const en = {
      'panel': 'Forwarding Nodes', 'title': 'Forwarding Nodes',
      'subtitle': 'Line probes · connections · inspection', 'refresh': 'Refresh', 'loading': 'Loading node data…',
      'auto': 'Auto refresh', 'updated': 'Updated {time}', 'online': 'Online', 'offline': 'Offline',
      'connecting': 'Connecting', 'skin': 'Skin', 'interval': 'Refresh interval', 'seconds': '{n}s',
      'view.nodes': 'Nodes', 'view.lines': 'Lines', 'view.alerts': 'Alerts',
      'view.logs': 'Logs', 'view.settings': 'Settings',
      'healthy': 'Healthy checks', 'checks': 'Checks', 'checkedAt': 'Last inspection',
      'lines': 'Forwarded lines', 'lineOk': 'OK', 'lineFail': 'FAIL', 'detail': 'Method',
      'services': 'Services', 'nodeConfig': 'Node config', 'noChecks': 'No /api/nodes endpoint or no inspection data yet',
      'tcpClients': 'Connected clients', 'hy2': 'Recent Hy2 connections', 'ipClients': 'Client IP',
      'lineRate': 'Line connection rate', 'inbound': 'Inbound', 'outbound': 'Outbound',
      'traffic': 'Traffic', 'today': 'Today', 'month': 'Month', 'down': 'RX', 'up': 'TX',
      'alerts': 'Recent alerts', 'noAlerts': 'No alerts', 'alertsReport': 'Inspection report',
      'logsTitle': 'Node logs', 'logService': 'Log source', 'logLoading': 'Loading logs…',
      'settingsTitle': 'Sources & credentials', 'settingsHint': 'Secrets go to the DSH credential store and are never echoed; leave blank to keep.',
      'dashUrl': 'Node dashboard URL', 'dashUser': 'Dashboard user', 'dashPass': 'Dashboard password / Basic auth',
      'secretId': 'Tencent Cloud SecretId', 'secretKey': 'Tencent Cloud SecretKey',
      'region': 'Regions (comma separated)', 'instanceIds': 'Instance ID filter (optional)',
      'save': 'Save', 'saving': 'Saving…', 'saveOk': 'Saved, reloading…',
      'saveFail': 'Save failed: {error}', 'configTitle': 'Static configuration',
      'configHint': 'Provided by the Config schema in Plugin Manager; no code edits after install',
      'sourcesTitle': 'Source status', 'connected': 'Connected', 'disconnected': 'Disconnected',
      'sources': 'Sources', 'endpoint': 'Aggregate endpoint', 'history': 'Last 30 minutes',
      'noChart': 'No history yet', 'renderError': 'Render failure', 'noClients': 'No active clients',
      'port': 'Port', 'protocol': 'Protocol', 'sni': 'SNI', 'flow': 'Flow', 'obfs': 'Obfuscation',
      'ipv4': 'IPv4', 'ipv6': 'IPv6', 'listen': 'Listen',
      'timeline': '24-hour line health', 'timelineHint': 'Last 24 hours · 1 hour per cell',
      'availability': 'Availability', 'downEvents': 'Incidents', 'recoveries': 'Recoveries',
      'selfHealed': 'Auto-healed', 'mttr': 'MTTR', 'lastDown': 'Last incident',
      'alertChannels': 'Alert channels', 'pushesOk': 'Pushes OK', 'pushesFailed': 'Push failures',
      'emailsOk': 'Emails OK', 'noEvents': 'No incidents in the last 24 hours',
      'lineHealthy': 'Healthy', 'lineDegraded': 'Recovered', 'lineDown': 'Down', 'minutes': '{n} min',
      'lastSuccess': 'Last success', 'errorReasons': 'Failure reasons', 'channelDetail': 'Channel detail',
      'definitions': 'Definitions', 'healthEndpoint': 'Health endpoint', 'healthHint': 'Uptime Kuma compatible status page & alerts',
      'stale': 'Possibly stale', 'channelsOk': 'OK', 'channelsFailed': 'Failed',
      'instantConnections': 'Instant connections',
    };

    /* ------------------------------------------------------------- theme contract */
    const TOKENS = [
      'bg', 'surface', 'surfaceAlt', 'border', 'borderStrong', 'text', 'muted',
      'accent', 'ok', 'warn', 'danger', 'idle', 'track', 'chartA', 'chartB',
    ];
    const ALIAS = (name) => `var(--dsw-alias-${name})`;
    function skinTokens(dark, surface, surfaceAlt, accentName, borderName) {
      return {
        bg: ALIAS('bg-base'), surface: ALIAS(surface), surfaceAlt: ALIAS(surfaceAlt),
        border: ALIAS(borderName), borderStrong: ALIAS('border-l2'),
        text: ALIAS('label-primary'), muted: ALIAS('label-secondary'), accent: ALIAS(accentName),
        ok: ALIAS('state-success-primary'), warn: ALIAS('state-warn-primary'),
        danger: ALIAS('state-error-primary'), idle: ALIAS('state-idle-primary'),
        track: dark ? ALIAS('bg-layer-2') : ALIAS('bg-layer-1'),
        chartA: ALIAS('state-business-primary'), chartB: ALIAS('state-success-primary'),
      };
    }
    const BUILTIN_SKINS = [
      { id: 'auto', label: () => '跟随主题', radius: 14, gap: 14, shadow: 1,
        tokens: (dark) => skinTokens(dark, 'bg-layer-1', 'bg-layer-2', 'brand-primary', 'border-l1') },
      { id: 'soft', label: () => '柔和', radius: 20, gap: 18, shadow: 2,
        tokens: (dark) => skinTokens(dark, 'bg-overlay', 'bg-layer-2', 'state-business-primary', 'border-l1') },
      { id: 'contrast', label: () => '高对比', radius: 8, gap: 10, shadow: 0,
        tokens: (dark) => skinTokens(dark, 'bg-layer-2', 'bg-overlay', 'brand-primary', 'border-l2') },
      { id: 'minimal', label: () => '极简', radius: 4, gap: 12, shadow: 0,
        tokens: (dark) => skinTokens(dark, 'bg-base', 'bg-layer-1', 'label-primary', 'border-l1') },
    ];
    const BASE_CSS = `
.tc-app{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;padding:26px 30px 40px;background:var(--tc-bg);color:var(--tc-text);font-size:13px;line-height:1.5}
.tc-app *{box-sizing:border-box}
.tc-inner{max-width:var(--tc-maxw);margin:0 auto;container-type:inline-size}
.tc-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.tc-title{font-size:22px;font-weight:650;letter-spacing:-.01em;margin:0 0 4px}
.tc-sub{color:var(--tc-muted);font-size:12px;margin:0}
.tc-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tc-btn{font:inherit;min-height:34px;padding:7px 13px;border-radius:calc(var(--tc-radius) / 2);border:1px solid var(--tc-border);background:var(--tc-surface);color:var(--tc-text);cursor:pointer;transition:border-color .15s}
.tc-btn:hover{border-color:var(--tc-borderStrong)}
.tc-btn-primary{background:var(--tc-accent);border-color:var(--tc-accent);color:var(--tc-bg)}
.tc-select{font:inherit;min-height:34px;padding:7px 10px;border-radius:calc(var(--tc-radius) / 2);border:1px solid var(--tc-border);background:var(--tc-surface);color:var(--tc-text)}
.tc-chip{display:inline-flex;min-height:34px;align-items:center;gap:7px;padding:5px 11px;border-radius:999px;border:1px solid var(--tc-border);background:var(--tc-surface);color:var(--tc-muted);font-size:12px;white-space:nowrap}
.tc-dot{width:7px;height:7px;border-radius:50%;background:var(--tc-idle)}
.tc-dot-on{background:var(--tc-ok)}
.tc-dot-off{background:var(--tc-danger)}
.tc-tabs{display:flex;gap:4px;border-bottom:1px solid var(--tc-border);margin-bottom:20px;overflow-x:auto}
.tc-tab{font:inherit;min-height:44px;padding:10px 15px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--tc-muted);cursor:pointer;white-space:nowrap}
.tc-tab:hover{color:var(--tc-text)}
.tc-tab-active{color:var(--tc-accent);border-bottom-color:var(--tc-accent);font-weight:600}
.tc-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--tc-gap)}
.tc-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--tc-gap)}
.tc-card{border:1px solid var(--tc-border);border-radius:var(--tc-radius);background:var(--tc-surface);padding:16px 18px;box-shadow:0 2px calc(var(--tc-shadow) * 6px) var(--tc-border)}
.tc-card-label{color:var(--tc-muted);font-size:11px;letter-spacing:.02em;margin:0 0 8px;text-transform:uppercase}
.tc-card-value-sm{font-size:17px;letter-spacing:0}
.tc-card-value{font-size:24px;font-weight:620;margin:0;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.tc-card-foot{color:var(--tc-muted);font-size:11px;margin:7px 0 0}
.tc-section{margin:0 0 18px}
.tc-section-head{display:flex;align-items:baseline;gap:10px;margin:0 0 12px}
.tc-section-title{font-size:14px;font-weight:620;margin:0}
.tc-section-hint{color:var(--tc-muted);font-size:11px;margin:0}
.tc-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid var(--tc-border);font-size:12px}
.tc-row:last-child{border-bottom:0}
.tc-row-label{color:var(--tc-muted)}
.tc-row-value{text-align:right;font-variant-numeric:tabular-nums;word-break:break-all}
.tc-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
.tc-small{font-size:11px;color:var(--tc-muted)}
.tc-banner{border:1px solid var(--tc-border);border-left:3px solid var(--tc-warn);border-radius:calc(var(--tc-radius) / 2);background:var(--tc-surfaceAlt);padding:12px 14px;margin-bottom:14px;color:var(--tc-muted)}
.tc-banner-error{border-left-color:var(--tc-danger);color:var(--tc-danger)}
.tc-pill{display:inline-block;padding:2px 9px;border-radius:999px;border:1px solid var(--tc-borderStrong);font-size:11px;margin-right:6px}
.tc-pill-ok{color:var(--tc-ok);border-color:var(--tc-ok)}
.tc-pill-bad{color:var(--tc-danger);border-color:var(--tc-danger)}
.tc-chart{display:block;width:100%;margin:10px 0 2px}
.tc-legend{display:flex;gap:16px;color:var(--tc-muted);font-size:11px;margin-top:6px}
.tc-legend i{display:inline-block;width:14px;height:2px;vertical-align:middle;margin-right:5px;background:var(--tc-chartA)}
.tc-legend i.tc-legend-b{background:var(--tc-chartB)}
.tc-hero{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:var(--tc-gap);margin-bottom:22px}
.tc-hero .tc-card{border-top:2px solid var(--tc-accent)}
.tc-line{border-left:3px solid var(--tc-ok)}
.tc-line-bad{border-left-color:var(--tc-danger)}
.tc-tl-summary{display:flex;gap:14px;flex-wrap:wrap;color:var(--tc-muted);font-size:11px;margin:0 0 12px}
.tc-tl-row{display:grid;grid-template-columns:minmax(120px,1.1fr) 74px minmax(0,2fr);align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--tc-border)}
.tc-tl-row:last-child{border-bottom:0}
.tc-tl-name{font-size:12px;font-weight:600;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tc-tl-rate{font-variant-numeric:tabular-nums;font-size:13px;text-align:right;color:var(--tc-text)}
.tc-tl-cells{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:2px;height:18px}
.tc-tl-cell{border-radius:2px;background:var(--tc-ok);opacity:.85;min-width:0}
.tc-tl-cell-down{background:var(--tc-danger)}
.tc-tl-cell-warn{background:var(--tc-warn)}
.tc-tl-meta{grid-column:1 / -1;color:var(--tc-muted);font-size:11px;display:flex;gap:14px;flex-wrap:wrap}
.tc-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:14px}
.tc-field{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--tc-muted)}
.tc-input{font:inherit;padding:9px 11px;border-radius:calc(var(--tc-radius) / 2);border:1px solid var(--tc-border);background:var(--tc-bg);color:var(--tc-text)}
.tc-input:focus{outline:none;border-color:var(--tc-accent)}
@container (max-width:1100px){
  .tc-hero{grid-template-columns:repeat(3,minmax(0,1fr))}
  .tc-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:900px){
  .tc-head{flex-direction:column;align-items:flex-start}
  .tc-actions{width:100%}
  .tc-tabs{overflow:visible}
  .tc-tab{flex:1;min-width:0;text-align:center;padding:10px 8px}
  .tc-hero,.tc-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tc-two{grid-template-columns:minmax(0,1fr)}
}
@container (max-width:600px){
  .tc-hero,.tc-grid{grid-template-columns:minmax(0,1fr)}
  .tc-tl-row{grid-template-columns:minmax(0,1fr) 62px;gap:8px}
  .tc-tl-cells{grid-column:1 / -1;height:14px}
  .tc-tl-meta{grid-column:1 / -1}
  .tc-select{flex:1 1 120px}
  .tc-card-value{font-size:21px}
}
.tc-pre{white-space:pre-wrap;font-size:11px;color:var(--tc-muted);max-height:420px;overflow:auto;margin:8px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
`;
    function skinCss(skin, dark) {
      const tokens = skin.tokens(dark);
      const vars = TOKENS.map((name) => `--tc-${name}:${tokens[name] || ALIAS('label-primary')}`).join(';');
      return `.tc-app{${vars};--tc-radius:${skin.radius}px;--tc-gap:${skin.gap}px;--tc-shadow:${skin.shadow};--tc-maxw:1360px}${BASE_CSS}`;
    }

    /* ------------------------------------------------------------- registries */
    function createRegistry() {
      const items = new Map();
      const listeners = new Set();
      let version = 0;
      const notify = () => { version += 1; for (const fn of listeners) fn(); };
      return {
        register(item) {
          if (!item || typeof item.id !== 'string') throw new Error('a registry entry needs an id');
          if (items.has(item.id)) throw new Error(`duplicate id "${item.id}"`);
          items.set(item.id, item);
          notify();
          return () => { if (items.delete(item.id)) notify(); };
        },
        list() { return [...items.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); },
        get(id) { return items.get(id); },
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        getSnapshot() { return version; },
      };
    }

    /* ------------------------------------------------------------- formatting */
    const apiPath = (path) => new URL(path.replace(/^\/+/, ''), document.baseURI).pathname;
    const alternate = (path) => path.startsWith(API) ? LEGACY_API + path.slice(API.length)
      : path.startsWith(LEGACY_API) ? API + path.slice(LEGACY_API.length) : null;
    /** Read text first: a plain-text 404 must never surface as a JSON syntax error. */
    async function readJson(path, options) {
      const res = await fetch(apiPath(path), options);
      const text = await res.text();
      let body;
      try { body = JSON.parse(text); }
      catch { return { ok: false, status: res.status, error: `HTTP ${res.status}: ${text.slice(0, 120) || '(empty)'}` }; }
      return { ok: res.ok, status: res.status, body };
    }
    /** Host/browser halves can be different generations during HMR. */
    async function withFallback(path, options) {
      const first = await readJson(path, options);
      const alt = alternate(path);
      if (first.ok && first.body) return first;
      if (alt) {
        const second = await readJson(alt, options);
        if (second.ok && second.body) return second;
      }
      return first;
    }
    async function fetchJson(path) {
      const r = await withFallback(path, { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok || !r.body) throw new Error(r.error || `HTTP ${r.status}`);
      return r.body;
    }
    /** Accept the pre-registry snapshot shape from an older Host generation. */
    function normalizeState(body) {
      if (Array.isArray(body?.sources)) return body;
      const n = body?.node || {};
      const s = n.data || {};
      return {
        ok: body?.ok !== false,
        ts: body?.ts || Date.now(),
        config: body?.config || {},
        settings: body?.settings || {},
        sources: [{
          id: 'node', label: '转发节点', kind: 'node',
          ok: Boolean(n.connected), error: n.error || null,
          data: {
            configured: Boolean(n.configured), connected: Boolean(n.connected), endpoint: '/api/stats',
            nodes: {
              ts: s.ts, checked_at: 0, checks: [], healthy: 0, total: 0,
              nodes: s.nodes || {}, services: s.services || {}, tcp_clients: s.tcp_clients || [],
              hy2_recent: s.hy2_recent || 0, rx_bps: s.rx_bps || 0, tx_bps: s.tx_bps || 0,
              history: s.history || [], traffic: s.traffic || {},
              alerts: n.alerts || [], report: s.report || '',
            },
          },
        }],
      };
    }
    const num = (v, digits = 1) => typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : null;
    const fmtRate = (bps) => typeof bps === 'number' && Number.isFinite(bps)
      ? (bps * 8 / 1e6 >= 1 ? `${(bps * 8 / 1e6).toFixed(2)} Mbps` : `${(bps * 8 / 1e3).toFixed(1)} Kbps`) : '—';
    const fmtBytes = (bps) => typeof bps === 'number' && Number.isFinite(bps)
      ? (bps >= 1048576 ? `${(bps / 1048576).toFixed(2)} MB/s` : `${(bps / 1024).toFixed(1)} KB/s`) : '—';
    const asDate = (ts) => new Date(typeof ts === 'number' && ts < 1e11 ? ts * 1000 : ts);
    const timeText = (ts) => ts ? asDate(ts).toLocaleString() : '—';
    const clockText = (ts) => ts ? asDate(ts).toLocaleTimeString() : '—';
    const dateText = (ts) => ts ? asDate(ts).toLocaleDateString() : '—';

    /* ------------------------------------------------------------- primitives */
    function Card(props) { return h('div', { className: `tc-card${props.className ? ' ' + props.className : ''}` }, props.children); }
    function Section(props) {
      return h('section', { className: 'tc-section' },
        h('div', { className: 'tc-section-head' },
          h('h2', { className: 'tc-section-title' }, props.title),
          props.hint ? h('p', { className: 'tc-section-hint' }, props.hint) : null),
        props.children);
    }
    function Row(props) {
      return h('div', { className: 'tc-row' },
        h('span', { className: 'tc-row-label' }, props.label),
        h('span', { className: 'tc-row-value tc-mono' }, props.value == null || props.value === '' ? '—' : String(props.value)));
    }
    function Metric(props) {
      return h(Card, null,
        h('p', { className: 'tc-card-label' }, props.label),
        h('p', { className: props.small ? 'tc-card-value tc-card-value-sm' : 'tc-card-value' }, props.value == null ? '—' : props.value),
        props.foot ? h('p', { className: 'tc-card-foot' }, props.foot) : null);
    }
    function Sparkline(props) {
      const width = 300;
      const height = props.height || 64;
      const series = (props.series || []).filter((s) => Array.isArray(s.values) && s.values.length > 1);
      if (series.length === 0) return h('p', { className: 'tc-small' }, props.fallback || '—');
      let max = 1;
      for (const s of series) for (const v of s.values) max = Math.max(max, Number(v) || 0);
      return h('svg', { className: 'tc-chart', viewBox: `0 0 ${width} ${height}`, height, preserveAspectRatio: 'none', role: 'img', 'aria-label': props.label || '数据趋势折线图' },
        series.map((s, index) => {
          const points = s.values.map((v, i) =>
            `${(i / (s.values.length - 1) * width).toFixed(1)},${(height - 3 - (Number(v) || 0) / max * (height - 6)).toFixed(1)}`).join(' ');
          return h('polyline', {
            key: index, points, fill: 'none', stroke: index === 0 ? 'var(--tc-chartA)' : 'var(--tc-chartB)',
            strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round',
            ...(index > 0 ? { strokeDasharray: '4 3' } : {}),
          });
        }));
    }
    function Legend(props) {
      return h('div', { className: 'tc-legend' },
        h('span', null, h('i', null), props.a),
        props.b ? h('span', null, h('i', { className: 'tc-legend-b' }), props.b) : null);
    }
    function Pill(props) {
      return h('span', { className: `tc-pill ${props.ok ? 'tc-pill-ok' : 'tc-pill-bad'}` }, props.children);
    }

    /** Signature element: the four forwarded lines over the last 24 hours. */
    function LineTimeline({ model, t }) {
      const a = model.availability || {};
      const rows = Array.isArray(a.lines) ? a.lines : [];
      if (rows.length === 0) return null;
      const sum = a.summary || {};
      const statusText = (status) => status === 'down' ? t('lineDown')
        : status === 'degraded' ? t('lineDegraded') : t('lineHealthy');
      return h(Section, { title: t('timeline'), hint: t('timelineHint') },
        h(Card, null,
          h('div', { className: 'tc-tl-summary' },
            h('span', null, `${t('downEvents')} ${sum.down_events ?? 0}`),
            h('span', null, `${t('recoveries')} ${sum.recoveries ?? 0}`),
            h('span', null, `${t('selfHealed')} ${sum.self_healed ?? 0}`),
            h('span', null, `${t('alertChannels')} ${sum.pushes_ok ?? 0}/${(sum.pushes_ok ?? 0) + (sum.pushes_failed ?? 0)}`),
            sum.last_success ? h('span', null, `${t('lastSuccess')} ${timeText(sum.last_success)}`) : null,
            (sum.down_events || 0) === 0 ? h('span', null, t('noEvents')) : null),
          rows.map((line) => {
            const hours = Array.isArray(line.hours) ? line.hours : [];
            return h('div', { className: 'tc-tl-row', key: line.stable_id || line.name },
              h('div', { className: 'tc-tl-name' }, line.name,
                h(Pill, { ok: line.status !== 'down' }, statusText(line.status))),
              h('div', { className: 'tc-tl-rate' }, `${line.availability ?? 100}%`),
              h('div', {
                className: 'tc-tl-cells', role: 'img',
                'aria-label': `${line.stable_id || line.name} ${t('availability')} ${line.availability ?? 100}%`,
              }, hours.map((mark, i) => h('span', {
                key: i, className: `tc-tl-cell${mark === 'down' ? ' tc-tl-cell-down' : mark === 'warn' ? ' tc-tl-cell-warn' : ''}`,
                title: `${i}h ${mark}`,
              }))),
              h('div', { className: 'tc-tl-meta' },
                h('span', null, `${t('lastDown')} ${line.last_down || '—'}`),
                h('span', null, `${t('mttr')} ${line.mttr_seconds ? t('minutes', { n: Math.round(line.mttr_seconds / 60) }) : '—'}`)));
          })));
    }

    /* ------------------------------------------------------------- view model */
    const LINE_NAMES = ['Reality-v4握手', 'Reality-v6握手', 'Hy2-v4隧道', 'Hy2-v6隧道'];
    function makeModel(state) {
      const sources = Array.isArray(state?.sources) ? state.sources : [];
      const nodeSource = sources.find((s) => s.id === 'node');
      const data = nodeSource?.data?.nodes || {};
      const checks = Array.isArray(data.checks) ? data.checks : [];
      const lines = LINE_NAMES.map((name) => checks.find((c) => c.name === name) || { name, ok: null, detail: '' });
      return {
        state, sources,
        config: state?.config || {}, settings: state?.settings || {},
        nodeSource, data, checks, lines,
        healthy: data.healthy ?? 0, total: data.total ?? 0,
        services: data.services || {}, nodesConfig: data.nodes || {},
        clients: Array.isArray(data.tcp_clients) ? data.tcp_clients : [],
        alerts: Array.isArray(data.alerts) ? data.alerts : [],
        report: typeof data.report === 'string' ? data.report : '',
        history: Array.isArray(data.history) ? data.history : [],
        traffic: data.traffic || {},
        endpoint: nodeSource?.data?.endpoint || '',
        availability: data.availability || { lines: [], summary: {}, window_hours: 24 },
        ts: data.ts || 0, checkedAt: data.checked_at || 0,
      };
    }

    /* ------------------------------------------------------------- views */
    function NodesView({ model, t }) {
      const reality = model.nodesConfig.reality || {};
      const hy2 = model.nodesConfig.hy2 || {};
      return h('div', null,
        h('div', { className: 'tc-hero' },
          h(Metric, { label: t('healthy'), value: `${model.healthy} / ${model.total || '—'}`, foot: `${t('checks')} · ${t('endpoint')} ${model.endpoint || '—'}` }),
          h(Metric, { label: t('tcpClients'), value: String(model.clients.reduce((s, c) => s + (c.count || 0), 0)), foot: t('instantConnections') }),
          h(Metric, { label: t('outbound'), value: fmtRate(model.data.tx_bps), foot: fmtBytes(model.data.tx_bps) }),
          h(Metric, { label: t('inbound'), value: fmtRate(model.data.rx_bps), foot: fmtBytes(model.data.rx_bps) }),
          h(Metric, { label: t('hy2'), value: model.data.hy2_recent == null ? '—' : String(model.data.hy2_recent) }),
          h(Metric, { label: t('checkedAt'), value: clockText(model.checkedAt), foot: dateText(model.checkedAt), small: true })),
        h(LineTimeline, { model, t }),
        h(Section, { title: t('lines'), hint: `${t('checks')} ${model.checks.length}` },
          h('div', { className: 'tc-grid' }, model.lines.map((line) => h(Card, {
            key: line.name, className: `tc-line${line.ok === false ? ' tc-line-bad' : ''}`
          },
            h('div', { className: 'tc-section-head' },
              h('h3', { className: 'tc-section-title' }, line.name),
              h(Pill, { ok: line.ok !== false }, line.ok === null ? '—' : (line.ok ? t('lineOk') : t('lineFail')))),
            h('p', { className: 'tc-small' }, line.detail || '—'))))),
        h('div', { className: 'tc-two' },
          h(Section, { title: t('checks'), hint: `${model.healthy} / ${model.total}` },
            h(Card, null, model.checks.length
              ? model.checks.map((c) => h('div', { className: 'tc-row', key: c.name },
                h('span', { className: 'tc-row-label' }, c.name),
                h(Pill, { ok: c.ok }, c.ok ? t('lineOk') : t('lineFail'))))
              : h('p', { className: 'tc-small' }, t('noChecks')))),
          h('div', null,
            h(Section, { title: t('services') },
              h(Card, null, Object.entries(model.services).map(([name, status]) => h('div', { className: 'tc-row', key: name },
                h('span', { className: 'tc-row-label' }, name),
                h(Pill, { ok: status === 'active' }, status))))),
            h(Section, { title: t('nodeConfig') },
              h(Card, null,
                h(Row, { label: t('protocol'), value: reality.protocol || '—' }),
                h(Row, { label: t('port'), value: reality.port || '—' }),
                h(Row, { label: t('sni'), value: reality.sni || '—' }),
                h(Row, { label: t('flow'), value: reality.flow || '—' }),
                h(Row, { label: t('ipv4'), value: reality.ipv4 || '—' }),
                h(Row, { label: t('ipv6'), value: reality.ipv6 || '—' }),
                h(Row, { label: `Hy2 ${t('listen')}`, value: hy2.listen || '—' }),
                h(Row, { label: `Hy2 ${t('obfs')}`, value: hy2.obfs || '—' }))))));
    }

    function LinesView({ model, t }) {
      const traffic = model.traffic || {};
      return h('div', null,
        h('div', { className: 'tc-hero' },
          h(Metric, { label: t('outbound'), value: fmtRate(model.data.tx_bps), foot: fmtBytes(model.data.tx_bps) }),
          h(Metric, { label: t('inbound'), value: fmtRate(model.data.rx_bps), foot: fmtBytes(model.data.rx_bps) }),
          h(Metric, { label: t('tcpClients'), value: String(model.clients.reduce((s, c) => s + (c.count || 0), 0)), foot: t('instantConnections') }),
          h(Metric, { label: t('hy2'), value: model.data.hy2_recent == null ? '—' : String(model.data.hy2_recent) })),
        h(Section, { title: t('lineRate'), hint: t('history') },
          h(Card, null,
            h(Sparkline, { series: [{ values: model.history.map((p) => p[0]) }, { values: model.history.map((p) => p[1]) }], height: 140, fallback: t('noChart') }),
            h(Legend, { a: t('inbound'), b: t('outbound') }))),
        h('div', { className: 'tc-two' },
          h(Card, null,
            h('p', { className: 'tc-card-label' }, t('tcpClients')),
            model.clients.length
              ? model.clients.map((c) => h(Row, { key: `${c.ip}-${c.family}`, label: `${c.ip} (${c.family})`, value: c.count }))
              : h('p', { className: 'tc-small' }, t('noClients'))),
          h(Card, null,
            h('p', { className: 'tc-card-label' }, t('traffic')),
            h(Row, { label: `${t('today')} ${t('down')}`, value: `${num(traffic.today_rx, 2)} GB` }),
            h(Row, { label: `${t('today')} ${t('up')}`, value: `${num(traffic.today_tx, 2)} GB` }),
            h(Row, { label: `${t('month')} ${t('down')}`, value: `${num(traffic.month_rx, 2)} GB` }),
            h(Row, { label: `${t('month')} ${t('up')}`, value: `${num(traffic.month_tx, 2)} GB` }))));
    }

    function AlertsView({ model, t }) {
      const a = model.availability || {};
      const sum = a.summary || {};
      const channels = sum.channels || {};
      const defs = a.definitions || {};
      return h('div', { className: 'tc-two' },
        h(Card, null,
          h('p', { className: 'tc-card-label' }, t('alerts')),
          model.alerts.length
            ? model.alerts.slice(0, 20).map((x, i) => h(Row, { key: i, label: x.ts || `#${i + 1}`, value: x.detail || x.items?.join(', ') || x.kind || '—' }))
            : h('p', { className: 'tc-small' }, t('noAlerts'))),
        h(Card, null,
          h('p', { className: 'tc-card-label' }, t('channelDetail')),
          Object.keys(channels).length
            ? Object.entries(channels).map(([name, v]) => h('div', { className: 'tc-row', key: name },
              h('span', { className: 'tc-row-label' }, name),
              h('span', null,
                h(Pill, { ok: true }, `${t('channelsOk')} ${v.ok}`),
                h(Pill, { ok: !v.failed }, `${t('channelsFailed')} ${v.failed}`))))
            : h('p', { className: 'tc-small' }, t('noAlerts')),
          h('p', { className: 'tc-card-label', style: { marginTop: 16 } }, t('errorReasons')),
          (sum.error_reasons || []).length
            ? sum.error_reasons.map((r, i) => h(Row, { key: i, label: r.reason, value: r.count }))
            : h('p', { className: 'tc-small' }, t('noAlerts'))),
        h(Card, null,
          h('p', { className: 'tc-card-label' }, t('alertsReport')),
          h('pre', { className: 'tc-pre' }, model.report || t('noAlerts'))),
        h(Card, null,
          h('p', { className: 'tc-card-label' }, t('definitions')),
          Object.keys(defs).length
            ? Object.entries(defs).map(([k, v]) => h(Row, { key: k, label: k, value: v }))
            : h('p', { className: 'tc-small' }, t('noAlerts'))));
    }

    function LogsView({ t }) {
      const [svc, setSvc] = React.useState('xray');
      const [text, setText] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      React.useEffect(() => {
        let alive = true;
        setBusy(true);
        fetchJson(`${API}/logs?svc=${svc}`)
          .then((body) => { if (alive) setText(body.ok ? body.text : (body.error || '—')); })
          .catch((e) => { if (alive) setText(e.message); })
          .finally(() => { if (alive) setBusy(false); });
        return () => { alive = false; };
      }, [svc]);
      return h('div', null,
        h(Section, { title: t('logsTitle'), hint: t('logService') },
          h('div', { className: 'tc-actions', style: { marginBottom: 12 } },
            ['xray', 'access', 'hy2'].map((name) => h('button', {
              key: name, type: 'button',
              className: `tc-btn${svc === name ? ' tc-btn-primary' : ''}`,
              onClick: () => setSvc(name),
            }, name))),
          h(Card, null,
            h('pre', { className: 'tc-pre' }, busy ? t('logLoading') : (text || t('noAlerts'))))));
    }

    function SettingsView({ model, t, onSaved }) {
      const settings = model.settings || {};
      const [form, setForm] = React.useState({
        dashUrl: settings.dashUrl || '', dashUser: settings.dashUser || '', dashPass: '',
        secretId: '', secretKey: '', region: settings.region || '', instanceIds: settings.instanceIds || '',
      });
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState('');
      const fields = [
        ['dashUrl', t('dashUrl'), 'text'], ['dashUser', t('dashUser'), 'text'],
        ['dashPass', t('dashPass'), 'password'], ['secretId', t('secretId'), 'password'],
        ['secretKey', t('secretKey'), 'password'], ['region', t('region'), 'text'],
        ['instanceIds', t('instanceIds'), 'text'],
      ];
      const save = async () => {
        setBusy(true); setNote('');
        try {
          const r = await withFallback(`${API}/settings`, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify(form),
          });
          const body = r.body || {};
          if (!r.ok || !body.ok) throw new Error(body.error || (body.notes || []).join('; ') || r.error || `HTTP ${r.status}`);
          setNote(t('saveOk'));
          setForm((prev) => ({ ...prev, dashPass: '', secretId: '', secretKey: '' }));
          await onSaved();
        } catch (error) { setNote(t('saveFail', { error: error.message })); }
        finally { setBusy(false); }
      };
      const config = model.config || {};
      const stale = model.ts > 0 && Date.now() / 1000 - model.ts > Math.max(60, (config.refreshSec || 15) * 4);
      const children = [
        h(Section, { key: 'credentials', title: t('settingsTitle'), hint: t('settingsHint') },
          h(Card, null,
            h('div', { className: 'tc-form' }, fields.map(([key, label, type]) => h('label', { className: 'tc-field', key },
              label,
              h('input', {
                className: 'tc-input', type, value: form[key], autoComplete: 'off',
                placeholder: (key === 'dashPass' || key === 'secretId' || key === 'secretKey')
                  && settings[`has${key[0].toUpperCase()}${key.slice(1)}`] ? '••••••••' : '',
                onChange: (event) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
              })))),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 } },
              h('button', { className: 'tc-btn tc-btn-primary', type: 'button', disabled: busy, onClick: save }, busy ? t('saving') : t('save')),
              note ? h('span', { className: 'tc-small' }, note) : null))),
        h('div', { key: 'details', className: 'tc-two' },
          h(Section, { title: t('configTitle'), hint: t('configHint') },
            h(Card, null, [
              h(Row, { key: 'skin', label: t('skin'), value: config.skin || 'auto' }),
              h(Row, { key: 'sec', label: t('interval'), value: `${config.refreshSec ?? 15}s` }),
              h(Row, { key: 'region', label: t('region'), value: config.region || 'ap-hongkong' }),
              h(Row, { key: 'node', label: 'Node', value: String(config.enableNodeDashboard !== false) }),
              h(Row, { key: 'cvm', label: 'CVM', value: String(config.enableCvm !== false) }),
              h(Row, { key: 'lh', label: 'Lighthouse', value: String(config.enableLighthouse !== false) }),
            ])),
          h(Section, { title: t('sourcesTitle'), hint: `${t('sources')} ${model.sources.length}` },
            h(Card, null,
              stale ? h('div', { className: 'tc-banner tc-banner-error' }, t('stale')) : null,
              model.sources.map((s) => h('div', { className: 'tc-row', key: s.id },
                h('span', { className: 'tc-row-label' }, s.label || s.id),
                h(Pill, { ok: s.ok && !s.error }, s.error || (s.ok ? t('connected') : t('disconnected'))))))),
          h(Section, { title: t('healthEndpoint'), hint: t('healthHint') },
            h(Card, null,
              h(Row, { label: 'GET', value: `${model.settings?.dashUrl || ''}/api/nodes/health` }),
              h('p', { className: 'tc-small' }, '200 / 503 · Basic Auth')))),
      ];
      return h('div', null, children);
    }

    const BUILTIN_VIEWS = [
      { id: 'nodes', order: 0, label: 'view.nodes', component: NodesView },
      { id: 'lines', order: 10, label: 'view.lines', component: LinesView },
      { id: 'alerts', order: 20, label: 'view.alerts', component: AlertsView },
      { id: 'logs', order: 30, label: 'view.logs', component: LogsView },
      { id: 'settings', order: 40, label: 'view.settings', component: SettingsView },
    ];

    /* ------------------------------------------------------------- shell */
    function useRegistry(registry) {
      const [, force] = React.useState(0);
      React.useEffect(() => registry.subscribe(() => force((v) => v + 1)), [registry]);
      return registry.list();
    }
    function ErrorBoundary(props) {
      return h(ErrorBoundaryClass, { t: props.t }, props.children);
    }
    class ErrorBoundaryClass extends React.Component {
      constructor(props) { super(props); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      componentDidCatch(error, info) { console.error('[dsh-tcloud] render crash', error, info); }
      render() {
        if (this.state.error) {
          return h('div', { className: 'tc-app' },
            h('style', null, BASE_CSS),
            h('h1', { className: 'tc-title' }, '转发节点监控'),
            h('div', { className: 'tc-banner tc-banner-error' }, `${this.props.t('renderError')}：${this.state.error?.message || String(this.state.error)}`));
        }
        return this.props.children;
      }
    }

    function Dashboard(props) {
      const { t, views, skins } = props;
      const [state, setState] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [active, setActive] = React.useState('nodes');
      const [auto, setAuto] = React.useState(true);
      const [intervalSec, setIntervalSec] = React.useState(props.config?.refreshSec || 15);
      const [skinId, setSkinId] = React.useState(props.config?.skin || 'auto');
      const viewList = useRegistry(views);
      const skinList = React.useMemo ? React.useMemo(() => skins.list(), [skins]) : skins.list();

      React.useEffect(() => {
        let alive = true;
        const load = async (force) => {
          try {
            const body = await fetchJson(`${API}/state${force ? '?force=1' : ''}`);
            if (!alive) return;
            setState(normalizeState(body));
            setError(body.ok === false ? body.error || '' : '');
          } catch (e) { if (alive) setError(e.message); }
          finally { if (alive) setLoading(false); }
        };
        load(false);
        return () => { alive = false; };
      }, []);
      React.useEffect(() => {
        if (!state?.config) return;
        setIntervalSec(state.config.refreshSec || 15);
        setSkinId(state.config.skin || 'auto');
      }, [state?.config?.refreshSec, state?.config?.skin]);
      React.useEffect(() => {
        if (!auto) return undefined;
        const id = setInterval(async () => {
          try {
            setState(normalizeState(await fetchJson(`${API}/state`)));
          } catch { /* keep last good snapshot */ }
        }, Math.max(5, intervalSec) * 1000);
        return () => clearInterval(id);
      }, [auto, intervalSec]);

      const model = makeModel(state);
      const nodeOk = Boolean(model.nodeSource?.ok && model.data && Object.keys(model.data).length);
      const statusText = nodeOk ? t('online')
        : (model.nodeSource?.error || error || (loading && !state ? t('connecting') : t('offline')));
      const selected = views.get(active) || viewList[0];
      const skin = skins.get(skinId) || skins.get('auto') || skinList[0];
      const css = skin ? skinCss(skin, props.getDark ? props.getDark() : false) : BASE_CSS;
      const ViewComponent = selected?.component;

      return h('div', { className: 'tc-app', 'data-tc-skin': skinId },
        h('style', null, css),
        h(ErrorBoundary, { t },
          h('div', { className: 'tc-inner' },
          h('div', { className: 'tc-head' },
            h('div', null,
              h('h1', { className: 'tc-title' }, t('title')),
              h('p', { className: 'tc-sub' }, `${t('subtitle')} · ${t('updated', { time: timeText(model.ts || (state?.ts || 0) / 1000) })}`)),
            h('div', { className: 'tc-actions' },
              h('span', { className: 'tc-chip' },
                h('span', { className: `tc-dot ${nodeOk ? 'tc-dot-on' : 'tc-dot-off'}` }), statusText),
              h('select', { className: 'tc-select', value: skinId, 'aria-label': t('skin'), onChange: (e) => setSkinId(e.target.value) },
                skinList.map((s) => h('option', { key: s.id, value: s.id }, s.label ? s.label() : s.id))),
              h('select', { className: 'tc-select', value: intervalSec, 'aria-label': t('interval'), onChange: (e) => setIntervalSec(Number(e.target.value)) },
                [10, 15, 30, 60].map((n) => h('option', { key: n, value: n }, t('seconds', { n })))),
              h('label', { className: 'tc-chip' },
                h('input', { type: 'checkbox', checked: auto, onChange: (e) => setAuto(e.target.checked) }), t('auto')),
              h('button', { className: 'tc-btn tc-btn-primary', type: 'button', onClick: () => { setLoading(true); fetchJson(`${API}/state?force=1`).then(normalizeState).then(setState).catch((e) => setError(e.message)).finally(() => setLoading(false)); } }, t('refresh')))),
          h('div', { className: 'tc-tabs' }, viewList.map((view) => h('button', {
            key: view.id, type: 'button',
            className: `tc-tab${selected?.id === view.id ? ' tc-tab-active' : ''}`,
            onClick: () => setActive(view.id),
          }, t(view.label || view.id)))),
          loading && !state ? h('div', { className: 'tc-banner' }, t('loading')) : null,
          error ? h('div', { className: 'tc-banner tc-banner-error' }, error) : null,
          model.sources.filter((s) => s.error).map((s) => h('div', { className: 'tc-banner tc-banner-error', key: s.id }, `${s.label || s.id}: ${s.error}`)),
          ViewComponent ? h(ViewComponent, { model, t, onSaved: async () => {
            setState(normalizeState(await fetchJson(`${API}/state?force=1`)));
          } }) : h('div', { className: 'tc-banner' }, t('noAlerts')))));
    }

    function PanelIcon({ size, active }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M6.5 18.5a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.6 1.2 3.7 3.7 0 0 1-.7 7.8' }),
        h('rect', { x: 8, y: 11, width: 8, height: 6, rx: 1.2 }),
        h('path', { d: 'M10.5 14h3' }));
    }

    /* ------------------------------------------------------------- composition */
    return {
      inject: ['slots', 'locale', 'theme'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'dsh-tcloud: zh dictionary');
        ctx.effect(() => ctx.locale.register(NS, 'en', en), 'dsh-tcloud: en dictionary');
        const t = ctx.locale.bind(NS);

        const views = createRegistry();
        const skins = createRegistry();
        ctx.effect(() => ctx.provide('tcloudViews', views), 'dsh-tcloud: view registry');
        ctx.effect(() => ctx.provide('tcloudSkins', skins), 'dsh-tcloud: skin registry');
        for (const view of BUILTIN_VIEWS) ctx.effect(() => views.register(view), `dsh-tcloud: view ${view.id}`);
        for (const skin of BUILTIN_SKINS) ctx.effect(() => skins.register(skin), `dsh-tcloud: skin ${skin.id}`);

        const getDark = () => ctx.theme.getTheme().active?.id === 'dark';
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL, order: 30, locale: NS, label: () => t('panel'),
        }, PanelIcon));
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({
            name: 'main', key: PANEL, locale: NS,
          }, () => h(Dashboard, { t, views, skins, getDark }));
        });
      },
    };
  },
});
