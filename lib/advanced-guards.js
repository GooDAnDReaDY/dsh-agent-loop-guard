import { nonNegativeInteger } from './guard-helpers.js';
import { checkStagnation, createStagnationState, isEmptyOrNoProgressResult, isProgressStepCall, recordStagnationOutcome, resetStagnationState } from './stagnation-guard.js';
import { countSimilarEntries, createFuzzyState, isFuzzyEligible, isFuzzyExemptTool, normalizeFuzzyExemptTools, resetFuzzyState, recordFuzzyOutcome, tokenizeArgs, trackFuzzyCall } from './fuzzy-guard.js';
import { checkEditOscillation, createEditOscillationState, isEditOscillationAction, recordEditOscillationOutcome, resetEditOscillationState, rollbackEditOscillationReservation } from './edit-oscillation-guard.js';
import { checkSchemaThrashGuard, createSchemaThrashState, recordSchemaOutcome, resetSchemaThrashState } from './schema-thrash-guard.js';
import { checkWriteChurnGuard, createWriteChurnState, recordWriteChurnOutcome, resetWriteChurnState } from './target-quota-guard.js';
import { checkSecurityGuards, createSecurityGuardState, recordSecurityOutcome, resetSecurityGuardState } from './security-guards.js';
import { checkBurstGuard, checkToolQuotaGuard, checkTurnBudgetGuard, createBudgetQuotaState, recordBurstOutcome, recordTurnBudgetOutcome, resetBudgetQuotaState } from './budget-quota-guard.js';

export function normalizeAdvancedGuardConfig(config = {}, base = {}) {
  const threshold = Number(config.fuzzySimilarityThreshold ?? base.fuzzySimilarityThreshold ?? 0.85);
  return {
    maxEmptyResultStreak: nonNegativeInteger(config.maxEmptyResultStreak, base.maxEmptyResultStreak ?? 6),
    maxReadOnlyStreak: nonNegativeInteger(config.maxReadOnlyStreak, base.maxReadOnlyStreak ?? 0),
    maxNearDuplicateCalls: nonNegativeInteger(config.maxNearDuplicateCalls, base.maxNearDuplicateCalls ?? 4),
    fuzzySimilarityThreshold: Number.isFinite(threshold) && threshold >= 0.5 && threshold <= 0.99 ? threshold : 0.85,
    fuzzyExemptTools: normalizeFuzzyExemptTools(config.fuzzyExemptTools !== undefined ? config.fuzzyExemptTools : base.fuzzyExemptTools),
    maxEditOscillationsPerTarget: nonNegativeInteger(config.maxEditOscillationsPerTarget, base.maxEditOscillationsPerTarget ?? 2),
    maxSchemaErrorsPerTool: nonNegativeInteger(config.maxSchemaErrorsPerTool, base.maxSchemaErrorsPerTool ?? 3),
    maxWriteCharsPerTargetPerTurn: nonNegativeInteger(config.maxWriteCharsPerTargetPerTurn, base.maxWriteCharsPerTargetPerTurn ?? 120000),
    maxSideEffectCallsPerTurn: nonNegativeInteger(config.maxSideEffectCallsPerTurn, base.maxSideEffectCallsPerTurn ?? 5),
    maxSideEffectDuplicates: nonNegativeInteger(config.maxSideEffectDuplicates, base.maxSideEffectDuplicates ?? 1),
    toolQuarantineErrorThreshold: nonNegativeInteger(config.toolQuarantineErrorThreshold, base.toolQuarantineErrorThreshold ?? 3),
    toolQuarantineSec: Math.min(1800, Math.max(1, Number.isFinite(Number(config.toolQuarantineSec ?? base.toolQuarantineSec ?? 120)) ? Number(config.toolQuarantineSec ?? base.toolQuarantineSec ?? 120) : 120)),
    maxDelegationsPerTurn: nonNegativeInteger(config.maxDelegationsPerTurn, base.maxDelegationsPerTurn ?? 8),
    maxDelegationDepth: nonNegativeInteger(config.maxDelegationDepth, base.maxDelegationDepth ?? 3),
    maxTurnToolResultChars: nonNegativeInteger(config.maxTurnToolResultChars, base.maxTurnToolResultChars ?? 200000),
    maxTurnDurationSec: nonNegativeInteger(config.maxTurnDurationSec, base.maxTurnDurationSec ?? 0),
    maxParallelToolCallsPerStep: nonNegativeInteger(config.maxParallelToolCallsPerStep, base.maxParallelToolCallsPerStep ?? 0),
    maxToolCallsPerMinute: nonNegativeInteger(config.maxToolCallsPerMinute, base.maxToolCallsPerMinute ?? 60),
  };
}

export function createAdvancedGuardState(now = Date.now()) {
  return {
    ...createBudgetQuotaState(now),
    ...createStagnationState(),
    ...createFuzzyState(),
    ...createEditOscillationState(),
    ...createSchemaThrashState(),
    ...createWriteChurnState(),
    ...createSecurityGuardState(),
  };
}

