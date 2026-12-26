import { createHash } from 'node:crypto';
import { callRepeatFingerprint, extractTargetKey, nonNegativeInteger } from './guard-helpers.js';

const DEAD_END_CAP = 32;
const READ_DIGEST_CAP = 64;
const DEAD_END_CODES = new Set([
  'LOOP_GUARD_ERROR_THRASHING',
  'LOOP_GUARD_TARGET_QUOTA',
  'LOOP_GUARD_DUPLICATE',
  'LOOP_GUARD_OSCILLATION',
]);

export function normalizeSessionMemoryConfig(config = {}, base = {}) {
  const rawTurns = config.crossTurnMemoryTurns !== undefined ? config.crossTurnMemoryTurns : base.crossTurnMemoryTurns;
  return {
    crossTurnMemoryTurns: Math.min(20, nonNegativeInteger(rawTurns, 0)),
    crossTurnMemoryTtlSec: nonNegativeInteger(
      config.crossTurnMemoryTtlSec !== undefined ? config.crossTurnMemoryTtlSec : base.crossTurnMemoryTtlSec,
      600,
    ),
    maxPostCompactionRereads: nonNegativeInteger(
      config.maxPostCompactionRereads !== undefined ? config.maxPostCompactionRereads : base.maxPostCompactionRereads,
      4,
    ),
    compactionDigestTtlSec: nonNegativeInteger(
      config.compactionDigestTtlSec !== undefined ? config.compactionDigestTtlSec : base.compactionDigestTtlSec,
      900,
    ),
  };
}

export function createSessionMemoryState() {
  return { deadEnds: new Map(), readDigest: new Map(), compactionEpoch: 0, compactedAtMs: 0 };
}

export function resetSessionMemoryState(memory) {
  if (!memory) return;
  memory.deadEnds = new Map();
  memory.readDigest = new Map();
  memory.compactionEpoch = 0;
  memory.compactedAtMs = 0;
}

export function sessionMemoryFor(guard, agent) {
  if (!guard.sessionMemory) guard.sessionMemory = new Map();
  const key = guard.agentKey(agent);
  let memory = guard.sessionMemory.get(key);
  if (!memory) {
    memory = createSessionMemoryState();
    guard.sessionMemory.set(key, memory);
  }
  return memory;
}

function touchLru(map, key, value) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
}

function trimLru(map, cap) {
  while (map.size > cap) map.delete(map.keys().next().value);
}

export function recordCrossTurnDeadEnd(guard, state, agent, code, name, args) {
  if (!DEAD_END_CODES.has(code)) return undefined;
  const turns = guard.config?.crossTurnMemoryTurns ?? 0;
  if (!turns || turns <= 0) return undefined;
  const memory = sessionMemoryFor(guard, agent);
  const toolName = String(name || '');
  const target = extractTargetKey(toolName, args) || '';
  const repeatFingerprint = callRepeatFingerprint(toolName, args);
  const owner = target || repeatFingerprint;
  const errorSignature = state?.lastErrorSignature || '';
  const key = `${toolName}|${owner}|${errorSignature}`;
  const existing = memory.deadEnds.get(key);
  const entry = {
    key,
    toolName,
    targetKey: target,
    repeatFingerprint,
    errorSignature,
    blockedAtTurn: state?.turn,
    blockedAtMs: guard.now(),
    code,
    hits: (existing?.hits || 0) + 1,
  };
  touchLru(memory.deadEnds, key, entry);
  trimLru(memory.deadEnds, DEAD_END_CAP);
  return entry;
}

export function maybeRecordCrossTurnDeadEnd(guard, state, agent, code, name, args) {
  if (guard.isDryRunActive?.() ?? guard.config?.dryRunMode) return undefined;
  return recordCrossTurnDeadEnd(guard, state, agent, code, name, args);
}

function pruneDeadEnds(guard, state, memory) {
  const turns = guard.config?.crossTurnMemoryTurns ?? 0;
  const ttlMs = (guard.config?.crossTurnMemoryTtlSec ?? 600) * 1000;
  const now = guard.now();
  const currentTurn = Number.isFinite(state?.turn) ? state.turn : undefined;
  for (const [key, entry] of memory.deadEnds) {
    const turnExpired = turns > 0 && currentTurn !== undefined && Number.isFinite(entry.blockedAtTurn)
      && currentTurn - entry.blockedAtTurn > turns;
    const ttlExpired = ttlMs > 0 && now - entry.blockedAtMs > ttlMs;
    if (turnExpired || ttlExpired) memory.deadEnds.delete(key);
  }
}

