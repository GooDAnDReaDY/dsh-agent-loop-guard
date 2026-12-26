import { createHash } from 'node:crypto';

export const EDIT_HISTORY_LIMIT = 8;
const EDIT_ACTIONS = new Set(['edit', 'write']);

function normalizeEditValue(value) {
  if (typeof value === 'string') return value.replace(/\r\n?/g, '\n').trim();
  if (value === null || value === undefined) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function firstPresent(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

export function extractEditStatePayload(args) {
  if (args === null || args === undefined) return undefined;
  if (typeof args === 'string') return args;
  if (typeof args !== 'object') return String(args);
  const params = args.params && typeof args.params === 'object' ? args.params : {};
  const value = firstPresent(
    args.newText,
    args.new_string,
    args.newString,
    args.newContent,
    args.new_content,
    args.content,
    args.text,
    args.replacement,
    args.patch,
    args.diff,
    args.edits,
    params.newText,
    params.new_string,
    params.newString,
    params.newContent,
    params.new_content,
    params.content,
    params.text,
    params.patch,
  );
  return value !== undefined ? value : args;
}

export function hashEditState(args) {
  const payload = extractEditStatePayload(args);
  if (payload === undefined) return null;
  const normalized = normalizeEditValue(payload);
  if (!normalized && typeof payload !== 'string') return null;
  return 'sha256:' + createHash('sha256').update(normalized).digest('hex');
}

export function isEditOscillationAction(action) {
  return EDIT_ACTIONS.has(action);
}

export function createEditOscillationState() {
  return { targetEditHistory: new Map() };
}

export function resetEditOscillationState(state) {
  if (!state) return;
  state.targetEditHistory = new Map();
}

export function checkEditOscillation(state, config, target, action, args) {
  const limit = config?.maxEditOscillationsPerTarget ?? 2;
  if (!state || !target || limit <= 0 || !isEditOscillationAction(action)) return { hash: null, revisit: false, oscillationCount: 0 };
  const hash = hashEditState(args);
  if (!hash) return { hash: null, revisit: false, oscillationCount: 0 };
  if (!state.targetEditHistory) state.targetEditHistory = new Map();
  const entry = state.targetEditHistory.get(target) || { hashes: [], oscillationCount: 0 };
  const revisit = entry.hashes.includes(hash);
  if (revisit) entry.oscillationCount += 1;
  state.targetEditHistory.set(target, entry);
  return { hash, revisit, oscillationCount: entry.oscillationCount, entry };
}

export function recordEditOscillationOutcome(state, call, outcome) {
  if (!state || !call?.target || !call?.editStateHash || !outcome?.successful) return;
  const entry = state.targetEditHistory?.get(call.target);
  if (!entry) return;
  if (entry.hashes[entry.hashes.length - 1] !== call.editStateHash) {
    entry.hashes.push(call.editStateHash);
    while (entry.hashes.length > EDIT_HISTORY_LIMIT) entry.hashes.shift();
  }
}

export function rollbackEditOscillationReservation(state, call) {
  if (!state || !call?.target || !call?.editOscillationCounted) return;
  const entry = state.targetEditHistory?.get(call.target);
  if (entry && entry.oscillationCount > 0) entry.oscillationCount -= 1;
}
