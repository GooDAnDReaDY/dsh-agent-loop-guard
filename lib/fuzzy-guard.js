import { globMatch } from './custom-rules.js';

export const FUZZY_WINDOW_SIZE = 8;
export const FUZZY_MAX_TOKENS = 128;
export const FUZZY_MAX_ARG_CHARS = 1024;
export const DEFAULT_FUZZY_EXEMPT_TOOLS = ['read_image'];
export const FUZZY_EXEMPT_TOOLS_LIMIT = 32;
const MUTATION_ACTIONS = new Set(['edit', 'write', 'delete']);

export function normalizeFuzzyExemptTools(value, fallback = DEFAULT_FUZZY_EXEMPT_TOOLS) {
  const raw = value !== undefined ? value : fallback;
  if (!Array.isArray(raw)) return [...DEFAULT_FUZZY_EXEMPT_TOOLS];
  return raw
    .filter((x) => typeof x === 'string' && x.trim() !== '')
    .map((x) => x.trim())
    .slice(0, FUZZY_EXEMPT_TOOLS_LIMIT);
}

export function isFuzzyExemptTool(config, toolName) {
  const list = config?.fuzzyExemptTools;
  if (!Array.isArray(list) || list.length === 0) return false;
  const name = String(toolName || '');
  return list.some((pattern) => globMatch(pattern, name));
}

export function normalizeArgsText(args, maxChars = FUZZY_MAX_ARG_CHARS) {
  let raw;
  if (typeof args === 'string') raw = args;
  else if (args === null || args === undefined) raw = '';
  else {
    try {
      const seen = new WeakSet();
      raw = JSON.stringify(args, (_key, value) => {
        if (typeof value === 'string' && value.length > maxChars) return value.slice(0, maxChars);
        if (value !== null && typeof value === 'object') {
          if (seen.has(value)) return '[Circular]';
          seen.add(value);
        }
        return value;
      });
    } catch {
      raw = String(args);
    }
  }
  if (typeof raw !== 'string') raw = String(raw ?? '');
  if (raw.length > maxChars) raw = raw.slice(0, maxChars);
  return raw
    .toLowerCase()
    .replace(/(?:\d{4}-\d{2}-\d{2}(?:[t ]\d{2}:\d{2}:\d{2}(?:\.\d+)?z?)?|\b\d{6,}\b)/g, ' ')
    .replace(/[^a-z0-9\u00c0-\u024f\u0400-\u04ff]+/g, ' ')
    .trim();
}

export function tokenizeArgs(args, maxChars = FUZZY_MAX_ARG_CHARS) {
  const normalized = normalizeArgsText(args, maxChars);
  const tokens = new Set();
  if (!normalized) return tokens;
  if (normalized.length <= 3) {
    tokens.add(normalized);
    return tokens;
  }
  const limit = normalized.length - 2;
  for (let i = 0; i < limit; i++) {
    tokens.add(normalized.charCodeAt(i) * 4294967296 + normalized.charCodeAt(i + 1) * 65536 + normalized.charCodeAt(i + 2));
    if (tokens.size >= FUZZY_MAX_TOKENS) break;
  }
  return tokens;
}

export function jaccardSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  const small = a.size <= b.size ? a : b;
  const large = a.size <= b.size ? b : a;
  let intersection = 0;
  for (const token of small) {
    if (large.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

export function isFuzzyEligible(call) {
  return !call?.isProgressTool && !MUTATION_ACTIONS.has(call?.action);
}

export function countSimilarEntries(state, toolName, tokens, threshold) {
  const list = state?.fuzzyHistory?.get(String(toolName));
  if (!Array.isArray(list) || list.length === 0) return 0;
  let count = 0;
  for (const entry of list) {
    if (!entry || entry.nonProductive === false || !entry.tokens) continue;
    if (jaccardSimilarity(tokens, entry.tokens) >= threshold) count += 1;
  }
  return count;
}

export function createFuzzyState() {
  return { fuzzyHistory: new Map() };
}

export function resetFuzzyState(state) {
  if (!state) return;
  state.fuzzyHistory = new Map();
}

export function trackFuzzyCall(state, call) {
  if (!state || !call?.fuzzyTokens || !call?.fuzzyTool) return;
  if (!state.fuzzyHistory) state.fuzzyHistory = new Map();
  if (state.fuzzyHistory.size >= 64 && !state.fuzzyHistory.has(call.fuzzyTool)) {
    const oldest = state.fuzzyHistory.keys().next().value;
    if (oldest !== undefined) state.fuzzyHistory.delete(oldest);
  }
  let list = state.fuzzyHistory.get(call.fuzzyTool);
  if (!list) {
    list = [];
    state.fuzzyHistory.set(call.fuzzyTool, list);
  }
  const entry = { tokens: call.fuzzyTokens, nonProductive: null };
  list.push(entry);
  while (list.length > FUZZY_WINDOW_SIZE) list.shift();
  call.fuzzyEntry = entry;
}

export function recordFuzzyOutcome(state, call, outcome, resultValue, emptyResult) {
  if (!call?.fuzzyEntry) return;
  const failed = !outcome?.known || !outcome?.successful;
  const nonProductive = failed || !call.productive || Boolean(emptyResult);
  if (call.fuzzyEntry) call.fuzzyEntry.nonProductive = nonProductive;
}
