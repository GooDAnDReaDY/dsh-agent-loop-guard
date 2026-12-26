import { createRequire } from 'node:module';
import { maskSessionId, redactTelemetryText } from './target-quota-guard.js';
import { recordAuditIncident } from './audit-sink.js';

const PLUGIN_VERSION = createRequire(import.meta.url)('../package.json').version;

export function recordIncident(guard, agent, code, detail, tool = '', state = null) {
  if (!guard.incidents) guard.incidents = [];
  const chain = state?.recentCallSequence
    ? state.recentCallSequence.slice(-5).map((fp) => fp.split(':', 1)[0])
    : (tool ? [String(tool)] : []);
  const rawSession = state?.sessionId || guard.agentKey(agent);
  guard.incidents.push({
    id: 'inc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    timestamp: Date.now(),
    session: maskSessionId(rawSession),
    code: String(code),
    tool: String(tool || 'system'),
    reason: redactTelemetryText(String(detail || '')),
    chain,
    effectivePreset: state?.effectivePreset ?? guard.config?.effectivePreset ?? 'global',
  });
  recordAuditIncident(guard, guard.incidents[guard.incidents.length - 1], state);
  if (guard.incidents.length > 30) guard.incidents.shift();
}

export function recordExternalViolation(guard, code, detail, extra = {}) {
  if (code === 'LOOP_GUARD_PAYLOAD_TRUNCATED') {
    guard.metrics.totalTruncations = (guard.metrics.totalTruncations || 0) + 1;
  } else {
    guard.metrics.totalViolations += 1;
  }
  guard.metrics.byCode[code] = (guard.metrics.byCode[code] || 0) + 1;
  guard.metrics.lastViolation = {
    code,
    tool: extra.tool || 'assistant/output',
    timestamp: Date.now(),
    turn: extra.turn,
    effectivePreset: extra.effectivePreset || 'global',
    reason: redactTelemetryText(detail),
  };
  recordIncident(guard, null, code, detail, extra.tool || 'assistant/output', null);
}

export function sanitizeDiagnosticText(value) {
  return redactTelemetryText(String(value ?? ''));
}

function maskDiagnosticSession(value) {
  const text = String(value ?? '');
  if (/^sess-[a-f0-9]{8}$/i.test(text)) return text;
  return maskSessionId(text || 'sess-unknown');
}

export function collectDiagnosticThresholds(config = {}) {
  const out = {};
  for (const [key, value] of Object.entries(config || {})) {
    if (key === 'logger' || key === 'now' || key === 'onViolation') continue;
    if (typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  if (typeof config?.effectivePreset === 'string' && ['strict', 'balanced', 'autonomous', 'global'].includes(config.effectivePreset)) {
    out.effectivePreset = config.effectivePreset;
  }
  return out;
}

export function buildActiveSessions(guard) {
  const maxTurnAttempts = Number(guard.config?.maxToolAttemptsPerTurn) || 0;
  const rows = [];
  for (const [key, state] of guard.byAgent || []) {
    if (!state) continue;
    const turnAttempts = Math.max(0, Number(state.attemptsSinceProgress) || 0);
    const wasSteered = (Number(state.steeredCount) || 0) > 0 || (state.steeredCodes ? state.steeredCodes.size > 0 : false);
    const ratio = maxTurnAttempts > 0 ? turnAttempts / maxTurnAttempts : 0;
    const heatLevel = state.answerOnly ? 'locked' : ((wasSteered || ratio >= 0.6) ? 'warm' : 'normal');
    rows.push({
      sessionMask: maskDiagnosticSession(state.sessionId || key),
      turnAttempts,
      maxTurnAttempts,
      heatLevel,
      lastToolName: sanitizeDiagnosticText(state.lastToolName || ''),
      lastActivityMs: Number.isFinite(Number(state.lastActivityMs)) ? Number(state.lastActivityMs) : 0,
    });
  }
  rows.sort((a, b) => b.lastActivityMs - a.lastActivityMs);
  return rows.slice(0, 8);
}

export function buildDiagnosticDump(guard) {
  const last = guard.metrics.lastViolation;
  return {
    schemaVersion: 1,
    version: PLUGIN_VERSION,
    generatedAt: new Date().toISOString(),
    thresholds: collectDiagnosticThresholds(guard.config),
    telemetry: {
      totalViolations: Number(guard.metrics.totalViolations) || 0,
      totalTruncations: Number(guard.metrics.totalTruncations) || 0,
      steeredCount: Number(guard.metrics.steeredCount) || 0,
      totalOverrides: Number(guard.metrics.totalOverrides) || 0,
      targetDenials: Number(guard.metrics.targetDenials) || 0,
      byCode: Object.fromEntries(Object.entries(guard.metrics.byCode || {}).map(([code, count]) => [sanitizeDiagnosticText(code).slice(0, 64), Number(count) || 0])),
      lastViolation: last ? {
        code: String(last.code || '').slice(0, 64),
        tool: sanitizeDiagnosticText(last.tool || ''),
        timestamp: last.timestamp,
        turn: last.turn,
        effectivePreset: last.effectivePreset || 'global',
        reason: sanitizeDiagnosticText(last.reason || ''),
      } : null,
    },
    incidents: (guard.incidents || []).slice(-20).map((incident) => ({
      id: sanitizeDiagnosticText(incident.id || ''),
      timestamp: incident.timestamp,
      session: maskDiagnosticSession(incident.session),
      code: String(incident.code || '').slice(0, 64),
      tool: sanitizeDiagnosticText(incident.tool || ''),
      reason: sanitizeDiagnosticText(incident.reason || ''),
      chain: Array.isArray(incident.chain) ? incident.chain.slice(0, 5).map((item) => sanitizeDiagnosticText(item)) : [],
      effectivePreset: incident.effectivePreset || 'global',
    })),
  };
}

export function getTelemetry(guard) {
  const overrideStatus = typeof guard.getOverrideStatus === 'function'
    ? guard.getOverrideStatus()
    : { snoozeActive: false, snoozeRemainingSec: 0, totalOverrides: guard.metrics.totalOverrides || 0 };
  const activeSessions = buildActiveSessions(guard);
  const diagnostic = buildDiagnosticDump(guard);
  return {
    ...guard.metrics,
    totalOverrides: Number(guard.metrics.totalOverrides) || 0,
    version: PLUGIN_VERSION,
    thresholds: diagnostic.thresholds,
    diagnostic,
    lastViolation: guard.metrics.lastViolation
      ? { ...guard.metrics.lastViolation, reason: redactTelemetryText(guard.metrics.lastViolation.reason) }
      : null,
    activeAgents: guard.byAgent.size,
    activeSessions,
    dryRunMode: typeof guard.isDryRunActive === 'function' ? guard.isDryRunActive() : Boolean(guard.config.dryRunMode),
    snoozeActive: Boolean(overrideStatus.snoozeActive),
    snoozeRemainingSec: Number(overrideStatus.snoozeRemainingSec) || 0,
    incidents: (guard.incidents || []).slice(-20).reverse(),
  };
}

export function resetTelemetry(guard) {
  guard.metrics.totalViolations = 0;
  guard.metrics.totalTruncations = 0;
  guard.metrics.steeredCount = 0;
  guard.metrics.totalOverrides = 0;
  for (const k of Object.keys(guard.metrics.byCode)) guard.metrics.byCode[k] = 0;
  guard.metrics.targetDenials = 0;
  guard.metrics.lastViolation = null;
  guard.incidents = [];
}
