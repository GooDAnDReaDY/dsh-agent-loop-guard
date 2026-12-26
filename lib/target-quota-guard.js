import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { formatSteeringAdvice } from './guard-helpers.js';

const READ_ACTIONS = new Set(['read', 'cat', 'inspect', 'fetch', 'load', 'show', 'open', 'view', 'tail', 'head']);
const EDIT_ACTIONS = new Set(['edit', 'patch', 'replace', 'modify', 'update', 'format', 'rewrite', 'insert', 'substitute']);
const WRITE_ACTIONS = new Set(['write', 'create', 'save', 'append', 'dump', 'generate', 'put', 'upload']);
const DELETE_ACTIONS = new Set(['delete', 'remove', 'unlink', 'rm', 'purge', 'destroy', 'drop', 'truncate', 'trash']);

export function classifyToolAction(name) {
  if (!name || typeof name !== 'string') return 'default';
  const clean = name.trim();
  if (!clean) return 'default';

  const tokens = clean
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  if (tokens.length === 0) return 'default';

  for (const t of tokens) {
    if (DELETE_ACTIONS.has(t)) return 'delete';
  }
  for (const t of tokens) {
    if (EDIT_ACTIONS.has(t)) return 'edit';
  }
  for (const t of tokens) {
    if (WRITE_ACTIONS.has(t)) return 'write';
  }
  for (const t of tokens) {
    if (READ_ACTIONS.has(t)) return 'read';
  }

  return 'default';
}

const REALPATH_CACHE_TTL_MS = 30000;
const REALPATH_CACHE_MAX = 500;
const realpathCache = new Map();

function readRealpathCache(probe) {
  const hit = realpathCache.get(probe);
  if (!hit) return undefined;
  if (Date.now() - hit.at > REALPATH_CACHE_TTL_MS) {
    realpathCache.delete(probe);
    return undefined;
  }
  return hit.real;
}

function writeRealpathCache(probe, real) {
  if (realpathCache.size >= REALPATH_CACHE_MAX) realpathCache.clear();
  realpathCache.set(probe, { real, at: Date.now() });
}

/** @internal test hook: current realpath cache size (#175). */
export function getTargetKeyCacheSize() {
  return realpathCache.size;
}

/** @internal test hook: reset the realpath cache (#175). */
export function clearTargetKeyCache() {
  realpathCache.clear();
}

export function extractTargetKey(name, args) {
  if (!args) return null;
  let raw = null;
  if (typeof args === 'string') {
    raw = args;
  } else if (typeof args === 'object') {
    raw = args.path ?? args.file ?? args.filePath ?? args.target ?? args.filename
      ?? args.uri ?? args.dest ?? args.destination ?? args.src ?? args.source
      ?? args.params?.path ?? args.params?.file;
  }
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let p = trimmed;
  if (p.startsWith('file://')) {
    p = p.slice(7);
    if (/^\/[a-zA-Z]:/.test(p)) {
      p = p.slice(1);
    }
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(p)) {
    return p;
  }

  p = p.replace(/\\/g, '/');
  let normalized = path.posix.normalize(p);

  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  const winDriveMatch = /^([a-zA-Z]):(\/.*)?$/.exec(normalized);
  if (winDriveMatch) {
    normalized = winDriveMatch[1].toLowerCase() + ':' + (winDriveMatch[2] || '');
  }

  try {
    const probe = path.isAbsolute(normalized) ? normalized : path.resolve(normalized);
    const cachedReal = readRealpathCache(probe);
    if (cachedReal !== undefined) {
      if (cachedReal) normalized = cachedReal;
    } else if (fs.existsSync(probe)) {
      const stat = fs.lstatSync(probe);
      let real = null;
      if (stat.isSymbolicLink()) real = fs.realpathSync(probe).replace(/\\/g, '/');
      writeRealpathCache(probe, real);
      if (real) normalized = real;
    } else {
      writeRealpathCache(probe, null);
    }
  } catch {
    writeRealpathCache(probe, null);
  }

  if (process.platform === 'win32') {
    normalized = normalized.toLowerCase();
  }

  if (normalized.length > 512) {
    normalized = normalized.slice(0, 512);
  }

  return normalized;
}

