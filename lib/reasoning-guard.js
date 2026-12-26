const OPEN_TAG = '<think>';
const CLOSE_TAG = '</think>';
const SEGMENT_SPLIT = /[\r\n.!?。！？]+/u;
const MAX_PENDING = 512;
const WINDOW_LIMIT = 32;

function sessionKey(session) {
  if (typeof session === 'string' && session.length > 0) return session;
  if (session !== null && typeof session === 'object') {
    const id = session.id ?? session.session?.id ?? session.header?.id;
    if (typeof id === 'string' && id.length > 0) return id;
  }
  return String(session ?? 'unknown');
}

function partialSuffixLength(text, tag) {
  const lower = text.toLowerCase();
  const max = Math.min(tag.length - 1, lower.length);
  for (let k = max; k > 0; k--) {
    if (lower.endsWith(tag.slice(0, k))) return k;
  }
  return 0;
}

export function cancelOnReasoningHit(ctx, session, hit, state, cancelFn) {
  if (!hit) return;
  const code = String(hit.reason).split(':', 1)[0];
  try {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + JSON.stringify({ code, reason: hit.reason, session: session.id, count: hit.count }));
  } catch {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + code);
  }
  try {
    state?.recordExternalViolation?.(code, hit.reason, { tool: 'assistant/reasoning' });
  } catch (error) {
    ctx.logger?.debug?.('dsh-agent-loop-guard: failed to record reasoning violation: ' + (error instanceof Error ? error.message : String(error)));
  }
  if (state?.config?.dryRunMode) return;
  cancelFn(ctx, session, hit.reason);
}

export class ReasoningGuardState {
  constructor(config = {}) {
    this.reasoningOutputGuard = config.reasoningOutputGuard !== false;
    this.maxRepeatedReasoningLines = Number.isSafeInteger(config.maxRepeatedReasoningLines) && config.maxRepeatedReasoningLines >= 0
      ? config.maxRepeatedReasoningLines : 6;
    this.maxReasoningCharsPerTurn = Number.isSafeInteger(config.maxReasoningCharsPerTurn) && config.maxReasoningCharsPerTurn >= 0
      ? config.maxReasoningCharsPerTurn : 60_000;
    this.bySession = new Map();
  }

  updateConfig(config = {}) {
    if (config.reasoningOutputGuard !== undefined) this.reasoningOutputGuard = config.reasoningOutputGuard !== false;
    if (config.maxRepeatedReasoningLines !== undefined) {
      this.maxRepeatedReasoningLines = Number.isSafeInteger(config.maxRepeatedReasoningLines) && config.maxRepeatedReasoningLines >= 0
        ? config.maxRepeatedReasoningLines : this.maxRepeatedReasoningLines;
    }
    if (config.maxReasoningCharsPerTurn !== undefined) {
      this.maxReasoningCharsPerTurn = Number.isSafeInteger(config.maxReasoningCharsPerTurn) && config.maxReasoningCharsPerTurn >= 0
        ? config.maxReasoningCharsPerTurn : this.maxReasoningCharsPerTurn;
    }
  }

  stateFor(session) {
    const key = sessionKey(session);
    let state = this.bySession.get(key);
    if (!state) {
      state = { turn: undefined, pending: '', tagCarry: '', inThink: false, totalChars: 0, window: [], lastLine: '', repeatCount: 0, triggered: false };
      this.bySession.set(key, state);
    }
    return state;
  }

  resetFields(state) {
    state.pending = '';
    state.tagCarry = '';
    state.inThink = false;
    state.totalChars = 0;
    state.window = [];
    state.lastLine = '';
    state.repeatCount = 0;
    state.triggered = false;
  }

  resetForUser(session) {
    this.resetFields(this.stateFor(session));
  }

  resetTurn(session) {
    const state = this.stateFor(session);
    state.turn = undefined;
    this.resetFields(state);
  }

  dispose(session) {
    this.bySession.delete(sessionKey(session));
  }