export function checkCrossTurnMemory(guard, state, agent, name, args, callId, target, repeatFingerprint) {
  const turns = guard.config?.crossTurnMemoryTurns ?? 0;
  if (!turns || turns <= 0) return undefined;
  const memory = sessionMemoryFor(guard, agent);
  pruneDeadEnds(guard, state, memory);
  if (memory.deadEnds.size === 0) return undefined;
  const toolName = String(name || '');
  const owner = target || repeatFingerprint;
  let matchedKey = null;
  let matched = null;
  for (const [key, entry] of memory.deadEnds) {
    if (entry.toolName !== toolName) continue;
    if (target && entry.targetKey === target) { matchedKey = key; matched = entry; break; }
    if (!target && entry.repeatFingerprint === repeatFingerprint) { matchedKey = key; matched = entry; break; }
  }
  if (!matched) return undefined;
  if (Number.isFinite(state?.turn) && Number.isFinite(matched.blockedAtTurn) && state.turn === matched.blockedAtTurn) return undefined;
  if (matched.errorSignature && state?.lastErrorSignature && matched.errorSignature !== state.lastErrorSignature) return undefined;
  matched.hits += 1;
  touchLru(memory.deadEnds, matchedKey, matched);
  const detail = `cross-turn dead end: "${toolName}" on "${owner}" was already hard-blocked in turn ${matched.blockedAtTurn ?? '?'} (${matched.code})`;
  return guard.handleViolation(
    state, agent, name, args, callId, 'LOOP_GUARD_CROSS_TURN_LOOP', detail, 'LOOP_GUARD_CROSS_TURN_LOOP',
  );
}

function extractContentText(rawResult, outcome) {
  if (typeof rawResult === 'string') return rawResult;
  if (rawResult !== undefined) {
    try {
      const text = JSON.stringify(rawResult);
      if (typeof text === 'string') return text;
    } catch {
      void 0;
    }
  }
  return typeof outcome?.resultFingerprint === 'string' ? outcome.resultFingerprint : '';
}

export function hashReadContent(rawResult, outcome) {
  return createHash('sha256').update(extractContentText(rawResult, outcome)).digest('hex').slice(0, 16);
}

export function checkAmnesiaReread(guard, state, agent, name, args, callId, target, action) {
  if (action !== 'read' || !target) return undefined;
  const maxRereads = guard.config?.maxPostCompactionRereads ?? 4;
  if (!maxRereads || maxRereads <= 0) return undefined;
  const memory = sessionMemoryFor(guard, agent);
  const entry = memory.readDigest.get(target);
  if (!entry) return undefined;
  const ttlMs = (guard.config?.compactionDigestTtlSec ?? 900) * 1000;
  const now = guard.now();
  if (ttlMs > 0 && now - entry.lastReadAtMs > ttlMs) {
    memory.readDigest.delete(target);
    return undefined;
  }
  const newTurn = Number.isFinite(state?.turn) && Number.isFinite(entry.lastReadTurn) && state.turn !== entry.lastReadTurn;
  const compacted = memory.compactionEpoch > (entry.compactionEpoch || 0);
  const activeSeries = (state.amnesiaRereads || 0) > 0;
  if (!newTurn && !compacted && !activeSeries) return undefined;
  touchLru(memory.readDigest, target, entry);
  const count = (state.amnesiaRereads || 0) + 1;
  state.amnesiaRereads = count;
  const detail = `target "${target}" was already read in this session and has not changed (${entry.readCount} read(s), turn ${entry.lastReadTurn ?? '?'}); avoid re-reading unchanged files after compaction`;
  if (guard.config?.adaptiveSteering && !state.amnesiaWarned) {
    state.amnesiaWarned = true;
    const result = guard.handleViolation(
      state, agent, name, args, callId, 'LOOP_GUARD_AMNESIA_REREAD', detail, 'LOOP_GUARD_AMNESIA_REREAD',
    );
    if (result !== undefined) return result;
  }
  if (count > maxRereads) {
    return guard.violation(state, agent, name, args, callId, 'LOOP_GUARD_AMNESIA_REREAD', `${detail} (reread ${count}/${maxRereads})`);
  }
  return undefined;
}

export function recordSessionMemoryOutcomeForAgent(guard, state, agent, call, outcome, rawResult) {
  if (!call?.target) return;
  const memory = sessionMemoryFor(guard, agent);
  if (call.action === 'read' && outcome?.successful) {
    const old = memory.readDigest.get(call.target);
    const contentHash = hashReadContent(rawResult, outcome);
    touchLru(memory.readDigest, call.target, {
      contentHash,
      lastReadAtMs: guard.now(),
      readCount: (old?.readCount || 0) + 1,
      lastReadTurn: state?.turn,
      compactionEpoch: memory.compactionEpoch,
    });
    trimLru(memory.readDigest, READ_DIGEST_CAP);
    return;
  }
  if ((call.action === 'edit' || call.action === 'write' || call.action === 'delete') && outcome?.successful) {
    memory.readDigest.delete(call.target);
    for (const [key, entry] of memory.deadEnds) {
      if (entry.targetKey === call.target) memory.deadEnds.delete(key);
    }
  }
}

export function markSessionCompaction(guard, agent) {
  const memory = sessionMemoryFor(guard, agent);
  memory.compactionEpoch += 1;
  memory.compactedAtMs = guard.now();
  return memory.compactionEpoch;
}

export function clearSessionMemory(guard, agent) {
  if (!guard.sessionMemory) return;
  guard.sessionMemory.delete(guard.agentKey(agent));
}