export function checkTargetQuota(state, config, name, args) {
  if (!config.targetQuotaGuard) return undefined;
  const target = extractTargetKey(name, args);
  if (!target) return undefined;

  const action = classifyToolAction(name);
  const counts = state.targetCallCounts?.get(target) || { read: 0, edit: 0, write: 0, delete: 0, default: 0, total: 0 };

  if (action === 'read' && state.targetReadFingerprints) {
    const readInfo = state.targetReadFingerprints.get(target);
    const maxUnchanged = config.maxUnchangedReadsPerTarget ?? 3;
    if (readInfo && readInfo.unchangedReReads >= maxUnchanged) {
      return {
        code: 'LOOP_GUARD_UNREFRESHED_READ',
        detail: `Target "${target}" has been read ${readInfo.unchangedReReads + 1} times without content changes. File content is already in context. Do not re-read unchanged files; proceed to process or edit, or answer the user directly.`,
        target,
        action,
        nonLatching: true,
      };
    }
  }

  const maxReads = config.maxReadsPerTarget ?? 6;
  if (action === 'read' && counts.read >= maxReads) {
    return {
      code: 'LOOP_GUARD_TARGET_QUOTA',
      detail: `Read quota (${maxReads}) exceeded for target "${target}". Cease reading this file and proceed with alternative actions or summarize findings.`,
      target,
      action,
      nonLatching: true,
    };
  }

  const maxEdits = config.maxEditsPerTarget ?? 8;
  if ((action === 'edit' || action === 'write') && (counts.edit + counts.write) >= maxEdits) {
    return {
      code: 'LOOP_GUARD_TARGET_QUOTA',
      detail: `Modification quota (${maxEdits}) exceeded for target "${target}". Repeated modifications suggest an unproductive repair loop; diagnose root cause or explain roadblock.`,
      target,
      action,
      nonLatching: true,
    };
  }

  const maxTotal = config.maxTargetAttempts ?? 12;
  if (counts.total >= maxTotal) {
    return {
      code: 'LOOP_GUARD_TARGET_QUOTA',
      detail: `Total operation quota (${maxTotal}) exceeded for target "${target}".`,
      target,
      action,
      nonLatching: true,
    };
  }

  return undefined;
}

export function recordTargetOutcome(state, call, outcome) {
  if (!call?.target) return;
  const target = call.target;
  const action = call.action;

  if (outcome?.successful && state.targetDenialCounts?.has(target)) {
    state.targetDenialCounts.delete(target);
  }

  if (action === 'read') {
    if (!state.targetReadFingerprints) state.targetReadFingerprints = new Map();
    const current = state.targetReadFingerprints.get(target);
    const fp = outcome.resultFingerprint;
    if (current && current.lastFingerprint === fp && outcome.successful) {
      current.unchangedReReads = (current.unchangedReReads || 0) + 1;
    } else {
      state.targetReadFingerprints.set(target, {
        lastFingerprint: fp,
        unchangedReReads: 0,
      });
    }
  } else if ((action === 'edit' || action === 'write') && outcome.successful) {
    if (state.targetReadFingerprints?.has(target)) {
      state.targetReadFingerprints.delete(target);
    }
  }
}