export function resetAdvancedGuardState(state, now = Date.now()) {
  resetStagnationState(state);
  resetFuzzyState(state);
  resetEditOscillationState(state);
  resetSchemaThrashState(state);
  resetWriteChurnState(state);
  resetSecurityGuardState(state);
  resetBudgetQuotaState(state, now);
}

export function checkAdvancedGuards(guard, state, agent, name, args, callId, target, action, exactRepeated = false) {
  const config = guard.config;
  const turnBudgetResult = checkTurnBudgetGuard(guard, state, agent, name, args, callId);
  if (turnBudgetResult !== undefined) return { result: turnBudgetResult };
  const schemaResult = checkSchemaThrashGuard(guard, state, agent, name, args, callId);
  if (schemaResult !== undefined) return { result: schemaResult };
  const isProgressTool = guard.progressToolNames.has(String(name));
  const stagnation = !isProgressStepCall({ isProgressTool, action }) ? checkStagnation(state, config) : undefined;
  if (stagnation) {
    const result = guard.handleViolation(state, agent, name, args, callId, stagnation.code, stagnation.detail);
    if (result !== undefined) return { result };
  }

  let fuzzyTokens;
  let fuzzyTool = null;
  if ((config.maxNearDuplicateCalls ?? 4) > 0 && !exactRepeated && isFuzzyEligible({ isProgressTool, action }) && !isFuzzyExemptTool(config, name)) {
    fuzzyTokens = tokenizeArgs(args);
    fuzzyTool = String(name);
    const threshold = config.fuzzySimilarityThreshold ?? 0.85;
    const similar = countSimilarEntries(state, name, fuzzyTokens, threshold);
    if (similar + 1 >= config.maxNearDuplicateCalls) {
      const result = guard.handleViolation(
        state, agent, name, args, callId, 'LOOP_GUARD_NEAR_DUPLICATE',
        `detected ${similar + 1} near-duplicate calls of "${name}" (Jaccard similarity >= ${threshold}) without progress`,
      );
      if (result !== undefined) return { result };
    }
  }

  let editStateHash = null;
  let editOscillationCounted = false;
  if (target && isEditOscillationAction(action)) {
    const edit = checkEditOscillation(state, config, target, action, args);
    editStateHash = edit.hash;
    if (edit.revisit) {
      editOscillationCounted = true;
      const max = config.maxEditOscillationsPerTarget ?? 2;
      const steerKey = 'LOOP_GUARD_EDIT_OSCILLATION:' + target;
      const shouldSteer = Boolean(config.adaptiveSteering) && !state.steeredCodes?.has(steerKey);
      if (edit.oscillationCount >= max || shouldSteer) {
        const result = guard.handleViolation(
          state, agent, name, args, callId, 'LOOP_GUARD_EDIT_OSCILLATION',
          `target "${target}" returned to a previously edited state (${edit.oscillationCount} oscillation(s) in this turn; limit ${max})`,
          steerKey,
        );
        if (result !== undefined) return { result };
      }
    }
  }

  const write = checkWriteChurnGuard(guard, state, agent, name, args, callId, target, action);
  if (write.result !== undefined) return { result: write.result, writeChars: write.writeChars };
  const quotaResult = checkToolQuotaGuard(guard, state, agent, name, args, callId);
  if (quotaResult !== undefined) return { result: quotaResult };
  const security = checkSecurityGuards(guard, state, agent, name, args, callId);
  if (security.result !== undefined) return { result: security.result };
  const burst = checkBurstGuard(guard, state, agent, name, args, callId);
  if (burst.result !== undefined) return { result: burst.result };
  return { fuzzyTokens, fuzzyTool, editStateHash, editOscillationCounted, writeChars: write.writeChars, sideEffect: security.sideEffect, delegation: security.delegation, burstCounted: burst.counted };
}

export function prepareAdvancedCall(state, call) {
  trackFuzzyCall(state, call);
}

export function recordAdvancedOutcome(guard, state, call, outcome, resultValue) {
  const emptyResult = outcome?.known && outcome.successful ? isEmptyOrNoProgressResult(resultValue) : false;
  recordStagnationOutcome(state, call, outcome, resultValue);
  recordFuzzyOutcome(state, call, outcome, resultValue, emptyResult);
  recordEditOscillationOutcome(state, call, outcome);
  recordSchemaOutcome(state, call, outcome);
  recordWriteChurnOutcome(state, call, outcome, resultValue);
  recordSecurityOutcome(guard, state, call, outcome);
  recordTurnBudgetOutcome(state, outcome, resultValue);
  recordBurstOutcome(state, call);
}

export function rollbackAdvancedReservation(state, call) {
  const entry = call?.fuzzyEntry;
  if (entry && call.fuzzyTool) {
    const list = state?.fuzzyHistory?.get(call.fuzzyTool);
    if (Array.isArray(list)) {
      const idx = list.indexOf(entry);
      if (idx !== -1) list.splice(idx, 1);
    }
    call.fuzzyEntry = null;
  }
  rollbackEditOscillationReservation(state, call);
  recordBurstOutcome(state, call);
}
