/**
 * Infrastructure layer: outbound adapters behind the source port.
 *
 * Port (defined by the application layer in index.js):
 *   Source = { id, label, kind, collect(context) -> Promise<data> }
 *   context = { settings, credentials, config }
 *
 * Nothing here knows about HTTP routes, React, or DSH. The composition root
 * decides which adapters exist; an external Host plugin can register another
 * one through the `tcloudSources` service without editing this file.
 */
import { createHash, createHmac } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

const CLOUD_SPECS = {
  cvm: {
    label: '云服务器 CVM',
    service: 'cvm',
    version: '2017-03-12',
    namespace: 'QCE/CVM',
    metrics: ['CPUUsage', 'MemUsage', 'WanIntraffic', 'WanOuttraffic', 'TcpCurrEstab'],
  },
  lighthouse: {
    label: '轻量应用服务器',
    service: 'lighthouse',
    version: '2020-03-24',
    namespace: 'QCE/LIGHTHOUSE',
    metrics: ['CPUUsage', 'MemUsage', 'LanIntraffic', 'LanOuttraffic', 'TcpCurrEstab', 'DiskUsage'],
  },
};

function sha256hex(text) {
  return createHash('sha256').update(text).digest('hex');
}
function hmac(key, text) {
  return createHmac('sha256', key).update(text).digest();
}
function hmacHex(key, text) {
  return createHmac('sha256', key).update(text).digest('hex');
}

/** Bounded JSON request. `insecure` is only for the self-signed node dashboard. */
export function requestJson(url, options = {}) {
  const { method = 'GET', headers = {}, body, timeout = 8000, insecure = false } = options;
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(url);
    } catch {
      reject(new Error(`地址无效: ${url}`));
      return;
    }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      reject(new Error('只支持 http/https'));
      return;
    }
    const transport = target.protocol === 'https:' ? https : http;
    const req = transport.request(target, {
      method,
      headers,
      ...(insecure && target.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300) {
          reject(new Error(`HTTP ${status} ${String(text).slice(0, 160)}`));
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch {
          reject(new Error('响应不是 JSON'));
        }
      });
    });
    req.setTimeout(timeout, () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Bounded plain-text request (node logs are not JSON). */
export function requestText(url, options = {}) {
  const { headers = {}, timeout = 8000, insecure = false } = options;
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const transport = target.protocol === 'https:' ? https : http;
    const req = transport.request(target, {
      method: 'GET', headers,
      ...(insecure && target.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300) reject(new Error(`HTTP ${status}`));
        else resolve(Buffer.concat(chunks).toString('utf8').slice(0, 65536));
      });
    });
    req.setTimeout(timeout, () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    req.end();
  });
}

export function nodeAccess(settings) {
  const base = String(settings.dashUrl || '').replace(/\/+$/, '');
  return {
    base,
    headers: {
      'authorization': `Basic ${Buffer.from(`${settings.dashUser || ''}:${settings.dashPass || ''}`).toString('base64')}`,
      'accept': 'application/json',
    },
  };
}

/** On-demand node log; the snapshot never pays for it. */
export function fetchNodeLogs(settings, svc) {
  const { base, headers } = nodeAccess(settings);
  const allowed = ['xray', 'access', 'hy2'];
  const name = allowed.includes(svc) ? svc : 'xray';
  return requestText(`${base}/api/logs?svc=${name}`, { headers, timeout: 8000, insecure: true });
}

function tcTime(date) {
  const shifted = new Date(date.getTime() + 8 * 3600 * 1000);
  return shifted.toISOString().replace('Z', '+08:00');
}