export function handleTargetViolation(state, guard, agent, name, args, check) {
  const config = guard.config;
  if (config.adaptiveSteering && !state.steeredCodes?.has(check.code)) {
    if (!state.steeredCodes) state.steeredCodes = new Set();
    state.steeredCodes.add(check.code);
    state.steeredCount = (state.steeredCount || 0) + 1;
    guard.metrics.steeredCount = (guard.metrics.steeredCount || 0) + 1;
    guard.metrics.byCode.LOOP_GUARD_STEER = (guard.metrics.byCode.LOOP_GUARD_STEER || 0) + 1;
    guard.recordIncident(agent, 'LOOP_GUARD_STEER', `${check.code}: ${check.detail}`, name, state);
    const advice = formatSteeringAdvice(check.code, check.detail, name);
    return `[LOOP_GUARD_STEER] Warning: ${advice} This operation on target is denied, but other tools and targets remain available. Repeated attempts on this target will terminate tool execution for this turn.`;
  }

  if (!state.targetDenialCounts) state.targetDenialCounts = new Map();
  const denials = (state.targetDenialCounts.get(check.target) || 0) + 1;
  state.targetDenialCounts.set(check.target, denials);
  guard.metrics.targetDenials = (guard.metrics.targetDenials || 0) + 1;

  const maxDenials = config.maxTargetDenialsBeforeEscalation ?? 3;
  if (denials >= maxDenials) {
    return guard.violation(
      state,
      agent,
      name,
      args,
      undefined,
      check.code,
      `Target "${check.target}" denial repeated ${denials} times without switching targets; escalating to text-only mode to prevent token exhaustion.`
    );
  }

  guard.metrics.totalViolations += 1;
  guard.metrics.byCode[check.code] = (guard.metrics.byCode[check.code] || 0) + 1;
  guard.metrics.lastViolation = {
    code: check.code,
    tool: String(name),
    timestamp: Date.now(),
    turn: state.turn,
    reason: redactTelemetryText(check.detail),
  };
  guard.recordIncident(agent, check.code, check.detail, name, state);
  if (guard.isDryRunActive?.() ?? config.dryRunMode) return undefined;
  return `[${check.code}] ${check.detail}`;
}

export function maskSessionId(session) {
  if (!session) return 'sess-unknown';
  const str = String(session);
  const hash = createHash('sha256').update(str).digest('hex').slice(0, 8);
  return 'sess-' + hash;
}

