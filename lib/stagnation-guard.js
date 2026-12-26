const NO_PROGRESS_RE = /(?:^|\b)(?:0 matches?|no matches found|no files found|nothing found|empty output)\b/iu;
const MUTATION_ACTIONS = new Set(['edit', 'write', 'delete']);

export function isEmptyOrNoProgressResult(result) {
  if (result === null || result === undefined) return true;
  if (typeof result === 'string') {
    const trimmed = result.trim();
    if (!trimmed) return true;
    if (/^(?:\[\]|\{\}|null|undefined|""|'')$/iu.test(trimmed)) return true;
    return trimmed.length <= 256 && NO_PROGRESS_RE.test(trimmed);
  }
  if (Array.isArray(result)) return result.length === 0;
  if (typeof result === 'object') return Object.keys(result).length === 0;
  return false;
}

export function isProgressStepCall(call) {
  return Boolean(call?.isProgressTool) || MUTATION_ACTIONS.has(call?.action);
}

export function createStagnationState() {
  return { emptyResultStreak: 0, readOnlyStreak: 0 };
}

export function resetStagnationState(state) {
  if (!state) return;
  state.emptyResultStreak = 0;
  state.readOnlyStreak = 0;
}

export function recordStagnationOutcome(state, call, outcome, resultValue) {
  if (!state || !call || !outcome?.known) return;
  if (!outcome.successful) return;
  if (isProgressStepCall(call)) {
    state.emptyResultStreak = 0;
    state.readOnlyStreak = 0;
    return;
  }
  if (isEmptyOrNoProgressResult(resultValue)) {
    state.emptyResultStreak = (state.emptyResultStreak || 0) + 1;
  } else {
    state.emptyResultStreak = 0;
  }
  state.readOnlyStreak = (state.readOnlyStreak || 0) + 1;
}

export function checkStagnation(state, config = {}) {
  if (!state) return undefined;
  const emptyLimit = config.maxEmptyResultStreak ?? 6;
  if (emptyLimit > 0 && (state.emptyResultStreak || 0) >= emptyLimit) {
    return {
      code: 'LOOP_GUARD_STAGNATION',
      detail: `detected ${state.emptyResultStreak} consecutive empty/no-progress tool results (limit ${emptyLimit}); change search strategy, broaden or narrow the query, or ask the user for clarification`,
    };
  }
  const readOnlyLimit = config.maxReadOnlyStreak ?? 0;
  if (readOnlyLimit > 0 && (state.readOnlyStreak || 0) >= readOnlyLimit) {
    return {
      code: 'LOOP_GUARD_STAGNATION',
      detail: `detected ${state.readOnlyStreak} consecutive read/search/inspect calls without a progress step (limit ${readOnlyLimit}); move to edits, verification, or summarize findings`,
    };
  }
  return undefined;
}
