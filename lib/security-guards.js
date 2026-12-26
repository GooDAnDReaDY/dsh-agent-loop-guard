import { createHash } from 'node:crypto';
import { callRepeatFingerprint, formatViolationGuidance } from './guard-helpers.js';

const DEFAULT_DELEGATION_TOOLS = ['delegate', 'subagent', 'invoke_subagent', 'spawn_agent', 'task'];
const INFRA_ERROR_RE = /ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|socket hang up|fetch failed|\b50[234]\b|\b40[13]\b|unauthorized|forbidden|service unavailable/iu;
const SHELL_TOOL_RE = /shell|bash|exec|terminal|command|(?:^|_)sh(?:_|$)/iu;
const patternCache = new Map();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compilePattern(pattern) {
  const raw = String(pattern || '').trim();
  if (!raw) return null;
  const key = raw;
  if (patternCache.has(key)) return patternCache.get(key);
  let regex;
  try {
    const glob = escapeRegex(raw).replace(/\\\*/g, '.*');
    regex = new RegExp('^' + glob + '$', 'iu');
  } catch {
    regex = new RegExp('^' + escapeRegex(raw) + '$', 'iu');
  }
  if (patternCache.size >= 256) patternCache.clear();
  patternCache.set(key, regex);
  return regex;
}

function matchesPatternList(value, patterns) {
  if (!Array.isArray(patterns)) return false;
  const text = String(value || '');
  for (const pattern of patterns) {
    const regex = compilePattern(pattern);
    if (regex && regex.test(text)) return true;
  }
  return false;
}

function matchesSubstringPatternList(value, patterns) {
  if (!Array.isArray(patterns)) return false;
  const text = String(value || '');
  for (const pattern of patterns) {
    const raw = String(pattern || '').trim();
    if (!raw) continue;
    const key = 'sub:' + raw;
    let regex = patternCache.get(key);
    if (!regex) {
      try { regex = new RegExp(escapeRegex(raw).replace(/\\\*/g, '.*'), 'iu'); }
      catch { regex = new RegExp(escapeRegex(raw), 'iu'); }
      if (patternCache.size >= 256) patternCache.clear();
      patternCache.set(key, regex);
    }
    if (regex.test(text)) return true;
  }
  return false;
}

function toolNameFromCall(call) {
  return String(call?.fingerprint || '').split(':', 1)[0] || '';
}

function denySecurity(guard, state, agent, name, args, callId, code, detail) {
  guard.metrics.totalViolations = (guard.metrics.totalViolations || 0) + 1;
  guard.metrics.byCode[code] = (guard.metrics.byCode[code] || 0) + 1;
  guard.metrics.lastViolation = {
    code,
    tool: String(name),
    timestamp: Date.now(),
    turn: state?.turn,
    reason: detail,
  };
  guard.recordIncident(agent, code, detail, name, state);
  if (guard.isDryRunActive?.() ?? guard.config.dryRunMode) return undefined;
  return formatViolationGuidance(code, detail, name, guard.config);
}

export function resolveCircuitKey(toolName) {
  const name = String(toolName || '');
  const parts = name.split('__');
  if (parts.length >= 3 && parts[0] === 'mcp' && parts[1]) return 'mcp__' + parts[1] + '__*';
  return name;
}

export function isInfraOrTransportError(outcome) {
  if (!outcome || outcome.successful) return false;
  const value = outcome.errorValue;
  if (value === null || value === undefined) return false;
  let text;
  if (typeof value === 'string') text = value;
  else {
    try { text = JSON.stringify(value); } catch { text = String(value); }
  }
  return INFRA_ERROR_RE.test(String(text || '').slice(0, 4096));
}

