import { createRequire } from 'node:module';
import { getConnection, isLoopback, isPrivateLan } from './plugin-updater.js';

const PLUGIN_VERSION = createRequire(import.meta.url)('../package.json').version;
export const METRICS_PATH = '/api/@goodandready/dsh-agent-loop-guard/metrics';
const CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

function escapeLabel(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function isTrustedMetricsRequest(request, targetCtx = null, peer = undefined) {
  const remote = request?.socket?.remoteAddress;
  if (!isLoopback(remote) && !isPrivateLan(remote)) return false;
  if (peer !== undefined) return Boolean(peer) && peer.principal?.kind === 'owner';
  const conn = getConnection(targetCtx);
  if (!conn) return true;
  if (typeof conn.requestRejection === 'function') {
    try {
      const rejection = conn.requestRejection(request);
      if (rejection !== undefined) return !rejection;
    } catch {
      return false;
    }
  }
  if (typeof conn.isTrustedRequest === 'function') {
    try {
      return Boolean(conn.isTrustedRequest(request));
    } catch {
      return false;
    }
  }
  if (typeof conn.admit === 'function') {
    try {
      const decision = conn.admit({ request });
      if (decision && typeof decision === 'object') {
        if (decision.rejection) return false;
        if (decision.allowed === false || decision.ok === false) return false;
      }
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

export function buildMetricsText(guard) {
  const lines = [];
  const byCode = guard?.metrics?.byCode || {};
  lines.push('# HELP dsh_loop_guard_violations_total Total guard violations by code');
  lines.push('# TYPE dsh_loop_guard_violations_total counter');
  const codes = Object.keys(byCode).filter((code) => /^LOOP_GUARD_[A-Z0-9_]+$/.test(code)).sort();
  for (const code of codes) {
    lines.push(`dsh_loop_guard_violations_total{code="${escapeLabel(code)}"} ${Number(byCode[code]) || 0}`);
  }
  lines.push('# HELP dsh_loop_guard_steering_total Total Smart Steering warnings');
  lines.push('# TYPE dsh_loop_guard_steering_total counter');
  lines.push(`dsh_loop_guard_steering_total ${Number(guard?.metrics?.steeredCount) || 0}`);
  lines.push('# HELP dsh_loop_guard_truncations_total Total payload truncations');
  lines.push('# TYPE dsh_loop_guard_truncations_total counter');
  lines.push(`dsh_loop_guard_truncations_total ${Number(guard?.metrics?.totalTruncations) || 0}`);
  lines.push('# HELP dsh_loop_guard_active_sessions Currently tracked sessions');
  lines.push('# TYPE dsh_loop_guard_active_sessions gauge');
  lines.push(`dsh_loop_guard_active_sessions ${Number(guard?.byAgent?.size) || 0}`);
  lines.push('# HELP dsh_loop_guard_info Plugin build information');
  lines.push('# TYPE dsh_loop_guard_info gauge');
  lines.push(`dsh_loop_guard_info{version="${escapeLabel(PLUGIN_VERSION)}"} 1`);
  return lines.join('\n') + '\n';
}

function sendText(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': CONTENT_TYPE, 'cache-control': 'no-store', ...headers });
  response.end(body);
}

export function handleMetricsRequest(state, targetCtx, request, response, peer) {
  if (state?.config?.enableMetricsEndpoint !== true) {
    sendText(response, 404, 'Not Found\n');
    return;
  }
  if (!isTrustedMetricsRequest(request, targetCtx, peer)) {
    sendText(response, 403, 'Forbidden\n');
    return;
  }
  if (request.method !== 'GET') {
    response.writeHead(405, { allow: 'GET' });
    response.end();
    return;
  }
  sendText(response, 200, buildMetricsText(state));
}

export function registerMetricsRoute(wctx, state) {
  if (typeof wctx?.webServer?.register !== 'function') return () => {};
  return wctx.webServer.register({
    kind: 'exact',
    path: METRICS_PATH,
    handler: (request, response, peer) => handleMetricsRequest(state, wctx, request, response, peer),
  });
}
