import {
  isDefaultStopRequest,
  detectOscillation,
  compilePseudoToolPatterns,
  isPseudoToolCallText,
  positiveInteger,
  nonNegativeInteger,
  hasStopRequest,
  callFingerprint,
  callRepeatFingerprint,
  safeCallSummary,
  outcomeFromExecution,
  normalizeErrorSignature,
  formatSteeringAdvice,
  formatViolationGuidance,
  rawResultValue,
} from './guard-helpers.js';
import { normalizeSessionMemoryConfig, maybeRecordCrossTurnDeadEnd, checkCrossTurnMemory, checkAmnesiaReread, recordSessionMemoryOutcomeForAgent, markSessionCompaction } from './session-memory-guard.js';
import { compileContextPresetRulesInto, normalizeContextPresetRules, resolveEffectiveConfig } from './context-preset-guard.js';
import { normalizeCustomRules, compileCustomRulesInto, checkCustomRulesGuard } from './custom-rules.js';
import { applyOverride as applyOverrideImpl, getOverrideStatus as getOverrideStatusImpl, isSnoozeOverrideActive, disposeOverrideState } from './override-control.js';
import { normalizeReflexiveConfig, checkReflexiveLoopGuard, recordReflexiveLoopOutcome } from './reflexive-loop-guard.js';
import { normalizeAuditConfig, compileAuditConfigInto, flushAuditSink } from './audit-sink.js';
import {
  checkAdvancedGuards,
  createAdvancedGuardState,
  normalizeAdvancedGuardConfig,
  prepareAdvancedCall,
  recordAdvancedOutcome,
  resetAdvancedGuardState,
  rollbackAdvancedReservation,
} from './advanced-guards.js';
import {
  recordIncident as recordIncidentImpl,
  recordExternalViolation as recordExternalViolationImpl,
  getTelemetry as getTelemetryImpl,
  resetTelemetry as resetTelemetryImpl,
} from './guard-telemetry.js';
import { parsePerToolLimits } from './budget-quota-guard.js';
import {
  classifyToolAction,
  extractTargetKey,
  checkTargetQuota,
  recordTargetOutcome,
  handleTargetViolation,
  redactTelemetryText,
  decrementReservations,
} from './target-quota-guard.js';
export * from './guard-helpers.js';
export * from './target-quota-guard.js';
function cleanStringList(list, fallback = []) {
  return Array.isArray(list) ? list.filter((n) => typeof n === 'string' && n.trim() !== '').map((n) => n.trim()) : fallback;
}
export class LoopGuardState {
  constructor(config = {}) {
    const progressToolNames = cleanStringList(config.progressToolNames, ['todo_write']);
    const strictTools = cleanStringList(config.strictTools, []);
    const stopPatterns = cleanStringList(config.stopPatterns, []);
    this.config = {
      ...config, maxToolAttemptsPerTurn: nonNegativeInteger(config.maxToolAttemptsPerTurn, 64), maxProgressToolCallsPerTurn: positiveInteger(config.maxProgressToolCallsPerTurn, 16), maxCallsPerRepeatGroup: positiveInteger(config.maxCallsPerRepeatGroup, 5),
      strictToolLimit: positiveInteger(config.strictToolLimit, 3), dryRunMode: Boolean(config.dryRunMode), blockExactDuplicates: config.blockExactDuplicates !== undefined ? Boolean(config.blockExactDuplicates) : true, stopPatterns,
      pseudoToolCallThreshold: nonNegativeInteger(config.pseudoToolCallThreshold, 3), pseudoToolCallPatterns: Array.isArray(config.pseudoToolCallPatterns) ? config.pseudoToolCallPatterns : [],
      oscillationDetection: config.oscillationDetection !== undefined ? Boolean(config.oscillationDetection) : true, maxOscillationRepeats: positiveInteger(config.maxOscillationRepeats, 3),
      errorThrashingGuard: config.errorThrashingGuard !== undefined ? Boolean(config.errorThrashingGuard) : true, maxConsecutiveFailures: positiveInteger(config.maxConsecutiveFailures, 4), adaptiveSteering: Boolean(config.adaptiveSteering),
      targetQuotaGuard: config.targetQuotaGuard !== undefined ? Boolean(config.targetQuotaGuard) : true, maxUnchangedReadsPerTarget: config.maxUnchangedReadsPerTarget !== undefined ? positiveInteger(config.maxUnchangedReadsPerTarget, 3) : 3,
      maxReadsPerTarget: positiveInteger(config.maxReadsPerTarget, 6), maxEditsPerTarget: positiveInteger(config.maxEditsPerTarget, 8), maxTargetAttempts: positiveInteger(config.maxTargetAttempts, 12),
      maxTargetDenialsBeforeEscalation: positiveInteger(config.maxTargetDenialsBeforeEscalation, 3), contextPresetRules: normalizeContextPresetRules(config.contextPresetRules, []), customRules: normalizeCustomRules(config.customRules, []), ...normalizeReflexiveConfig(config), ...normalizeAuditConfig(config),
      ...normalizeSessionMemoryConfig(config), ...normalizeAdvancedGuardConfig(config),
    };
    this.stopPatterns = stopPatterns;
    this.pseudoPatterns = this.config.pseudoToolCallPatterns;
    this.compiledPseudoPatterns = compilePseudoToolPatterns(this.pseudoPatterns);
    this.logger = config.logger;
    this.onViolation = typeof config.onViolation === 'function' ? config.onViolation : undefined;
    this.progressToolNames = new Set(progressToolNames);
    this.strictTools = new Set(strictTools);
    this.byAgent = new Map();
    this.objectKeys = new WeakMap();
    this.nextObjectKey = 1;
    this.incidents = [];
    this.now = typeof config.now === 'function' ? config.now : () => Date.now();
    this.quarantine = new Map();
    this.toolErrorCounts = new Map(); this.snoozeUntilMs = 0; this.snoozeTimer = null;
    this.sessionMemory = new Map();
    const perTool = parsePerToolLimits(this.config.perToolLimits);
    this.perToolLimits = perTool.rules;
    this.perToolLimitErrors = perTool.errors;
    this.contextPresetRuleErrors = compileContextPresetRulesInto(this, this.config.contextPresetRules);
    this.customRuleErrors = compileCustomRulesInto(this, this.config.customRules);
    this.auditConfigErrors = compileAuditConfigInto(this);
    if (perTool.errors.length || this.contextPresetRuleErrors.length || this.customRuleErrors.length || this.auditConfigErrors.length) this.logger?.warn?.('dsh-agent-loop-guard: ' + [...perTool.errors, ...this.contextPresetRuleErrors, ...this.customRuleErrors, ...this.auditConfigErrors].join('; '));
    this.metrics = {
      totalViolations: 0, totalTruncations: 0, steeredCount: 0, totalOverrides: 0,
      byCode: {
        LOOP_GUARD_STOP: 0, LOOP_GUARD_DUPLICATE: 0, LOOP_GUARD_REPEAT: 0, LOOP_GUARD_LIMIT: 0, LOOP_GUARD_PROGRESS_LIMIT: 0, LOOP_GUARD_OUTPUT: 0, LOOP_GUARD_PSEUDO_TOOL_CALL: 0, LOOP_GUARD_OSCILLATION: 0, LOOP_GUARD_PAYLOAD_TRUNCATED: 0, LOOP_GUARD_ERROR_THRASHING: 0,
        LOOP_GUARD_STEER: 0, LOOP_GUARD_TARGET_QUOTA: 0, LOOP_GUARD_UNREFRESHED_READ: 0, LOOP_GUARD_STAGNATION: 0, LOOP_GUARD_NEAR_DUPLICATE: 0, LOOP_GUARD_EDIT_OSCILLATION: 0,
        LOOP_GUARD_SCHEMA_THRASHING: 0, LOOP_GUARD_WRITE_CHURN: 0, LOOP_GUARD_REASONING_LOOP: 0, LOOP_GUARD_REASONING_BUDGET: 0, LOOP_GUARD_SIDE_EFFECT_LIMIT: 0, LOOP_GUARD_TOOL_QUARANTINE: 0, LOOP_GUARD_DELEGATION_LOOP: 0,
        LOOP_GUARD_BUDGET_EXCEEDED: 0, LOOP_GUARD_TOOL_QUOTA: 0, LOOP_GUARD_BURST_LIMIT: 0, LOOP_GUARD_CROSS_TURN_LOOP: 0, LOOP_GUARD_AMNESIA_REREAD: 0, LOOP_GUARD_CUSTOM_RULE: 0, LOOP_GUARD_REFLEXIVE_LOOP: 0,
      },
      targetDenials: 0, lastViolation: null,
    };
  }
  updateConfig(config = {}) {
    const progressToolNames = cleanStringList(config.progressToolNames, Array.from(this.progressToolNames));
    const strictTools = cleanStringList(config.strictTools, Array.from(this.strictTools));
    this.config = {
      ...this.config, ...config, maxToolAttemptsPerTurn: nonNegativeInteger(config.maxToolAttemptsPerTurn, this.config.maxToolAttemptsPerTurn ?? 64), maxProgressToolCallsPerTurn: positiveInteger(config.maxProgressToolCallsPerTurn, this.config.maxProgressToolCallsPerTurn ?? 16),
      maxCallsPerRepeatGroup: positiveInteger(config.maxCallsPerRepeatGroup ?? config.maxCallsPerToolPerTurn, this.config.maxCallsPerRepeatGroup ?? 5), strictToolLimit: positiveInteger(config.strictToolLimit, this.config.strictToolLimit ?? 3),
      dryRunMode: config.dryRunMode !== undefined ? Boolean(config.dryRunMode) : Boolean(this.config.dryRunMode), blockExactDuplicates: config.blockExactDuplicates !== undefined ? Boolean(config.blockExactDuplicates) : this.config.blockExactDuplicates,
      errorThrashingGuard: config.errorThrashingGuard !== undefined ? Boolean(config.errorThrashingGuard) : this.config.errorThrashingGuard, maxConsecutiveFailures: positiveInteger(config.maxConsecutiveFailures, this.config.maxConsecutiveFailures ?? 4),
      adaptiveSteering: config.adaptiveSteering !== undefined ? Boolean(config.adaptiveSteering) : this.config.adaptiveSteering, targetQuotaGuard: config.targetQuotaGuard !== undefined ? Boolean(config.targetQuotaGuard) : this.config.targetQuotaGuard,
      maxUnchangedReadsPerTarget: config.maxUnchangedReadsPerTarget !== undefined ? positiveInteger(config.maxUnchangedReadsPerTarget, 3) : (this.config.maxUnchangedReadsPerTarget ?? 3),
      maxReadsPerTarget: positiveInteger(config.maxReadsPerTarget, this.config.maxReadsPerTarget ?? 6), maxEditsPerTarget: positiveInteger(config.maxEditsPerTarget, this.config.maxEditsPerTarget ?? 8),
      maxTargetAttempts: positiveInteger(config.maxTargetAttempts, this.config.maxTargetAttempts ?? 12), maxTargetDenialsBeforeEscalation: positiveInteger(config.maxTargetDenialsBeforeEscalation, this.config.maxTargetDenialsBeforeEscalation ?? 3),
      contextPresetRules: normalizeContextPresetRules(config.contextPresetRules, this.config.contextPresetRules ?? []), customRules: normalizeCustomRules(config.customRules, this.config.customRules ?? []), ...normalizeReflexiveConfig(config, this.config), ...normalizeAuditConfig(config, this.config),
      ...normalizeSessionMemoryConfig(config, this.config), ...normalizeAdvancedGuardConfig(config, this.config),
    };
    if (Array.isArray(config.stopPatterns)) {
      this.stopPatterns = cleanStringList(config.stopPatterns, []);
      this.config.stopPatterns = this.stopPatterns;
    }
    if (config.pseudoToolCallThreshold !== undefined) {
      this.config.pseudoToolCallThreshold = nonNegativeInteger(config.pseudoToolCallThreshold, this.config.pseudoToolCallThreshold ?? 3);
    }
    if (Array.isArray(config.pseudoToolCallPatterns)) {
      this.pseudoPatterns = config.pseudoToolCallPatterns;
      this.config.pseudoToolCallPatterns = this.pseudoPatterns;
      this.compiledPseudoPatterns = compilePseudoToolPatterns(this.pseudoPatterns);
    }
    if (config.oscillationDetection !== undefined) {
      this.config.oscillationDetection = Boolean(config.oscillationDetection);
    }
    if (config.maxOscillationRepeats !== undefined) {
      this.config.maxOscillationRepeats = positiveInteger(config.maxOscillationRepeats, this.config.maxOscillationRepeats ?? 3);
    }
    if (config.logger !== undefined) this.logger = config.logger;
    const perTool = parsePerToolLimits(this.config.perToolLimits);
    this.perToolLimits = perTool.rules;
    this.perToolLimitErrors = perTool.errors;
    this.contextPresetRuleErrors = compileContextPresetRulesInto(this, this.config.contextPresetRules);
    this.customRuleErrors = compileCustomRulesInto(this, this.config.customRules);
    this.auditConfigErrors = compileAuditConfigInto(this);
    if (perTool.errors.length || this.contextPresetRuleErrors.length || this.customRuleErrors.length || this.auditConfigErrors.length) this.logger?.warn?.('dsh-agent-loop-guard: ' + [...perTool.errors, ...this.contextPresetRuleErrors, ...this.customRuleErrors, ...this.auditConfigErrors].join('; '));
    this.progressToolNames = new Set(progressToolNames);
    this.strictTools = new Set(strictTools);
  }
  hasStopRequest(messages) {
    return hasStopRequest(messages, this.stopPatterns);
  }
  recordIncident(agent, code, detail, tool = '', state = null) {
    recordIncidentImpl(this, agent, code, detail, tool, state);
  }
  recordExternalViolation(code, detail, extra = {}) {
    recordExternalViolationImpl(this, code, detail, extra);
  }
  getTelemetry() {
    return getTelemetryImpl(this);
  }
  resetTelemetry() {
    resetTelemetryImpl(this);
  }
  disposeSession(sessionId) {
    if (sessionId === undefined || sessionId === null) return;
    const id = typeof sessionId === 'object' ? (sessionId.id ?? sessionId) : sessionId;
    const str = String(id);
    this.byAgent.delete('session:' + str);
    this.byAgent.delete(str);
    this.sessionMemory.delete('session:' + str);
    this.sessionMemory.delete('agent:' + str);
  }
  agentKey(agent) {
    if (agent !== null && typeof agent === 'object') {
      const sessionId = agent.session?.id ?? agent.session?.header?.id ?? agent.id;
      if (typeof sessionId === 'string' && sessionId.length > 0) return 'session:' + sessionId;
      let key = this.objectKeys.get(agent);
      if (key === undefined) {
        key = 'object:' + this.nextObjectKey++;
        this.objectKeys.set(agent, key);
      }
      return key;
    }
    if (typeof agent === 'string') {
      if (agent.startsWith('session:') || agent.startsWith('agent:') || agent.startsWith('object:')) return agent;
      if (this.byAgent.has('session:' + agent)) return 'session:' + agent;
      return 'agent:' + agent;
    }
    return 'agent:' + String(agent ?? 'unknown');
  }
  emptyState(turn = undefined) {
    return {
      turn, lastActivityMs: this.now(), lastToolName: '', steeredCount: 0, extendAttempts: 0, attemptsSinceProgress: 0, progressAttemptsSinceProgress: 0, calls: [], nextCallKey: 1, stopRequested: false, answerOnly: false, stopReason: '', blockReason: undefined, progressEpoch: 0, repeatGroups: new Map(), exactGroups: new Map(), lastResults: new Map(),
      lastProgress: undefined, lastEvidence: undefined, consecutivePseudoTurns: 0, turnRealToolCalls: 0, turnHadPseudoCall: false, turnAssistantText: '', recentCallSequence: [], consecutiveFailures: 0,
      lastErrorSignature: null, errorRepeatCount: 0, steeredCodes: new Set(), targetCallCounts: new Map(), targetReadFingerprints: new Map(), targetDenialCounts: new Map(), thrashingRecoveryGrace: false, customRuleCounts: new Map(), reflexiveChainStreak: 0, reflexiveOutputWindow: '', reflexiveOutputTool: '', ...createAdvancedGuardState(this.now()),
    };
  }
  beginTurn(agent, turn, stopRequested) {
    const key = this.agentKey(agent);
    const prior = this.byAgent.get(key);
    if (prior === undefined || prior.turn !== turn) {
      const consecutivePseudoTurns = prior ? prior.consecutivePseudoTurns : 0;
      const next = this.emptyState(turn);
      next.consecutivePseudoTurns = consecutivePseudoTurns;
      next.stopRequested = Boolean(stopRequested);
      if (stopRequested) next.blockReason = 'LOOP_GUARD_STOP';
      this.byAgent.set(key, next);
      return;
    }
    if (stopRequested) {
      prior.stopRequested = true;
      prior.blockReason = 'LOOP_GUARD_STOP';
    }
  }
  stateFor(agent) {
    const key = this.agentKey(agent);
    let state = this.byAgent.get(key);
    if (state === undefined) {
      state = this.emptyState();
      this.byAgent.set(key, state);
    }
    return state;
  }
  observeAssistantText(agent, text) {
    if (!text || typeof text !== 'string') return;
    const state = this.stateFor(agent);
    if (state.turnHadPseudoCall) return;
    state.turnAssistantText = (state.turnAssistantText + text).slice(-65536);
    const scanWindow = state.turnAssistantText.slice(-(text.length + 256));
    if (isPseudoToolCallText(scanWindow, this.compiledPseudoPatterns || this.pseudoPatterns)) {
      state.turnHadPseudoCall = true;
    }
  }
  markRealToolCall(agent) {
    const state = this.stateFor(agent);
    state.turnRealToolCalls += 1;
    state.consecutivePseudoTurns = 0;
  }
  resetForUser(agent) {
    const state = this.stateFor(agent);
    state.consecutivePseudoTurns = 0;
    state.turnHadPseudoCall = false;
    state.turnRealToolCalls = 0;
    state.turnAssistantText = '';
    state.recentCallSequence = [];
    state.answerOnly = false;
    state.stopReason = '';
    state.blockReason = undefined;
    state.consecutiveFailures = 0;
    state.lastErrorSignature = null;
    state.errorRepeatCount = 0;
    state.steeredCodes?.clear();
    state.targetCallCounts?.clear();
    state.targetReadFingerprints?.clear();
    resetAdvancedGuardState(state, this.now());
    this.sessionMemory.delete(this.agentKey(agent));
    state.amnesiaRereads = 0; state.amnesiaWarned = false;
    state.customRuleCounts?.clear(); state.reflexiveChainStreak = 0; state.reflexiveOutputWindow = '';
  }
  markCompaction(agent) {
    return markSessionCompaction(this, agent);
  }
  endTurn(agent, turnData = {}) {
    const state = this.stateFor(agent);
    state.turnAssistantText = '';
    if (this.config.pseudoToolCallThreshold <= 0) {
      state.turnHadPseudoCall = false;
      state.turnRealToolCalls = 0;
      return undefined;
    }
    if (state.turnRealToolCalls === 0 && state.turnHadPseudoCall) {
      state.consecutivePseudoTurns += 1;
      if (state.consecutivePseudoTurns >= this.config.pseudoToolCallThreshold) {
        const detail = `model completed ${state.consecutivePseudoTurns} consecutive turns outputting pseudo tool calls with 0 real tool executions`;
        return {
          hit: true, code: 'LOOP_GUARD_PSEUDO_TOOL_CALL', reason: `LOOP_GUARD_PSEUDO_TOOL_CALL: ${detail}`, count: state.consecutivePseudoTurns, detail,
        };
      }
    } else if (state.turnRealToolCalls > 0) {
      state.consecutivePseudoTurns = 0;
    }
    state.turnHadPseudoCall = false;
    state.turnRealToolCalls = 0;
    return undefined;
  }
  findCall(state, callId) {
    if (typeof callId === 'string' && callId.length > 0) {
      const exact = state.calls.findLast((call) => call.id === callId && !call.released);
      if (exact !== undefined) return exact;
    }
    return state.calls.findLast((call) => !call.released && !call.resultSeen);
  }
  handleViolation(state, agent, name, args, callId, code, detail, steerKey = code) {
    if (code === 'LOOP_GUARD_STOP' || state.answerOnly) {
      return this.violation(state, agent, name, args, callId, code, detail);
    }
    if (this.isDryRunActive()) {
      return this.violation(state, agent, name, args, callId, code, detail);
    }
    if (this.config.adaptiveSteering && !state.steeredCodes?.has(steerKey)) {
      if (!state.steeredCodes) state.steeredCodes = new Set();
      state.steeredCodes.add(steerKey); state.steeredCount = (state.steeredCount || 0) + 1;
      if (code === 'LOOP_GUARD_ERROR_THRASHING') {
        state.thrashingRecoveryGrace = true;
      }
      this.metrics.steeredCount = (this.metrics.steeredCount || 0) + 1;
      this.metrics.byCode.LOOP_GUARD_STEER = (this.metrics.byCode.LOOP_GUARD_STEER || 0) + 1;
      this.recordIncident(agent, 'LOOP_GUARD_STEER', `${code}: ${detail}`, name, state);
      const advice = formatSteeringAdvice(code, detail, name);
      return `[LOOP_GUARD_STEER] Warning: ${advice} If this pattern continues, tool execution will be terminated for this turn.`;
    }
    return this.violation(state, agent, name, args, callId, code, detail);
  }
  violation(state, agent, name, args, callId, code, detail) {
    maybeRecordCrossTurnDeadEnd(this, state, agent, code, name, args);
    this.metrics.totalViolations += 1;
    this.metrics.byCode[code] = (this.metrics.byCode[code] || 0) + 1;
    this.metrics.lastViolation = {
      code, tool: String(name), timestamp: Date.now(), turn: state.turn, effectivePreset: state.effectivePreset ?? 'global', reason: redactTelemetryText(detail),
    };
    this.recordIncident(agent, code, detail, name, state);
    const summary = safeCallSummary(name, args);
    const event = {
      code, reason: detail, callId: typeof callId === 'string' ? callId : undefined, agent: this.agentKey(agent), progressEpoch: state.progressEpoch, attemptsSinceProgress: state.attemptsSinceProgress, progressAttemptsSinceProgress: state.progressAttemptsSinceProgress,
      lastProgress: state.lastProgress, dryRun: Boolean(this.isDryRunActive()), effectivePreset: state.effectivePreset ?? 'global', ...summary,
    };
    try {
      this.onViolation?.(event);
    } catch (error) {
      this.logger?.debug?.('dsh-agent-loop-guard: onViolation callback failed: ' + (error instanceof Error ? error.message : String(error)));
    }
    if (this.isDryRunActive()) {
      return undefined;
    }
    state.answerOnly = true;
    if (!state.stopReason) state.stopReason = detail;
    if (!state.blockReason) {
      state.blockReason = code;
    }
    return formatViolationGuidance(code, detail, name, this.config);
  }
  isDryRunActive() { return Boolean(this.config.dryRunMode || isSnoozeOverrideActive(this)); }
  applyOverride(action, options = {}) { return applyOverrideImpl(this, action, options); }
  getOverrideStatus() { return getOverrideStatusImpl(this); }
  disposeOverrides() { disposeOverrideState(this); }
  flushAuditLog() { return flushAuditSink(this); }
  denyReason(agent, name, args, callId) {
    const baseConfig = this.config;
    const effective = resolveEffectiveConfig(agent, baseConfig, this.contextRules);
    const state = this.stateFor(agent);
    state.effectivePreset = effective.effectivePreset ?? baseConfig.effectivePreset ?? 'global';
    if (effective === baseConfig) return this.denyReasonInner(agent, name, args, callId);
    this.config = effective;
    try { return this.denyReasonInner(agent, name, args, callId); }
    finally { this.config = baseConfig; }
  }
  denyReasonInner(agent, name, args, callId) {
    const state = this.stateFor(agent);
    state.lastActivityMs = this.now(); state.lastToolName = String(name);
    if (state.stopRequested) {
      return this.violation(state, agent, name, args, callId, 'LOOP_GUARD_STOP', 'user requested stop; tools are disabled for this turn');
    }
    if (state.answerOnly) {
      const code = state.blockReason || 'LOOP_GUARD_STOP';
      return this.violation(state, agent, name, args, callId, code, state.stopReason || 'previous guard violation requires a text answer');
    }
    const fingerprint = callFingerprint(name, args);
    const repeatFingerprint = callRepeatFingerprint(name, args);
    const repeatGroup = state.repeatGroups.get(repeatFingerprint);
    const exactGroup = state.exactGroups.get(fingerprint);
    const repeatCount = repeatGroup?.progressEpoch === state.progressEpoch ? repeatGroup.count : 0;
    const exactCount = exactGroup?.progressEpoch === state.progressEpoch ? exactGroup.count : 0;
    const target = extractTargetKey(name, args);
    const action = classifyToolAction(name);
    const crossTurn = checkCrossTurnMemory(this, state, agent, name, args, callId, target, repeatFingerprint);
    if (crossTurn !== undefined) return crossTurn;
    const amnesia = checkAmnesiaReread(this, state, agent, name, args, callId, target, action);
    if (amnesia !== undefined) return amnesia;
    const customRule = checkCustomRulesGuard(this, state, agent, name, args, callId);
    if (customRule !== undefined) return customRule;
    const reflexive = checkReflexiveLoopGuard(this, state, agent, name, args, callId);
    if (reflexive !== undefined) return reflexive;
    const isStrictTool = this.strictTools.has(String(name));
    const maxRepeats = isStrictTool ? this.config.strictToolLimit : this.config.maxCallsPerRepeatGroup;
    if (this.config.oscillationDetection) {
      const candidateSeq = [...state.recentCallSequence, repeatFingerprint];
      const oscillation = detectOscillation(candidateSeq, this.config.maxOscillationRepeats);
      if (oscillation) {
        const cycleNames = oscillation.cycle.map((fp) => fp.split(':', 1)[0]);
        return this.handleViolation(
          state, agent, name, args, callId, 'LOOP_GUARD_OSCILLATION',
          `alternating tool execution cycle [${cycleNames.join(' ➔ ')}] repeated ${oscillation.repeats} times without productive progress`
        );
      }
    }
    if (this.config.errorThrashingGuard && (state.consecutiveFailures >= this.config.maxConsecutiveFailures || (state.errorRepeatCount >= this.config.maxConsecutiveFailures && state.lastErrorSignature))) {
      if (state.thrashingRecoveryGrace) {
        state.thrashingRecoveryGrace = false;
      } else {
        const sig = state.lastErrorSignature || 'UNKNOWN_ERROR';
        return this.handleViolation(
          state, agent, name, args, callId, 'LOOP_GUARD_ERROR_THRASHING',
          `tool calls produced ${state.consecutiveFailures} consecutive failures (signature: ${sig}) without productive progress`
        );
      }
    }
    if (this.config.blockExactDuplicates && exactCount >= 1) {
      return this.handleViolation(state, agent, name, args, callId, 'LOOP_GUARD_DUPLICATE', 'identical tool call repeated without a new result or state change after ' + exactCount + ' attempts');
    }
    if (repeatCount >= maxRepeats) {
      const code = (this.config.blockExactDuplicates && exactCount >= maxRepeats) ? 'LOOP_GUARD_DUPLICATE' : 'LOOP_GUARD_REPEAT';
      return this.handleViolation(state, agent, name, args, callId, code, 'near-identical tool call repeated without a new result or state change after ' + repeatCount + ' attempts');
    }
    const advanced = checkAdvancedGuards(this, state, agent, name, args, callId, target, action, exactCount > 0);
    if (advanced.result !== undefined) return advanced.result;
    if (this.config.targetQuotaGuard) {
      const targetCheck = checkTargetQuota(state, this.config, name, args);
      if (targetCheck) return handleTargetViolation(state, this, agent, name, args, targetCheck);
    }
    const isProgressTool = this.progressToolNames.has(String(name));
    if (isProgressTool) {
      if (state.progressAttemptsSinceProgress >= this.config.maxProgressToolCallsPerTurn + (state.extendAttempts || 0)) {
        return this.violation(state, agent, name, args, callId, 'LOOP_GUARD_PROGRESS_LIMIT', 'progress/state tool budget exhausted without productive progress');
      }
    } else if (this.config.maxToolAttemptsPerTurn > 0 && state.attemptsSinceProgress >= this.config.maxToolAttemptsPerTurn + (state.extendAttempts || 0)) {
      return this.violation(state, agent, name, args, callId, 'LOOP_GUARD_LIMIT', 'tool budget exhausted without productive progress');
    }
    const id = typeof callId === 'string' && callId.length > 0 ? callId : 'anonymous-' + String(state.nextCallKey++);
    const priorRepeat = state.repeatGroups.get(repeatFingerprint);
    const priorExact = state.exactGroups.get(fingerprint);
    state.repeatGroups.set(repeatFingerprint, {
      count: (priorRepeat?.progressEpoch === state.progressEpoch ? priorRepeat.count : 0) + 1, progressEpoch: state.progressEpoch,
    });
    state.exactGroups.set(fingerprint, {
      count: (priorExact?.progressEpoch === state.progressEpoch ? priorExact.count : 0) + 1, progressEpoch: state.progressEpoch,
    });
    if (target) {
      if (!state.targetCallCounts) state.targetCallCounts = new Map();
      const counts = state.targetCallCounts.get(target) || { read: 0, edit: 0, write: 0, delete: 0, default: 0, total: 0 };
      counts[action] = (counts[action] || 0) + 1;
      counts.total += 1;
      state.targetCallCounts.set(target, counts);
    }
    const call = {
      id, fingerprint, repeatFingerprint, isProgressTool, target, action, fuzzyTokens: advanced.fuzzyTokens, fuzzyTool: advanced.fuzzyTool, editStateHash: advanced.editStateHash, editOscillationCounted: advanced.editOscillationCounted, writeChars: advanced.writeChars,
      sideEffect: advanced.sideEffect, burstCounted: advanced.burstCounted, pending: true, committed: false, released: false, counted: true, resultSeen: false,
    };
    state.calls.push(call);
    prepareAdvancedCall(state, call);
    if (state.calls.length > 64) state.calls.shift();
    state.attemptsSinceProgress += 1;
    state.recentCallSequence.push(repeatFingerprint);
    if (state.recentCallSequence.length > 32) state.recentCallSequence.shift();
    if (isProgressTool) state.progressAttemptsSinceProgress += 1;
    return undefined;
  }
  commitCall(agent, callId) {
    const state = this.stateFor(agent);
    const call = this.findCall(state, callId);
    if (call !== undefined) {
      call.pending = false;
      call.committed = true;
    }
  }
  recordResult(agent, execution = {}, maybeResult = undefined) {
    const state = this.stateFor(agent);
    const call = this.findCall(state, execution.callId);
    if (call === undefined) return { known: false, productive: false };
    if (call.pending && !call.committed) {
      call.released = true;
      decrementReservations(state, call);
      rollbackAdvancedReservation(state, call);
      return { known: false, productive: false };
    }
    const outcome = outcomeFromExecution(execution, maybeResult);
    const rawResult = rawResultValue(execution, maybeResult);
    call.pending = false;
    call.committed = true;
    call.resultSeen = true;
    state.lastActivityMs = this.now();
    call.resultFingerprint = outcome.resultFingerprint;
    call.progressToken = outcome.progressToken;
    if (!outcome.successful) {
      state.consecutiveFailures = (state.consecutiveFailures || 0) + 1;
      const errorSig = normalizeErrorSignature(outcome.errorValue || execution?.error || maybeResult);
      if (state.lastErrorSignature === errorSig) {
        state.errorRepeatCount = (state.errorRepeatCount || 0) + 1;
      } else {
        state.lastErrorSignature = errorSig;
        state.errorRepeatCount = 1;
      }
    } else {
      state.consecutiveFailures = 0;
      state.lastErrorSignature = null;
      state.errorRepeatCount = 0;
      state.thrashingRecoveryGrace = false;
      if (state.steeredCodes) state.steeredCodes.delete('LOOP_GUARD_ERROR_THRASHING');
    }
    const prior = state.lastEvidence;
    const priorForCall = state.lastResults.get(call.repeatFingerprint);
    const resultUnchangedForCall = priorForCall !== undefined
      && priorForCall.resultFingerprint === outcome.resultFingerprint
      && priorForCall.progressToken === outcome.progressToken;
    const productive = outcome.known && outcome.successful
      && !resultUnchangedForCall
      && (prior === undefined
        || prior.resultFingerprint !== outcome.resultFingerprint
        || prior.progressToken !== outcome.progressToken);
    call.productive = productive;
    recordTargetOutcome(state, call, outcome, productive);
    recordSessionMemoryOutcomeForAgent(this, state, agent, call, outcome, rawResult);
    recordReflexiveLoopOutcome(this, state, call, outcome, rawResult);
    state.lastResults.set(call.repeatFingerprint, outcome);
    if (productive) {
      state.lastEvidence = outcome;
      state.progressEpoch += 1;
      state.attemptsSinceProgress = 0;
      state.progressAttemptsSinceProgress = 0;
      state.consecutiveFailures = 0;
      state.lastErrorSignature = null;
      state.errorRepeatCount = 0;
      state.steeredCodes?.clear();
      state.repeatGroups.clear();
      state.exactGroups.clear();
      state.recentCallSequence = [];
      state.lastProgress = {
        callId: call.id, tool: call.fingerprint.split(':', 1)[0], resultFingerprint: outcome.resultFingerprint, progressToken: outcome.progressToken,
      };
    }
    recordAdvancedOutcome(this, state, call, outcome, rawResult);
    return { known: outcome.known, productive };
  }
}
