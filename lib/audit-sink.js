import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import { maskSessionId, redactTelemetryText } from './target-quota-guard.js';
import { isLoopback, isPrivateLan } from './plugin-updater.js';

const PLUGIN_VERSION = createRequire(import.meta.url)('../package.json').version;
const WEBHOOK_COOLDOWN_MS = 30000;
const MAX_PATH_LENGTH = 512;
const MAX_URL_LENGTH = 2048;
const MASKED_SESSION_RE = /^sess-[a-f0-9]{8}$/i;

function sanitizeSession(value) {
  const text = String(value ?? '');
  return MASKED_SESSION_RE.test(text) ? text : maskSessionId(text || 'sess-unknown');
}

export function validateWebhookUrl(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { ok: true, url: '' };
  if (text.length > MAX_URL_LENGTH) return { ok: false, error: 'alertWebhookUrl is too long' };
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: 'alertWebhookUrl is not a valid URL' };
  }
  if (parsed.username || parsed.password) return { ok: false, error: 'alertWebhookUrl must not contain credentials' };
  if (parsed.protocol === 'https:') return { ok: true, url: parsed.href };
  if (parsed.protocol === 'http:') {
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    if (isLoopback(host) || isPrivateLan(host)) return { ok: true, url: parsed.href };
    return { ok: false, error: 'http alertWebhookUrl is allowed only for loopback or private LAN hosts' };
  }
  return { ok: false, error: 'alertWebhookUrl must use https:// or local/private http://' };
}

export function validateAuditLogPath(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { ok: true, path: '' };
  if (text.length > MAX_PATH_LENGTH) return { ok: false, error: 'auditLogPath is too long' };
  if (/[\0-\x1f\x7f]/.test(text)) return { ok: false, error: 'auditLogPath contains control characters' };
  if (/(^|[\\/])\.\.([\\/]|$)/.test(text)) return { ok: false, error: 'auditLogPath must not contain parent traversal segments' };
  return { ok: true, path: text };
}

export function normalizeAuditConfig(config = {}, base = {}) {
  const rawPath = config.auditLogPath !== undefined ? config.auditLogPath : base.auditLogPath;
  const rawUrl = config.alertWebhookUrl !== undefined ? config.alertWebhookUrl : base.alertWebhookUrl;
  const rawMax = config.auditLogMaxBytes !== undefined ? config.auditLogMaxBytes : base.auditLogMaxBytes;
  const rawEnabled = config.enableMetricsEndpoint !== undefined ? config.enableMetricsEndpoint : base.enableMetricsEndpoint;
  const maxBytes = Number.isSafeInteger(rawMax) && rawMax >= 0 ? rawMax : 1048576;
  return {
    auditLogPath: typeof rawPath === 'string' ? rawPath.trim() : '',
    auditLogMaxBytes: maxBytes,
    alertWebhookUrl: typeof rawUrl === 'string' ? rawUrl.trim() : '',
    enableMetricsEndpoint: Boolean(rawEnabled),
  };
}

export function compileAuditConfigInto(guard) {
  const errors = [];
  const pathCheck = validateAuditLogPath(guard.config.auditLogPath);
  if (!pathCheck.ok) {
    errors.push(pathCheck.error);
    guard.config.auditLogPath = '';
  } else {
    guard.config.auditLogPath = pathCheck.path;
  }
  const urlCheck = validateWebhookUrl(guard.config.alertWebhookUrl);
  if (!urlCheck.ok) {
    errors.push(urlCheck.error);
    guard.config.alertWebhookUrl = '';
  } else {
    guard.config.alertWebhookUrl = urlCheck.url;
  }
  return errors;
}

export function sanitizeAuditRecord(record = {}) {
  return {
    ts: typeof record.ts === 'string' && record.ts ? record.ts : new Date().toISOString(),
    sessionHash: sanitizeSession(record.sessionHash),
    code: redactTelemetryText(String(record.code || '')).slice(0, 64),
    toolName: redactTelemetryText(String(record.toolName || '')).slice(0, 128),
    reason: redactTelemetryText(String(record.reason || '')).slice(0, 500),
    dryRun: Boolean(record.dryRun),
    preset: redactTelemetryText(String(record.preset || 'global')).slice(0, 32),
  };
}