export function isSideEffectCall(config, name, args) {
  if (matchesPatternList(name, config?.sideEffectTools)) return true;
  if (!Array.isArray(config?.sideEffectShellPatterns) || config.sideEffectShellPatterns.length === 0) return false;
  if (!SHELL_TOOL_RE.test(String(name || ''))) return false;
  const command = args?.command ?? args?.cmd ?? args?.script ?? args?.input ?? '';
  const text = typeof command === 'string' ? command : JSON.stringify(command);
  return matchesSubstringPatternList(text, config.sideEffectShellPatterns);
}

export function resolveDelegationDepth(agent) {
  const candidates = [
    agent?.delegationDepth, agent?.depth, agent?.recursionDepth,
    agent?.session?.delegationDepth, agent?.session?.depth,
  ];
  for (const value of candidates) {
    if (value !== undefined && value !== null && Number.isFinite(Number(value))) return Number(value);
  }
  if (agent && typeof agent === 'object' && (agent.parentSessionId || agent.session?.parentSessionId)) return 1;
  return 0;
}

export function delegationPromptHash(args) {
  if (args === null || args === undefined) return 'sha256:' + createHash('sha256').update('').digest('hex');
  const source = typeof args === 'string' ? args : (args.prompt ?? args.task ?? args.description ?? args.message ?? args.instructions ?? args.input);
  let normalized;
  if (typeof source === 'string') normalized = source;
  else {
    try { normalized = JSON.stringify(source ?? args); } catch { normalized = String(source ?? args); }
  }
  normalized = normalized.toLowerCase().replace(/\s+/gu, ' ').trim();
  return 'sha256:' + createHash('sha256').update(normalized).digest('hex');
}

export function createSecurityGuardState() {
  return {
    sideEffectCallCount: 0,
    sideEffectSeen: new Map(),
    sideEffectErrorStreaks: new Map(),
    delegationCount: 0,
    delegationPromptHashes: new Set(),
  };
}

export function resetSecurityGuardState(state) {
  if (!state) return;
  state.sideEffectCallCount = 0;
  state.sideEffectSeen = new Map();
  state.sideEffectErrorStreaks = new Map();
  state.delegationCount = 0;
  state.delegationPromptHashes = new Set();
}

function errorSignature(outcome) {
  const value = outcome?.errorValue;
  if (value === null || value === undefined) return 'UNKNOWN';
  if (typeof value === 'string') return value.slice(0, 256);
  try { return JSON.stringify(value).slice(0, 256); } catch { return String(value).slice(0, 256); }
}