  beginTurn(session, turn) {
    const state = this.stateFor(session);
    if (turn !== undefined && state.turn !== undefined && state.turn !== turn) {
      this.resetFields(state);
    }
    if (turn !== undefined) state.turn = turn;
    return state;
  }

  observeSegments(state, text) {
    state.pending += text;
    if (state.pending.length > MAX_PENDING) state.pending = state.pending.slice(-MAX_PENDING);
    const parts = state.pending.split(SEGMENT_SPLIT);
    state.pending = parts.pop() || '';
    for (const raw of parts) {
      const segment = raw.replace(/\s+/gu, ' ').trim().toLowerCase();
      if (segment.length < 8) continue;
      if (segment === state.lastLine) state.repeatCount += 1;
      else {
        state.lastLine = segment;
        state.repeatCount = 1;
      }
      state.window.push(segment);
      if (state.window.length > WINDOW_LIMIT) state.window.shift();
      let windowCount = 0;
      for (const item of state.window) {
        if (item === segment) windowCount += 1;
      }
      const count = Math.max(state.repeatCount, windowCount);
      if (count >= this.maxRepeatedReasoningLines) {
        return { count, line: segment };
      }
    }
    return undefined;
  }

  observeReasoningDelta(session, text, turn = undefined) {
    if (!this.reasoningOutputGuard || typeof text !== 'string' || text.length === 0) return undefined;
    const state = this.beginTurn(session, turn);
    if (state.triggered) return undefined;
    state.totalChars += text.length;
    if (this.maxReasoningCharsPerTurn > 0 && state.totalChars > this.maxReasoningCharsPerTurn) {
      state.triggered = true;
      return {
        count: state.totalChars,
        reason: `LOOP_GUARD_REASONING_BUDGET: reasoning output exceeded ${this.maxReasoningCharsPerTurn} chars in one turn (${state.totalChars} chars); generation cancelled and pending inbox cleared.`,
      };
    }
    if (this.maxRepeatedReasoningLines > 0) {
      const hit = this.observeSegments(state, text);
      if (hit) {
        state.triggered = true;
        return {
          count: hit.count,
          line: hit.line,
          reason: `LOOP_GUARD_REASONING_LOOP: repeated reasoning phrase detected (${hit.count}x): "${hit.line.slice(0, 80)}"; generation cancelled and pending inbox cleared.`,
        };
      }
    }
    return undefined;
  }

  observeAssistantText(session, text, turn = undefined) {
    if (!this.reasoningOutputGuard || typeof text !== 'string' || text.length === 0) return undefined;
    const state = this.beginTurn(session, turn);
    let buffer = state.tagCarry + text;
    state.tagCarry = '';
    while (buffer.length > 0) {
      if (!state.inThink) {
        const idx = buffer.toLowerCase().indexOf(OPEN_TAG);
        if (idx === -1) {
          const carry = partialSuffixLength(buffer, OPEN_TAG);
          state.tagCarry = carry > 0 ? buffer.slice(buffer.length - carry) : '';
          return undefined;
        }
        buffer = buffer.slice(idx + OPEN_TAG.length);
        state.inThink = true;
      } else {
        const idx = buffer.toLowerCase().indexOf(CLOSE_TAG);
        if (idx === -1) {
          const carry = partialSuffixLength(buffer, CLOSE_TAG);
          const emitLength = buffer.length - carry;
          const hit = emitLength > 0 ? this.observeReasoningDelta(session, buffer.slice(0, emitLength), turn) : undefined;
          state.tagCarry = carry > 0 ? buffer.slice(buffer.length - carry) : '';
          return hit;
        }
        const inner = buffer.slice(0, idx);
        buffer = buffer.slice(idx + CLOSE_TAG.length);
        state.inThink = false;
        const hit = this.observeReasoningDelta(session, inner, turn);
        if (hit) return hit;
      }
    }
    return undefined;
  }
}