export function redactTelemetryText(text) {
  if (!text || typeof text !== 'string') return '';
  let sanitized = text.replace(/(?:[a-zA-Z]:[\\/](?:[^"'\s\r\n\\/]+[\\/])+)([^"'\s\r\n\\/]+)/g, '.../$1');
  sanitized = sanitized.replace(/(?:\/(?:[a-zA-Z0-9._-]+)\/)+(?:[a-zA-Z0-9._-]+\/)*([a-zA-Z0-9._-]+)/g, '.../$1');
  return sanitized;
}


export function decrementReservations(state, call) {
  if (!call || !call.counted || call.committed) return;
  state.attemptsSinceProgress = Math.max(0, state.attemptsSinceProgress - 1);
  if (call.isProgressTool) state.progressAttemptsSinceProgress = Math.max(0, state.progressAttemptsSinceProgress - 1);
  if (call.repeatFingerprint) {
    const group = state.repeatGroups.get(call.repeatFingerprint);
    if (group && group.progressEpoch === state.progressEpoch && group.count > 0) {
      group.count = Math.max(0, group.count - 1);
    }
  }
  if (call.repeatFingerprint && state.recentCallSequence.length > 0) {
    const lastIdx = state.recentCallSequence.lastIndexOf(call.repeatFingerprint);
    if (lastIdx !== -1) {
      state.recentCallSequence.splice(lastIdx, 1);
    }
  }
  if (call.fingerprint) {
    const exact = state.exactGroups.get(call.fingerprint);
    if (exact && exact.progressEpoch === state.progressEpoch && exact.count > 0) {
      exact.count = Math.max(0, exact.count - 1);
    }
  }
  if (call.target && state.targetCallCounts) {
    const counts = state.targetCallCounts.get(call.target);
    if (counts) {
      if (call.action && counts[call.action] > 0) counts[call.action] -= 1;
      if (counts.total > 0) counts.total -= 1;
    }
  }
}


export function estimateWriteChars(args) {
  if (!args) return 0;
  if (typeof args === 'string') return args.length;
  if (typeof args !== 'object') return 0;
  const params = args.params && typeof args.params === 'object' ? args.params : {};
  const candidates = [
    args.content, args.newText, args.new_string, args.newString, args.newContent, args.new_content,
    args.text, args.replacement, args.patch, args.diff, args.edits,
    params.content, params.newText, params.new_string, params.newString, params.newContent, params.patch,
  ];
  for (const value of candidates) {
    if (typeof value === 'string') return value.length;
    if (value !== null && typeof value === 'object') {
      try { return JSON.stringify(value).length; } catch { return 0; }
    }
  }
  return 0;
}

export function estimateResultChars(value) {
  if (typeof value === 'string') return value.length;
  if (value === null || value === undefined) return 0;
  if (Array.isArray(value)) {
    let total = 0;
    for (const item of value) {
      if (typeof item === 'string') total += item.length;
      else if (item && typeof item === 'object' && typeof item.text === 'string') total += item.text.length;
    }
    return total;
  }
  if (typeof value === 'object') {
    for (const key of ['content', 'text', 'value', 'output', 'result']) {
      if (typeof value[key] === 'string') return value[key].length;
    }
    try { return JSON.stringify(value).length; } catch { return 0; }
  }
  return 0;
}

export function createWriteChurnState() {
  return { targetWriteChars: new Map(), targetReadSizes: new Map() };
}

export function resetWriteChurnState(state) {
  if (!state) return;
  state.targetWriteChars = new Map();
  state.targetReadSizes = new Map();
}

export function checkWriteChurnGuard(guard, state, agent, name, args, callId, target, action) {
  if (!state || !target || (action !== 'write' && action !== 'edit')) return { writeChars: 0 };
  const writeChars = estimateWriteChars(args);
  if (writeChars <= 0) return { writeChars: 0 };
  const config = guard.config;
  const max = config.maxWriteCharsPerTargetPerTurn ?? 120000;
  if (max > 0) {
    const used = state.targetWriteChars?.get(target) || 0;
    if (used + writeChars > max) {
      const steerKey = 'LOOP_GUARD_WRITE_CHURN:' + target;
      const result = guard.handleViolation(
        state, agent, name, args, callId, 'LOOP_GUARD_WRITE_CHURN',
        `target "${target}" would exceed write budget (${used}+${writeChars} > ${max} chars in this turn); avoid repeated full-file rewrites, make smaller targeted edits or split the task`,
        steerKey,
      );
      if (result !== undefined) return { writeChars, result };
    }
  }
  if (action === 'write') {
    const readSize = state.targetReadSizes?.get(target) || 0;
    if (readSize > 4000 && writeChars > 0 && writeChars < readSize * 0.2) {
      const key = 'LOOP_GUARD_WRITE_TRUNCATION:' + target;
      if (!state.steeredCodes?.has(key)) {
        if (!state.steeredCodes) state.steeredCodes = new Set();
        state.steeredCodes.add(key);
        guard.metrics.steeredCount = (guard.metrics.steeredCount || 0) + 1;
        guard.metrics.byCode.LOOP_GUARD_STEER = (guard.metrics.byCode.LOOP_GUARD_STEER || 0) + 1;
        const detail = `Potential accidental truncation: write to "${target}" is ${writeChars} chars, more than 5x shorter than the ${readSize}-char content read this turn`;
        guard.recordIncident(agent, 'LOOP_GUARD_STEER', 'LOOP_GUARD_WRITE_TRUNCATION: ' + detail, name, state);
        if (!(guard.isDryRunActive?.() ?? config.dryRunMode)) return { writeChars, result: `[LOOP_GUARD_STEER] Warning: ${detail}. Verify the full intended content before overwriting.` };
      }
    }
  }
  return { writeChars };
}

export function recordWriteChurnOutcome(state, call, outcome, resultValue) {
  if (!state || !call?.target) return;
  if (call.action === 'read' && outcome?.successful) {
    const size = estimateResultChars(resultValue);
    if (size > 0) {
      if (!state.targetReadSizes) state.targetReadSizes = new Map();
      state.targetReadSizes.set(call.target, size);
    }
  }
  if ((call.action === 'write' || call.action === 'edit') && outcome?.successful && call.writeChars > 0) {
    if (!state.targetWriteChars) state.targetWriteChars = new Map();
    state.targetWriteChars.set(call.target, (state.targetWriteChars.get(call.target) || 0) + call.writeChars);
  }
}