async function performAuditWrite(guard, record) {
  const path = guard.config.auditLogPath;
  const maxBytes = Number(guard.config.auditLogMaxBytes) || 1048576;
  const line = JSON.stringify(record) + '\n';
  const lineBytes = Buffer.byteLength(line, 'utf8');
  await mkdir(dirname(path), { recursive: true });
  let size = 0;
  try {
    size = (await stat(path)).size;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  if (size > 0 && size + lineBytes > maxBytes) {
    const rotated = path + '.1';
    try {
      await rm(rotated, { force: true });
    } catch (error) {
      guard.logger?.warn?.('dsh-agent-loop-guard: audit rotation cleanup failed: ' + (error instanceof Error ? error.message : String(error)));
    }
    await rename(path, rotated);
  }
  await appendFile(path, line, 'utf8');
}

export function writeAuditRecord(guard, record) {
  const sanitized = sanitizeAuditRecord(record);
  const task = async () => {
    if (!guard.config?.auditLogPath) return;
    try {
      await performAuditWrite(guard, sanitized);
    } catch (error) {
      guard.logger?.warn?.('dsh-agent-loop-guard: audit log write failed: ' + (error instanceof Error ? error.message : String(error)));
    }
  };
  guard.auditQueue = (guard.auditQueue || Promise.resolve()).then(task);
  return guard.auditQueue;
}

export function flushAuditSink(guard) {
  return guard?.auditQueue || Promise.resolve();
}

export function sendWebhookAlert(guard, record) {
  const urlCheck = validateWebhookUrl(guard.config?.alertWebhookUrl);
  if (!urlCheck.ok || !urlCheck.url) return Promise.resolve(false);
  const now = typeof guard.now === 'function' ? guard.now() : Date.now();
  if (!guard.alertLastSent) guard.alertLastSent = new Map();
  const key = record.sessionHash;
  const last = guard.alertLastSent.get(key);
  if (last !== undefined && now - last < WEBHOOK_COOLDOWN_MS) return Promise.resolve(false);
  guard.alertLastSent.set(key, now);
  const payload = {
    source: 'dsh-agent-loop-guard',
    version: PLUGIN_VERSION,
    alert: record,
  };
  const fetchImpl = guard.auditFetch || globalThis.fetch;
  if (typeof fetchImpl !== 'function') return Promise.resolve(false);
  const init = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    init.signal = AbortSignal.timeout(5000);
  }
  try {
    const promise = Promise.resolve(fetchImpl(urlCheck.url, init));
    return promise
      .then((res) => {
        if (res && res.ok === false) {
          guard.logger?.warn?.('dsh-agent-loop-guard: alert webhook returned HTTP ' + res.status);
          return false;
        }
        return true;
      })
      .catch((error) => {
        guard.logger?.warn?.('dsh-agent-loop-guard: alert webhook failed: ' + (error instanceof Error ? error.message : String(error)));
        return false;
      });
  } catch (error) {
    guard.logger?.warn?.('dsh-agent-loop-guard: alert webhook failed: ' + (error instanceof Error ? error.message : String(error)));
    return Promise.resolve(false);
  }
}

export function recordAuditIncident(guard, incident, state = null) {
  if (!guard?.config) return;
  const record = sanitizeAuditRecord({
    ts: new Date(incident.timestamp || Date.now()).toISOString(),
    sessionHash: incident.session || guard.agentKey?.(null) || 'sess-unknown',
    code: incident.code,
    toolName: incident.tool,
    reason: incident.reason,
    dryRun: typeof guard.isDryRunActive === 'function' ? guard.isDryRunActive() : Boolean(guard.config.dryRunMode),
    preset: incident.effectivePreset || state?.effectivePreset || guard.config.effectivePreset || 'global',
  });
  if (guard.config.auditLogPath) {
    writeAuditRecord(guard, record);
  }
  if (guard.config.alertWebhookUrl && record.code !== 'LOOP_GUARD_STEER' && record.code !== 'LOOP_GUARD_PAYLOAD_TRUNCATED') {
    sendWebhookAlert(guard, record);
  }
}
