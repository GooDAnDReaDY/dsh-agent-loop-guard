import { formatViolationGuidance } from './guard-helpers.js';
import { estimateResultChars } from './target-quota-guard.js';

const BURST_WINDOW_MS = 60_000;
const BURST_TIMESTAMP_LIMIT = 1024;

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parsePerToolLimits(input = []) {
  const rules = [];
  const errors = [];
  const list = Array.isArray(input) ? input : (typeof input === 'string' ? input.split(/[,\n]/) : []);
  for (const raw of list) {
    const line = String(raw || '').trim();
    if (!line) continue;
    const eq = line.lastIndexOf('=');
    if (eq <= 0) {
      errors.push(`invalid perToolLimits rule "${line}": expected tool=limit`);
      continue;
    }
    const tool = line.slice(0, eq).trim();
    const limitText = line.slice(eq + 1).trim();
    const limit = Number(limitText);
    if (!tool || !Number.isInteger(limit) || limit < 1) {
      errors.push(`invalid perToolLimits rule "${line}": limit must be an integer >= 1`);
      continue;
    }
    const hasGlob = /[*?]/.test(tool);
    let regex = null;
    if (hasGlob) {
      const source = '^' + escapeRegex(tool).replace(/\\\*/g, '.*').replace(/\\\?/g, '.') + '$';
      regex = new RegExp(source, 'iu');
    }
    rules.push({ tool, limit, glob: hasGlob, regex });
  }
  return { rules, errors };
}

export function resolveToolLimit(toolName, config, rules = []) {
  const name = String(toolName || '');
  let exact = null;
  let glob = null;
  for (const rule of rules) {
    if (!rule.glob && rule.tool === name) exact = rule.limit;
    else if (rule.glob && rule.regex && rule.regex.test(name)) {
      if (!glob || rule.tool.length > glob.len) glob = { limit: rule.limit, len: rule.tool.length };
    }
  }
  if (exact !== null) return exact;
  if (glob) return glob.limit;
  return null;
}

export function createBudgetQuotaState(now = Date.now()) {
  return {
    turnStartedAt: now,
    totalToolResultChars: 0,
    toolCallCounts: new Map(),
    toolDenialCounts: new Map(),
    activeToolCalls: 0,
    toolCallTimestamps: [],
  };
}

export function resetBudgetQuotaState(state, now = Date.now()) {
  if (!state) return;
  state.turnStartedAt = now;
  state.totalToolResultChars = 0;
  state.toolCallCounts = new Map();
  state.toolDenialCounts = new Map();
  state.activeToolCalls = 0;
  state.toolCallTimestamps = [];
}

function recordDenial(guard, state, agent, name, code, detail) {
  guard.metrics.totalViolations = (guard.metrics.totalViolations || 0) + 1;
  guard.metrics.byCode[code] = (guard.metrics.byCode[code] || 0) + 1;
  guard.metrics.lastViolation = { code, tool: String(name), timestamp: Date.now(), turn: state?.turn, reason: detail };
  guard.recordIncident(agent, code, detail, name, state);
  if (guard.isDryRunActive?.() ?? guard.config.dryRunMode) return undefined;
  return formatViolationGuidance(code, detail, name, guard.config);
}

export function recordTurnBudgetOutcome(state, outcome, resultValue) {
  if (!state || !outcome?.known) return;
  state.totalToolResultChars = (state.totalToolResultChars || 0) + estimateResultChars(resultValue);
}

export function checkTurnBudgetGuard(guard, state, agent, name, args, callId) {
  if (!state) return undefined;
  const config = guard.config;
  const now = guard.now();
  const startedAt = state.turnStartedAt ?? now;
  const durationSec = Math.max(0, (now - startedAt) / 1000);
  const chars = state.totalToolResultChars || 0;
  const charLimit = config.maxTurnToolResultChars ?? 200000;
  const timeLimit = config.maxTurnDurationSec ?? 0;
  const charHard = charLimit > 0 && chars > charLimit;
  const timeHard = timeLimit > 0 && durationSec > timeLimit;
  if (charHard || timeHard) {
    const detail = charHard
      ? `turn budget exceeded: ${chars} / ${charLimit} chars of tool results`
      : `turn budget exceeded: ${Math.round(durationSec)}s / ${timeLimit}s turn duration`;
    const result = guard.violation(state, agent, name, args, callId, 'LOOP_GUARD_BUDGET_EXCEEDED', detail);
    if (result !== undefined) return result;
  }
  const charSoft = charLimit > 0 && chars >= charLimit * 0.75 && !charHard;
  const timeSoft = timeLimit > 0 && durationSec >= timeLimit * 0.75 && !timeHard;
  if ((charSoft || timeSoft) && config.adaptiveSteering && !state.steeredCodes?.has('LOOP_GUARD_TURN_BUDGET')) {
    const detail = charSoft
      ? `>75% of turn budget used: ${chars} / ${charLimit} chars`
      : `>75% of turn budget used: ${Math.round(durationSec)}s / ${timeLimit}s`;
    const result = guard.handleViolation(state, agent, name, args, callId, 'LOOP_GUARD_BUDGET_EXCEEDED', detail, 'LOOP_GUARD_TURN_BUDGET');
    if (result !== undefined) return result;
  }
  return undefined;
}

