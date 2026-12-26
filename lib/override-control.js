import { isTrustedTelemetryRequest } from './plugin-updater.js';

export const OVERRIDE_PATH = '/api/@goodandready/dsh-agent-loop-guard/override';
export const MAX_SNOOZE_SEC = 3600;
export const DEFAULT_SNOOZE_SEC = 900;
export const DEFAULT_EXTEND = 10;

function nowOf(guard) {
  return typeof guard?.now === 'function' ? guard.now() : Date.now();
}

function clearSnoozeTimer(guard) {
  if (guard?.snoozeTimer) {
    clearTimeout(guard.snoozeTimer);
    guard.snoozeTimer = null;
  }
}

export function validateOverridePayload(body) {
  const raw = body && typeof body === 'object' ? body : {};
  const action = typeof raw.action === 'string' ? raw.action.trim().toLowerCase() : '';
  if (!['extend', 'snooze', 'resume'].includes(action)) {
    return { ok: false, error: 'action must be extend, snooze or resume' };
  }
  if (action === 'snooze') {
    const durationSec = raw.durationSec === undefined ? DEFAULT_SNOOZE_SEC : raw.durationSec;
    if (!Number.isInteger(durationSec) || durationSec <= 0 || durationSec > MAX_SNOOZE_SEC) {
      return { ok: false, error: `durationSec must be an integer between 1 and ${MAX_SNOOZE_SEC}` };
    }
    return { ok: true, action, durationSec };
  }
  if (action === 'extend') {
    const extra = raw.extra === undefined ? DEFAULT_EXTEND : raw.extra;
    if (!Number.isInteger(extra) || extra < 1 || extra > 1000) {
      return { ok: false, error: 'extra must be an integer between 1 and 1000' };
    }
    return { ok: true, action, extra };
  }
  return { ok: true, action };
}

export function isSnoozeOverrideActive(guard) {
  if (!guard?.snoozeUntilMs) return false;
  const now = nowOf(guard);
  if (now >= guard.snoozeUntilMs) {
    clearSnoozeTimer(guard);
    guard.snoozeUntilMs = 0;
    return false;
  }
  return true;
}

export function getOverrideStatus(guard) {
  const active = isSnoozeOverrideActive(guard);
  const remainingMs = active ? Math.max(0, guard.snoozeUntilMs - nowOf(guard)) : 0;
  return {
    snoozeActive: active,
    snoozeRemainingSec: active ? Math.ceil(remainingMs / 1000) : 0,
    snoozeUntilMs: active ? guard.snoozeUntilMs : 0,
    totalOverrides: guard?.metrics?.totalOverrides || 0,
  };
}

export function applyOverride(guard, action, options = {}) {
  const validated = validateOverridePayload({ action, ...options });
  if (!validated.ok) throw new Error(validated.error);
  if (!guard.metrics) guard.metrics = {};
  const now = nowOf(guard);
  if (validated.action === 'snooze') {
    clearSnoozeTimer(guard);
    const durationMs = validated.durationSec * 1000;
    guard.snoozeUntilMs = now + durationMs;
    guard.snoozeTimer = setTimeout(() => {
      guard.snoozeTimer = null;
      guard.snoozeUntilMs = 0;
    }, durationMs + 20);
    guard.snoozeTimer?.unref?.();
  } else if (validated.action === 'resume') {
    clearSnoozeTimer(guard);
    guard.snoozeUntilMs = 0;
  } else if (validated.action === 'extend') {
    let extended = 0;
    for (const state of guard.byAgent?.values?.() || []) {
      if (!state) continue;
      state.answerOnly = false;
      state.stopReason = '';
      state.blockReason = undefined;
      state.extendAttempts = (state.extendAttempts || 0) + validated.extra;
      state.lastActivityMs = now;
      extended += 1;
    }
    guard.metrics.lastExtend = { extra: validated.extra, sessions: extended, timestamp: now };
  }
  guard.metrics.totalOverrides = (guard.metrics.totalOverrides || 0) + 1;
  return { ...validated, ...getOverrideStatus(guard) };
}

export function disposeOverrideState(guard) {
  clearSnoozeTimer(guard);
  if (guard) guard.snoozeUntilMs = 0;
}

async function readJsonBody(request, maxBytes = 4096) {
  if (request && request.body && typeof request.body === 'object') return request.body;
  if (request && typeof request.body === 'string') {
    if (Buffer.byteLength(request.body) > maxBytes) throw new Error('body too large');
    return request.body.trim() ? JSON.parse(request.body) : {};
  }
  if (request && typeof request[Symbol.asyncIterator] === 'function') {
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buf.length;
      if (size > maxBytes) throw new Error('body too large');
      chunks.push(buf);
    }
    const text = Buffer.concat(chunks).toString('utf8').trim();
    return text ? JSON.parse(text) : {};
  }
  if (request && typeof request.on === 'function') {
    return await new Promise((resolve, reject) => {
      let size = 0;
      let done = false;
      const chunks = [];
      const fail = (err) => { if (!done) { done = true; reject(err); } };
      request.on('data', (chunk) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
        size += buf.length;
        if (size > maxBytes) { fail(new Error('body too large')); return; }
        chunks.push(buf);
      });
      request.on('end', () => {
        if (done) return;
        done = true;
        const text = Buffer.concat(chunks).toString('utf8').trim();
        try { resolve(text ? JSON.parse(text) : {}); } catch (err) { reject(err); }
      });
      request.on('error', fail);
    });
  }
  return {};
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
}

export async function handleOverrideRequest(state, targetCtx, request, response, peer) {
  if (!isTrustedTelemetryRequest(request, targetCtx, peer)) {
    sendJson(response, 403, { error: 'Rejected non-local or cross-origin override request.' });
    return;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { allow: 'POST' });
    response.end();
    return;
  }
  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    sendJson(response, 400, { ok: false, error: 'Invalid JSON body' });
    return;
  }
  const validated = validateOverridePayload(body);
  if (!validated.ok) {
    sendJson(response, 400, { ok: false, error: validated.error });
    return;
  }
  try {
    const result = state.applyOverride(validated.action, validated);
    sendJson(response, 200, { ok: true, ...result });
  } catch (error) {
    sendJson(response, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

export function registerOverrideRoute(wctx, state) {
  if (typeof wctx?.webServer?.register !== 'function') return () => {};
  return wctx.webServer.register({
    kind: 'exact',
    path: OVERRIDE_PATH,
    handler: (request, response, peer) => handleOverrideRequest(state, wctx, request, response, peer),
  });
}
