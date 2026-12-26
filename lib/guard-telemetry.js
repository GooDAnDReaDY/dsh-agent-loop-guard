import { maskSessionId, redactTelemetryText } from './target-quota-guard.js';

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
    reason: redactTelemetryText(detail),
  };
  recordIncident(guard, null, code, detail, extra.tool || 'assistant/output', null);
}

export function getTelemetry(guard) {
  return {
    ...guard.metrics,
    lastViolation: guard.metrics.lastViolation
      ? { ...guard.metrics.lastViolation, reason: redactTelemetryText(guard.metrics.lastViolation.reason) }
      : null,
    activeAgents: guard.byAgent.size,
    dryRunMode: Boolean(guard.config.dryRunMode),
    incidents: (guard.incidents || []).slice(-20).reverse(),
  };
}

export function resetTelemetry(guard) {
  guard.metrics.totalViolations = 0;
  guard.metrics.totalTruncations = 0;
  guard.metrics.steeredCount = 0;
  for (const k of Object.keys(guard.metrics.byCode)) guard.metrics.byCode[k] = 0;
  guard.metrics.targetDenials = 0;
  guard.metrics.lastViolation = null;
  guard.incidents = [];
}