export function checkToolQuotaGuard(guard, state, agent, name, args, callId) {
  if (!state) return undefined;
  const tool = String(name || '');
  const limit = resolveToolLimit(tool, guard.config, guard.perToolLimits || []);
  if (limit === null) return undefined;
  const count = state.toolCallCounts?.get(tool) || 0;
  if (count < limit) {
    if (!state.toolCallCounts) state.toolCallCounts = new Map();
    state.toolCallCounts.set(tool, count + 1);
    return undefined;
  }
  const steerKey = 'LOOP_GUARD_TOOL_QUOTA:' + tool;
  if (guard.config.adaptiveSteering && !state.steeredCodes?.has(steerKey)) {
    const result = guard.handleViolation(
      state, agent, name, args, callId, 'LOOP_GUARD_TOOL_QUOTA',
      `per-tool quota exceeded for "${tool}" (${limit} calls per turn); use other tools or summarize findings`,
      steerKey,
    );
    if (result !== undefined) return result;
  }
  if (!state.toolDenialCounts) state.toolDenialCounts = new Map();
  const denials = (state.toolDenialCounts.get(tool) || 0) + 1;
  state.toolDenialCounts.set(tool, denials);
  const detail = `per-tool quota exceeded for "${tool}" (${limit} calls per turn, denial ${denials})`;
  const maxDenials = guard.config.maxTargetDenialsBeforeEscalation ?? 3;
  if (denials >= maxDenials) {
    return guard.violation(state, agent, name, args, callId, 'LOOP_GUARD_TOOL_QUOTA', detail);
  }
  return recordDenial(guard, state, agent, name, 'LOOP_GUARD_TOOL_QUOTA', detail);
}

export function checkBurstGuard(guard, state, agent, name, args, callId) {
  if (!state) return { counted: false };
  const config = guard.config;
  const maxParallel = config.maxParallelToolCallsPerStep ?? 0;
  if (maxParallel > 0 && (state.activeToolCalls || 0) >= maxParallel) {
    const result = recordDenial(
      guard, state, agent, name, 'LOOP_GUARD_BURST_LIMIT',
      `too many parallel tool calls: ${state.activeToolCalls} active exceeds maxParallelToolCallsPerStep ${maxParallel}; wait for running calls to finish`,
    );
    if (result !== undefined) return { result, counted: false };
  }
  const now = guard.now();
  if (!Array.isArray(state.toolCallTimestamps)) state.toolCallTimestamps = [];
  const cutoff = now - BURST_WINDOW_MS;
  while (state.toolCallTimestamps.length > 0 && state.toolCallTimestamps[0] < cutoff) state.toolCallTimestamps.shift();
  const maxPerMinute = config.maxToolCallsPerMinute ?? 60;
  if (maxPerMinute > 0 && state.toolCallTimestamps.length >= maxPerMinute) {
    const result = guard.handleViolation(
      state, agent, name, args, callId, 'LOOP_GUARD_BURST_LIMIT',
      `burst rate limit exceeded: ${state.toolCallTimestamps.length} tool calls within 60s (limit ${maxPerMinute})`,
      'LOOP_GUARD_BURST_LIMIT:rate',
    );
    if (result !== undefined) return { result, counted: false };
  }
  state.activeToolCalls = (state.activeToolCalls || 0) + 1;
  state.toolCallTimestamps.push(now);
  if (state.toolCallTimestamps.length > BURST_TIMESTAMP_LIMIT) state.toolCallTimestamps.shift();
  return { counted: true };
}

export function recordBurstOutcome(state, call) {
  if (!state || !call?.burstCounted) return;
  state.activeToolCalls = Math.max(0, (state.activeToolCalls || 0) - 1);
  call.burstCounted = false;
}