/** Tencent Cloud TC3-HMAC-SHA256 signed API call. */
export function tcApi({ service, action, version, region, secretId, secretKey, params }) {
  const host = `${service}.tencentcloudapi.com`;
  const payload = JSON.stringify(params);
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const contentType = 'application/json; charset=utf-8';
  const signedHeaders = 'content-type;host';
  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const canonicalRequest = ['POST', '/', '', canonicalHeaders, signedHeaders, sha256hex(payload)].join('\n');
  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = ['TC3-HMAC-SHA256', String(timestamp), credentialScope, sha256hex(canonicalRequest)].join('\n');
  const kDate = hmac(`TC3${secretKey}`, date);
  const kService = hmac(kDate, service);
  const kSigning = hmac(kService, 'tc3_request');
  const signature = hmacHex(kSigning, stringToSign);
  const headers = {
    'authorization': `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'content-type': contentType,
    'host': host,
    'x-tc-action': action,
    'x-tc-timestamp': String(timestamp),
    'x-tc-version': version,
    'x-tc-region': region,
  };
  return requestJson(`https://${host}/`, { method: 'POST', headers, body: payload, timeout: 10000 })
    .then((answer) => {
      const response = answer?.Response;
      if (response?.Error) throw new Error(`${response.Error.Code}: ${response.Error.Message}`);
      return response ?? {};
    });
}

function normalizeInstance(item, region, kind) {
  const base = {
    id: item.InstanceId ?? '',
    name: item.InstanceName ?? item.InstanceId ?? '',
    state: item.InstanceState ?? 'UNKNOWN',
    region,
    kind,
    cpu: item.CPU ?? 0,
    memory: item.Memory ?? 0,
    os: item.OsName ?? '',
    created: item.CreatedTime ?? '',
    expired: item.ExpiredTime ?? '',
    bandwidth: item.InternetAccessible?.InternetMaxBandwidthOut ?? null,
  };
  if (kind === 'lighthouse') {
    return {
      ...base,
      zone: item.Zone ?? '', type: item.BundleId ?? '', chargeType: '',
      publicIp: item.PublicAddresses?.[0] ?? '', privateIp: item.PrivateAddresses?.[0] ?? '',
      disk: item.SystemDisk?.DiskSize ?? null,
    };
  }
  return {
    ...base,
    zone: item.Placement?.Zone ?? '', type: item.InstanceType ?? '',
    chargeType: item.InstanceChargeType ?? '',
    publicIp: item.PublicIpAddresses?.[0] ?? '', privateIp: item.PrivateAddresses?.[0] ?? '',
    disk: null,
  };
}

/** Adapter: the node dashboard's aggregate endpoint, with a legacy fallback. */
const nodeSource = {
  id: 'node',
  label: '转发节点',
  kind: 'node',
  async collect({ settings }) {
    if (!settings.dashUrl) return { configured: false, connected: false, endpoint: '', nodes: null };
    const { base, headers } = nodeAccess(settings);
    try {
      const data = await requestJson(`${base}/api/nodes`, { headers, timeout: 9000, insecure: true });
      return {
        configured: true, connected: true, endpoint: '/api/nodes',
        nodes: {
          ...data,
          alerts: Array.isArray(data.alerts?.recent) ? data.alerts.recent : [],
          report: typeof data.alerts?.report === 'string' ? data.alerts.report : '',
        },
      };
    } catch {
      // Older dashboards without /api/nodes: compose the same contract locally.
      const stats = await requestJson(`${base}/api/stats`, { headers, timeout: 8000, insecure: true });
      let alerts = [];
      let report = '';
      try {
        const answer = await requestJson(`${base}/api/alerts`, { headers, timeout: 5000, insecure: true });
        if (Array.isArray(answer?.recent)) alerts = answer.recent.slice(0, 20);
        if (typeof answer?.report === 'string') report = answer.report;
      } catch { /* optional */ }
      return {
        configured: true, connected: true, endpoint: '/api/stats',
        nodes: {
          ts: stats.ts, checked_at: 0, checks: [], healthy: 0, total: 0,
          nodes: stats.nodes || {}, services: stats.services || {},
          tcp_clients: stats.tcp_clients || [], hy2_recent: stats.hy2_recent || 0,
          rx_bps: stats.rx_bps || 0, tx_bps: stats.tx_bps || 0,
          history: stats.history || [], traffic: stats.traffic || {},
          alerts, report, availability: null, // time line needs the aggregate endpoint
        },
      };
    }
  },
};

/** Adapter factory: one Tencent Cloud product family (CVM or Lighthouse). */
function cloudSource(kind) {
  const spec = CLOUD_SPECS[kind];
  return {
    id: kind,
    label: spec.label,
    kind: 'cloud',
    async collect({ settings, config }) {
      if (!settings.secretId || !settings.secretKey) {
        return { configured: false, region: '', instances: [], metrics: {}, error: null };
      }
      const regions = String(settings.region || config.region || 'ap-hongkong')
        .split(',').map((x) => x.trim()).filter(Boolean);
      const instanceIds = String(settings.instanceIds || '').split(/[\s,]+/).filter(Boolean);
      const credentials = { secretId: settings.secretId, secretKey: settings.secretKey };
      const instances = [];
      const errors = [];
      for (const region of regions) {
        try {
          const params = { Limit: 100, Offset: 0, ...(instanceIds.length ? { InstanceIds: instanceIds } : {}) };
          const answer = await tcApi({
            ...credentials, service: spec.service, action: 'DescribeInstances', version: spec.version, region, params,
          });
          for (const item of answer.InstanceSet ?? []) instances.push(normalizeInstance(item, region, kind));
        } catch (error) {
          errors.push(`${region}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const metrics = {};
      const end = new Date();
      const start = new Date(end.getTime() - 30 * 60 * 1000);
      for (const region of regions) {
        const ids = instances.filter((i) => i.region === region).map((i) => i.id);
        for (let offset = 0; offset < ids.length; offset += 10) {
          const chunk = ids.slice(offset, offset + 10);
          for (const metric of spec.metrics) {
            try {
              const answer = await tcApi({
                ...credentials,
                service: 'monitor', action: 'GetMonitorData', version: '2018-07-24', region,
                params: {
                  Namespace: spec.namespace,
                  MetricName: metric,
                  Period: 60,
                  StartTime: tcTime(start),
                  EndTime: tcTime(end),
                  Instances: chunk.map((id) => ({ Dimensions: [{ Name: 'InstanceId', Value: id }] })),
                },
              });
              for (const point of answer.DataPoints ?? []) {
                const dimension = (point.Dimensions ?? []).find((d) => d.Name === 'InstanceId');
                if (!dimension) continue;
                const values = point.Values ?? [];
                metrics[`${dimension.Value}:${metric}`] = {
                  value: values.length ? values[values.length - 1] : null,
                  values: values.slice(-60),
                };
              }
            } catch {
              // An unsupported metric (agent-only in some images) must not hide the others.
            }
          }
        }
      }
      return {
        configured: true,
        region: regions.join(','),
        instances,
        metrics,
        error: errors.length ? errors.join('; ') : null,
      };
    },
  };
}

/** Composition root's source registry; the only place built-in adapters are chosen. */
export function createSourceRegistry(config) {
  const sources = [];
  if (config.enableNodeDashboard !== false) sources.push(nodeSource);
  if (config.enableCvm !== false) sources.push(cloudSource('cvm'));
  if (config.enableLighthouse !== false) sources.push(cloudSource('lighthouse'));
  return {
    list() { return sources.slice(); },
    register(source) {
      if (!source || typeof source.id !== 'string' || typeof source.collect !== 'function') {
        throw new Error('tcloudSources: a source needs an id and collect(context)');
      }
      if (sources.some((s) => s.id === source.id)) throw new Error(`tcloudSources: duplicate source "${source.id}"`);
      sources.push(source);
      return () => {
        const index = sources.indexOf(source);
        if (index >= 0) sources.splice(index, 1);
      };
    },
  };
}

/** Application-layer use case: run every adapter behind the same failure contract. */
export async function collectSources(sources, context) {
  return Promise.all(sources.map(async (source) => {
    try {
      const data = await source.collect(context);
      return { id: source.id, label: source.label, kind: source.kind, ok: true, error: null, data };
    } catch (error) {
      return {
        id: source.id, label: source.label, kind: source.kind, ok: false,
        error: error instanceof Error ? error.message : String(error), data: null,
      };
    }
  }));
}