export function checkSecurityGuards(guard, state, agent, name, args, callId) {
  const config = guard.config;
  const tool = String(name || '');
  const circuitKey = resolveCircuitKey(tool);
  const until = guard.quarantine?.get(circuitKey);
  if (until !== undefined && guard.now() < until) {
    const remaining = Math.max(1, Math.ceil((until - guard.now()) / 1000));
    const result = denySecurity(guard, 
      state, agent, name, args, callId, 'LOOP_GUARD_TOOL_QUARANTINE',
      `service/tool "${circuitKey}" is quarantined after repeated infrastructure errors (${remaining}s remaining); continue without it or inform the user`,
    );
    if (result !== undefined) return { result };
  }

  const sideEffect = isSideEffectCall(config, name, args);
  if (sideEffect) {
    const fingerprint = callRepeatFingerprint(name, args);
    const duplicates = state.sideEffectSeen?.get(fingerprint) || 0;
    const maxDuplicates = config.maxSideEffectDuplicates ?? 1;
    const maxCalls = config.maxSideEffectCallsPerTurn ?? 5;
    const errorStreak = state.sideEffectErrorStreaks?.get(tool);
    const blocked = (maxDuplicates > 0 && duplicates >= maxDuplicates)
      || (maxCalls > 0 && (state.sideEffectCallCount || 0) >= maxCalls)
      || (errorStreak && errorStreak.count >= 2);
    if (blocked) {
      const reason = duplicates >= maxDuplicates
        ? `duplicate high-risk side-effect call "${tool}" blocked immediately`
        : (state.sideEffectCallCount >= maxCalls ? `side-effect call budget exceeded for "${tool}" (${maxCalls} per turn)` : `high-risk tool "${tool}" failed twice with the same error`);
      const result = denySecurity(guard, state, agent, name, args, callId, 'LOOP_GUARD_SIDE_EFFECT_LIMIT', 'high-risk side-effect guard: ' + reason);
      if (result !== undefined) return { result, sideEffect };
    }
    if (!state.sideEffectSeen) state.sideEffectSeen = new Map();
    state.sideEffectCallCount = (state.sideEffectCallCount || 0) + 1;
    state.sideEffectSeen.set(fingerprint, duplicates + 1);
  }

  const delegationNames = Array.isArray(config.delegationToolNames) && config.delegationToolNames.length > 0
    ? config.delegationToolNames : DEFAULT_DELEGATION_TOOLS;
  const delegation = matchesPatternList(tool, delegationNames);
  if (delegation) {
    const maxDepth = config.maxDelegationDepth ?? 3;
    const depth = resolveDelegationDepth(agent);
    if (maxDepth > 0 && depth >= maxDepth) {
      const result = denySecurity(guard, state, agent, name, args, callId, 'LOOP_GUARD_DELEGATION_LOOP', `delegation recursion depth ${depth} reached maxDelegationDepth ${maxDepth}`);
      if (result !== undefined) return { result, sideEffect, delegation };
    }
    const maxDelegations = config.maxDelegationsPerTurn ?? 8;
    if (maxDelegations > 0 && (state.delegationCount || 0) >= maxDelegations) {
      const result = denySecurity(guard, state, agent, name, args, callId, 'LOOP_GUARD_DELEGATION_LOOP', `delegation limit reached (${maxDelegations} per turn); stop spawning subagents and finish or summarize`);
      if (result !== undefined) return { result, sideEffect, delegation };
    }
    const hash = delegationPromptHash(args);
    if (state.delegationPromptHashes?.has(hash)) {
      const result = denySecurity(guard, state, agent, name, args, callId, 'LOOP_GUARD_DELEGATION_LOOP', 'duplicate subagent delegation prompt detected in this turn; reuse the previous result instead of spawning again');
      if (result !== undefined) return { result, sideEffect, delegation };
    }
    state.delegationCount = (state.delegationCount || 0) + 1;
    if (!state.delegationPromptHashes) state.delegationPromptHashes = new Set();
    state.delegationPromptHashes.add(hash);
  }
  return { sideEffect, delegation };
}

export function recordSecurityOutcome(guard, state, call, outcome) {
  if (!call) return;
  const tool = toolNameFromCall(call);
  if (tool) {
    const key = resolveCircuitKey(tool);
    if (!guard.quarantine) guard.quarantine = new Map();
    if (!guard.toolErrorCounts) guard.toolErrorCounts = new Map();
    if (outcome?.successful) {
      guard.toolErrorCounts.delete(key);
    } else if (isInfraOrTransportError(outcome)) {
      const threshold = guard.config.toolQuarantineErrorThreshold ?? 3;
      if (threshold > 0) {
        const next = (guard.toolErrorCounts.get(key) || 0) + 1;
        if (next >= threshold) {
          const seconds = Math.min(1800, Math.max(1, guard.config.toolQuarantineSec ?? 120));
          guard.quarantine.set(key, guard.now() + seconds * 1000);
          guard.toolErrorCounts.delete(key);
        } else {
          guard.toolErrorCounts.set(key, next);
        }
      }
    }
  }
  if (call.sideEffect && state) {
    if (!state.sideEffectErrorStreaks) state.sideEffectErrorStreaks = new Map();
    if (outcome?.successful) {
      state.sideEffectErrorStreaks.delete(tool);
    } else {
      const signature = errorSignature(outcome);
      const prior = state.sideEffectErrorStreaks.get(tool);
      state.sideEffectErrorStreaks.set(tool, prior && prior.signature === signature
        ? { signature, count: prior.count + 1 }
        : { signature, count: 1 });
    }
  }
}
