/**
 * Composition root + interface layer.
 *
 * The Host half owns outbound requests; the browser half only talks to two
 * exact routes under the shared /api fence:
 *   GET  /dsh-tcloud/api/state     - one aggregated, cached snapshot
 *   GET  /dsh-tcloud/api/logs      - on-demand node log (proxied, Basic auth)
 *   POST /dsh-tcloud/api/settings  - store secret credentials
 *
 * Layers (kept deliberately small):
 *   interface   -> route handlers below (parse / validate / serialize)
 *   application -> collectSources() in sources.js (use-case orchestration)
 *   domain      -> the Source port + adapter contracts (no framework here)
 *   infra       -> tcApi / requestJson / node dashboard in sources.js
 *   composition -> apply(): choose adapters, inject services, bind routes
 *
 * Zero-intrusion configuration: `Config` below becomes a form in the Plugin
 * Manager; secrets come from the DSH credential store or same-name env vars;
 * extra source adapters register through the `tcloudSources` service.
 */
import { createRequire } from 'node:module';
import { createSourceRegistry, collectSources, fetchNodeLogs } from './sources.js';

// The Desktop resolves bare packages through its own overlay resolver. Never
// let a missing schema package take down the whole Host half (no apply = no routes).
const require = createRequire(import.meta.url);
let z = null;
try {
  const mod = require('@deepseek-ai/schemastery');
  z = mod.default || mod;
} catch (error) {
  console.warn(`[dsh-tcloud] schemastery unavailable: ${error instanceof Error ? error.message : String(error)}`);
}

// Serve both prefixes: Host and browser halves can be different generations
// during HMR, and /api is the legacy prefix used by earlier client bundles.
const API_PREFIXES = ['/dsh-tcloud/api', '/api/dsh-tcloud'];
const CACHE_MS = 5000;
const REFS = {
  dashUrl: 'TCLOUD_DASH_URL',
  dashUser: 'TCLOUD_DASH_USER',
  dashPass: 'TCLOUD_DASH_PASS',
  secretId: 'TENCENTCLOUD_SECRET_ID',
  secretKey: 'TENCENTCLOUD_SECRET_KEY',
  region: 'TENCENTCLOUD_REGION',
  instanceIds: 'TENCENTCLOUD_INSTANCE_IDS',
};
// No machine address or credential is baked into the plugin: every value comes
// from the DSH credential store or a same-name environment variable.
const DEFAULTS = {};
const SETTING_KEYS = Object.keys(REFS);

/** Static configuration, editable from the Plugin Manager without touching code. */
export const Config = z ? z.object({
  skin: z.string().default('auto'),
  refreshSec: z.natural().min(5).max(300).default(15),
  region: z.string().default('ap-hongkong'),
  enableNodeDashboard: z.boolean().default(true),
  enableCvm: z.boolean().default(false),
  enableLighthouse: z.boolean().default(false),
}) : undefined;

function publicConfig(config) {
  return {
    skin: config.skin,
    refreshSec: config.refreshSec,
    region: config.region,
    enableNodeDashboard: config.enableNodeDashboard,
    enableCvm: config.enableCvm,
    enableLighthouse: config.enableLighthouse,
  };
}

async function settings(credentials) {
  const resolved = { ...DEFAULTS };
  for (const [key, ref] of Object.entries(REFS)) {
    try {
      const answer = await credentials?.resolve?.(ref);
      if (typeof answer?.value === 'string' && answer.value.length > 0) resolved[key] = answer.value;
    } catch {
      // An unreadable ref behaves as unset.
    }
  }
  return resolved;
}

function publicSettings(s) {
  return {
    dashUrl: s.dashUrl || '',
    dashUser: s.dashUser || '',
    region: s.region || '',
    instanceIds: s.instanceIds || '',
    hasDashPass: Boolean(s.dashPass),
    hasSecretId: Boolean(s.secretId),
    hasSecretKey: Boolean(s.secretKey),
  };
}

function readBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', fail);
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('请求体不是 JSON'));
      }
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function admitted(req, res, connection) {
  const verdict = connection?.admit?.(req);
  if (verdict && typeof verdict === 'object' && 'rejection' in verdict) {
    const code = verdict.rejection;
    res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(code === 401 ? 'unauthorized' : 'forbidden');
    return false;
  }
  return true;
}

export function apply(ctx, rawConfig) {
  const config = rawConfig || {};
  ctx.logger?.info?.("[dsh-tcloud] apply started");
  // The composition root: build the registry once, then bind routes FIRST.
  // Publishing the extension service can fail during HMR when the previous
  // generation has not released `tcloudSources` yet; that must never cost us
  // the routes (a throwing apply leaves the fiber active but route-less).
  const registry = createSourceRegistry(config);

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.logger?.info?.("[dsh-tcloud] webServer inject fired");
    const webServer = hostCtx.webServer;
    // Resolve lazily: this service can be re-provided under HMR.
    const credentials = () => hostCtx.get('credentials');
    let cache = null;
    let pending = null;

    const snapshot = async (force) => {
      if (!force && cache && Date.now() - cache.ts < CACHE_MS) return cache.value;
      if (pending) return pending;
      pending = (async () => {
        const s = await settings(credentials());
        const sources = await collectSources(registry.list(), { settings: s, credentials: credentials(), config });
        return {
          ok: true,
          ts: Date.now(),
          config: publicConfig(config),
          settings: publicSettings(s),
          sources,
        };
      })()
        .then((value) => { cache = { ts: Date.now(), value }; return value; })
        .catch((error) => ({
          ok: false, ts: Date.now(), config: publicConfig(config),
          settings: null, sources: [], error: error instanceof Error ? error.message : String(error),
        }))
        .finally(() => { pending = null; });
      return pending;
    };

    const handlers = {
      state: async (req, res) => {
        if (!admitted(req, res, hostCtx.get('connection'))) return;
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
        const force = new URL(req.url ?? '/', 'http://x').searchParams.get('force') === '1';
        sendJson(res, 200, await snapshot(force));
      },
      settings: async (req, res) => {
        if (!admitted(req, res, hostCtx.get('connection'))) return;
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
        let body;
        try {
          body = await readBody(req);
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
          return;
        }
        const notes = [];
        for (const key of SETTING_KEYS) {
          if (!(key in body) || typeof body[key] !== 'string') continue;
          const ref = REFS[key];
          const value = body[key].trim();
          try {
            if (value === '') await credentials().unset(ref);
            else await credentials().set(ref, value);
          } catch (error) {
            notes.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        cache = null;
        sendJson(res, 200, {
          ok: notes.length === 0,
          notes,
          settings: publicSettings(await settings(credentials())),
        });
      },
      logs: async (req, res) => {
        if (!admitted(req, res, hostCtx.get('connection'))) return;
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
        const svc = new URL(req.url ?? '/', 'http://x').searchParams.get('svc') || 'xray';
        try {
          const s = await settings(credentials());
          const text = await fetchNodeLogs(s, svc);
          sendJson(res, 200, { ok: true, svc, text });
        } catch (error) {
          sendJson(res, 502, { ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      },
    };

    const disposers = [];
    for (const prefix of API_PREFIXES) {
      for (const [name, handler] of Object.entries(handlers)) {
        try {
          disposers.push(webServer.register({ kind: 'exact', path: `${prefix}/${name}`, handler }));
        } catch (error) {
          // A stale generation may still own this path; keep the other routes.
          console.warn(`[dsh-tcloud] route ${prefix}/${name} unavailable: ${error instanceof Error ? error.message : String(error)}`);
      hostCtx.logger?.warn?.(`[dsh-tcloud] route ${prefix}/${name} unavailable`);
        }
      }
    }
    hostCtx.logger?.info?.(`[dsh-tcloud] registered ${disposers.length} routes`);
    hostCtx.effect(() => () => {
      for (const dispose of disposers) dispose();
    }, 'dsh-tcloud: exact API routes');
  });

  try {
    ctx.effect(() => ctx.provide('tcloudSources', registry), 'dsh-tcloud: source registry');
  } catch (error) {
    console.warn(`[dsh-tcloud] source registry unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
}
