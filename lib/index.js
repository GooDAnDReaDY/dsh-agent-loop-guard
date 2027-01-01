import Schema from '@deepseek-ai/schemastery';
import {
  LoopGuardState,
  nonNegativeInteger,
  positiveInteger,
} from './guard-state.js';
import { AssistantOutputGuardState, assistantTextFromMessage } from './assistant-output-state.js';
import { registerPluginUpdater, isTrustedTelemetryRequest } from './plugin-updater.js';
import { registerOverrideRoute } from './override-control.js';
import { registerMetricsRoute } from './metrics.js';
import { normalizeAdvancedGuardConfig } from './advanced-guards.js';
import { cancelOnReasoningHit } from './reasoning-guard.js';
export const name = '@goodandready/dsh-agent-loop-guard';
export const inject = ['tools', 'agents', 'sessions'];
export function truncateText(text, maxChars = 65536, headRatio = 0.7) {
  if (typeof text !== 'string' || text.length <= maxChars || maxChars <= 0) {
    return text;
  }
  const headChars = Math.floor(maxChars * headRatio);
  const tailChars = Math.max(0, maxChars - headChars);
  const totalKb = (text.length / 1024).toFixed(1);
  const limitKb = (maxChars / 1024).toFixed(1);
  const headKb = (headChars / 1024).toFixed(1);
  const tailKb = (tailChars / 1024).toFixed(1);
  const banner = `\n\n... [TRUNCATED: Output size (${totalKb} KB) exceeded limit (${limitKb} KB). Showing first ${headKb} KB and last ${tailKb} KB. Use line ranges, grep, head, tail, or save to file instead of dumping entire content] ...\n\n`;
  const head = text.slice(0, headChars);
  const tail = tailChars > 0 ? text.slice(-tailChars) : '';
  return head + banner + tail;
}
const DEEP_TRUNCATE_MAX_DEPTH = 6;
/**
 * Truncates oversized strings anywhere inside a JSON-like value (#177).
 * Plain objects and arrays are cloned only along the changed path; cycles,
 * non-plain objects (Buffer, Date, class instances) and the depth limit are
 * left untouched.
 */
function truncateDeep(value, maxChars, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return value.length > maxChars ? truncateText(value, maxChars) : value;
  }
  if (value === null || typeof value !== 'object' || depth >= DEEP_TRUNCATE_MAX_DEPTH) return value;
  if (seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    let clone = null;
    for (let i = 0; i < value.length; i++) {
      const next = truncateDeep(value[i], maxChars, depth + 1, seen);
      if (next !== value[i]) {
        if (!clone) clone = value.slice();
        clone[i] = next;
      }
    }
    return clone || value;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  let clone = null;
  for (const key of Object.keys(value)) {
    const next = truncateDeep(value[key], maxChars, depth + 1, seen);
    if (next !== value[key]) {
      if (!clone) clone = { ...value };
      clone[key] = next;
    }
  }
  return clone || value;
}
export function truncateExecutionResult(result, maxChars, state = null, execution = null) {
  if (!result || typeof result !== 'object' || maxChars <= 0) return result;
  let didTruncate = false;
  let truncatedValue = result.value;
  let truncatedContent = result.content;
  if (typeof result.value === 'string' && result.value.length > maxChars) {
    truncatedValue = truncateText(result.value, maxChars);
    didTruncate = true;
  } else if (result.value !== null && typeof result.value === 'object') {
    const deepValue = truncateDeep(result.value, maxChars);
    if (deepValue !== result.value) {
      truncatedValue = deepValue;
      didTruncate = true;
    }
  }
  if (Array.isArray(result.content)) {
    let clonedContent = null;
    for (let i = 0; i < result.content.length; i++) {
      const block = result.content[i];
      if (!block || typeof block !== 'object') continue;
      const deepBlock = truncateDeep(block, maxChars);
      if (deepBlock !== block) {
        if (!clonedContent) clonedContent = result.content.slice();
        clonedContent[i] = deepBlock;
        didTruncate = true;
      }
    }
    if (clonedContent) truncatedContent = clonedContent;
  }
  if (!didTruncate) return result;
  state?.recordExternalViolation?.('LOOP_GUARD_PAYLOAD_TRUNCATED', `Output truncated (exceeded ${maxChars} chars)`, {
    tool: execution?.name || 'tool',
    turn: state?.turn,
  });
  if (state?.config?.dryRunMode) return result;
  return {
    ...result,
    value: truncatedValue,
    content: truncatedContent,
  };
}
export function isVolatileRef(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value.get === 'function';
}
// Unwrap Volatile boxes before any caller reads a value. A volatile field holds a box
// rather than its value, and the Loader mutates those boxes in place.
export function plainConfig(value) {
  while (typeof value === 'function') {
    value = value();
  }
  if (isVolatileRef(value)) return plainConfig(value.get());
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(plainConfig);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plainConfig(v)]));
}
export function resolveConfig(raw) {
  const unwrapped = plainConfig(raw);
  return plainConfig(Config(unwrapped));
}
export const Config = Schema.object({
  maxToolAttemptsPerTurn: Schema.number().volatile().min(0).default(64),
  maxProgressToolCallsPerTurn: Schema.number().volatile().min(1).default(16),
  progressToolNames: Schema.array(Schema.string()).volatile().default(['todo_write']),
  maxCallsPerRepeatGroup: Schema.number().volatile().min(1).default(5),
  maxCallsPerToolPerTurn: Schema.number().volatile().min(1).default(5).description('Deprecated: legacy alias for maxCallsPerRepeatGroup'),
  strictTools: Schema.array(Schema.string()).volatile().default([]),
  strictToolLimit: Schema.number().volatile().min(1).default(3),
  blockExactDuplicates: Schema.boolean().volatile().default(true),
  dryRunMode: Schema.boolean().volatile().default(false),
  assistantOutputGuard: Schema.boolean().volatile().default(true),
  maxRepeatedAssistantLines: Schema.number().volatile().min(1).default(5),
  maxRepeatedAssistantBlocks: Schema.number().volatile().min(1).default(5),
  maxAssistantBlockChars: Schema.number().volatile().min(256).default(16_384),
  stopPatterns: Schema.array(Schema.string()).volatile().default([]),
  pseudoToolCallThreshold: Schema.number().volatile().min(0).default(3),
  pseudoToolCallPatterns: Schema.array(Schema.string()).volatile().default([]),
  oscillationDetection: Schema.boolean().volatile().default(true),
  maxOscillationRepeats: Schema.number().volatile().min(2).default(3),
  payloadBloatGuard: Schema.boolean().volatile().default(true),
  maxToolResultChars: Schema.number().volatile().min(0).default(65_536),
  errorThrashingGuard: Schema.boolean().volatile().default(true),
  maxConsecutiveFailures: Schema.number().volatile().min(2).default(4),
  adaptiveSteering: Schema.boolean().volatile().default(true),
  targetQuotaGuard: Schema.boolean().volatile().default(true),
  maxUnchangedReadsPerTarget: Schema.number().volatile().min(1).default(3),
  maxReadsPerTarget: Schema.number().volatile().min(1).default(6),
  maxEditsPerTarget: Schema.number().volatile().min(1).default(8),
  maxTargetAttempts: Schema.number().volatile().min(1).default(12),
  maxTargetDenialsBeforeEscalation: Schema.number().volatile().min(1).default(3),
  maxEmptyResultStreak: Schema.number().volatile().min(0).default(6),
  maxReadOnlyStreak: Schema.number().volatile().min(0).default(0),
  maxNearDuplicateCalls: Schema.number().volatile().min(0).default(4),
  fuzzySimilarityThreshold: Schema.number().volatile().min(0.5).max(0.99).default(0.85),
  fuzzyExemptTools: Schema.array(Schema.string()).volatile().default(['read_image']),
  maxEditOscillationsPerTarget: Schema.number().volatile().min(0).default(2),
  reasoningOutputGuard: Schema.boolean().volatile().default(true),
  maxRepeatedReasoningLines: Schema.number().volatile().min(0).default(6), maxReasoningCharsPerTurn: Schema.number().volatile().min(0).default(60_000),
  maxSchemaErrorsPerTool: Schema.number().volatile().min(0).default(3), maxWriteCharsPerTargetPerTurn: Schema.number().volatile().min(0).default(120_000),
  sideEffectTools: Schema.array(Schema.string()).volatile().default([]), sideEffectShellPatterns: Schema.array(Schema.string()).volatile().default([]),
  maxSideEffectCallsPerTurn: Schema.number().volatile().min(0).default(5), maxSideEffectDuplicates: Schema.number().volatile().min(0).default(1),
  toolQuarantineErrorThreshold: Schema.number().volatile().min(0).default(3), toolQuarantineSec: Schema.number().volatile().min(1).max(1800).default(120),
  delegationToolNames: Schema.array(Schema.string()).volatile().default(['delegate', 'subagent', 'invoke_subagent', 'spawn_agent', 'task']),
  maxDelegationsPerTurn: Schema.number().volatile().min(0).default(8), maxDelegationDepth: Schema.number().volatile().min(0).default(3),
  perToolLimits: Schema.array(Schema.string()).volatile().default([]), maxTurnToolResultChars: Schema.number().volatile().min(0).default(200_000),
  maxTurnDurationSec: Schema.number().volatile().min(0).default(0), maxParallelToolCallsPerStep: Schema.number().volatile().min(0).default(0), maxToolCallsPerMinute: Schema.number().volatile().min(0).default(60),
  crossTurnMemoryTurns: Schema.number().volatile().min(0).max(20).default(0), crossTurnMemoryTtlSec: Schema.number().volatile().min(0).default(600),
  maxPostCompactionRereads: Schema.number().volatile().min(0).default(4), compactionDigestTtlSec: Schema.number().volatile().min(0).default(900),
  contextPresetRules: Schema.array(Schema.string()).volatile().default([]),
  customRules: Schema.array(Schema.string()).volatile().default([]), maxReflexiveChainDepth: Schema.number().volatile().min(0).default(0),
  untrustedOutputTools: Schema.array(Schema.string()).volatile().default(['web_fetch', 'web_search', 'http_get', 'browser_*', 'bash']),
  auditLogPath: Schema.string().volatile().default(''), auditLogMaxBytes: Schema.number().volatile().min(0).default(1_048_576),
  alertWebhookUrl: Schema.string().volatile().default(''), enableMetricsEndpoint: Schema.boolean().volatile().default(false),
});
function callIdFromEvent(event) {
  return event?.data?.callId
    ?? event?.data?.message?.source?.callId
    ?? event?.data?.message?.source?.toolCallId;
}
function cancelForOutputLoop(ctx, session, reason) {
  let agent;
  try {
    agent = ctx.agents?.get?.(session.id);
  } catch (error) {
    ctx.logger?.warn?.('dsh-agent-loop-guard: failed to resolve agent for output guard: ' + (error instanceof Error ? error.message : String(error)));
    return;
  }
  if (agent === undefined || typeof agent.cancel !== 'function') return;
  try {
    agent.cancel(new Error(reason), { keepInbox: false });
  } catch (error) {
    ctx.logger?.warn?.('dsh-agent-loop-guard: output-loop cancellation threw: ' + (error instanceof Error ? error.message : String(error)));
  }
}
function cancelOnPseudoHit(ctx, session, hit, state = null) {
  if (!hit) return;
  const code = hit.code || 'LOOP_GUARD_PSEUDO_TOOL_CALL';
  const event = {
    code,
    reason: hit.reason,
    session: session.id,
    count: hit.count,
  };
  try {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + JSON.stringify(event));
  } catch (error) {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + code + ' session=' + session.id);
  }
  try {
    state?.recordExternalViolation?.('LOOP_GUARD_PSEUDO_TOOL_CALL', hit.reason, { tool: 'assistant/output' });
  } catch (error) {
    ctx.logger?.debug?.('dsh-agent-loop-guard: failed to record external violation: ' + (error instanceof Error ? error.message : String(error)));
  }
  if (state?.isDryRunActive?.() ?? state?.config?.dryRunMode) {
    return;
  }
  cancelForOutputLoop(ctx, session, hit.reason);
}
function cancelOnOutputHit(ctx, session, assistantState, hit, state = null) {
  if (!hit || assistantState.hasActiveTool(session.id)) return;
  const code = String(hit.reason).split(':', 1)[0];
  const event = {
    code,
    reason: hit.reason,
    session: session.id,
    count: hit.count,
    outputKind: hit.block === undefined ? 'line' : 'block',
    blockChars: typeof hit.block === 'string' ? hit.block.length : undefined,
  };
  try {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + JSON.stringify(event));
  } catch (error) {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + code + ' session=' + session.id);
  }
  try {
    state?.recordExternalViolation?.('LOOP_GUARD_OUTPUT', hit.reason, { tool: 'assistant/output' });
  } catch (error) {
    ctx.logger?.debug?.('dsh-agent-loop-guard: failed to record external violation: ' + (error instanceof Error ? error.message : String(error)));
  }
  if (state?.isDryRunActive?.() ?? state?.config?.dryRunMode) {
    return;
  }
  cancelForOutputLoop(ctx, session, hit.reason);
}
function logGuardViolation(ctx, event) {
  const safeEvent = {
    code: event.code,
    reason: event.reason,
    callId: event.callId,
    agent: event.agent,
    tool: event.tool,
    arguments: event.arguments,
    progressEpoch: event.progressEpoch,
    attemptsSinceProgress: event.attemptsSinceProgress,
    progressAttemptsSinceProgress: event.progressAttemptsSinceProgress,
    lastProgress: event.lastProgress,
    dryRun: event.dryRun,
    effectivePreset: event.effectivePreset,
  };
  try {
    const prefix = event.dryRun ? 'dsh-agent-loop-guard [DRY-RUN]: ' : 'dsh-agent-loop-guard: ';
    ctx.logger?.warn?.(prefix + event.code + ' ' + JSON.stringify(safeEvent));
  } catch (error) {
    ctx.logger?.warn?.('dsh-agent-loop-guard: ' + event.code + ' (structured log unavailable)');
  }
}
export function apply(ctx, config = {}) {
  const NS = name;
  let getConfig = () => resolveConfig(ctx.fiber?.config ?? config) ?? {};
  const syncFrom = (raw) => {
    const maxCallsPerRepeatGroup = positiveInteger(raw.maxCallsPerRepeatGroup ?? raw.maxCallsPerToolPerTurn, 5);
    const strictTools = Array.isArray(raw.strictTools)
      ? raw.strictTools.filter((t) => typeof t === 'string' && t.trim() !== '').map((t) => t.trim())
      : [];
    const stopPatterns = Array.isArray(raw.stopPatterns)
      ? raw.stopPatterns.filter((t) => typeof t === 'string' && t.trim() !== '').map((t) => t.trim())
      : [];
    const pseudoToolCallPatterns = Array.isArray(raw.pseudoToolCallPatterns)
      ? raw.pseudoToolCallPatterns.filter((t) => typeof t === 'string' && t.trim() !== '').map((t) => t.trim())
      : [];
    const advanced = normalizeAdvancedGuardConfig(raw);
    return {
      ...raw,
      ...advanced,
      reasoningOutputGuard: raw.reasoningOutputGuard !== false,
      maxRepeatedReasoningLines: nonNegativeInteger(raw.maxRepeatedReasoningLines, 6), maxReasoningCharsPerTurn: nonNegativeInteger(raw.maxReasoningCharsPerTurn, 60_000),
      sideEffectTools: Array.isArray(raw.sideEffectTools) ? raw.sideEffectTools.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      sideEffectShellPatterns: Array.isArray(raw.sideEffectShellPatterns) ? raw.sideEffectShellPatterns.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      delegationToolNames: Array.isArray(raw.delegationToolNames) && raw.delegationToolNames.length > 0 ? raw.delegationToolNames.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : ['delegate', 'subagent', 'invoke_subagent', 'spawn_agent', 'task'],
      perToolLimits: Array.isArray(raw.perToolLimits) ? raw.perToolLimits.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      contextPresetRules: Array.isArray(raw.contextPresetRules) ? raw.contextPresetRules.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      customRules: Array.isArray(raw.customRules) ? raw.customRules.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      untrustedOutputTools: Array.isArray(raw.untrustedOutputTools) ? raw.untrustedOutputTools.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : ['web_fetch', 'web_search', 'http_get', 'browser_*', 'bash'],
      auditLogPath: typeof raw.auditLogPath === 'string' ? raw.auditLogPath : '', auditLogMaxBytes: nonNegativeInteger(raw.auditLogMaxBytes, 1_048_576), alertWebhookUrl: typeof raw.alertWebhookUrl === 'string' ? raw.alertWebhookUrl : '', enableMetricsEndpoint: raw.enableMetricsEndpoint === true,
      maxToolAttemptsPerTurn: nonNegativeInteger(raw.maxToolAttemptsPerTurn, 64),
      maxProgressToolCallsPerTurn: positiveInteger(raw.maxProgressToolCallsPerTurn, 16),
      maxCallsPerRepeatGroup,
      strictTools,
      strictToolLimit: positiveInteger(raw.strictToolLimit, 3),
      dryRunMode: Boolean(raw.dryRunMode),
      blockExactDuplicates: raw.blockExactDuplicates !== false,
      assistantOutputGuard: raw.assistantOutputGuard !== false,
      maxRepeatedAssistantLines: positiveInteger(raw.maxRepeatedAssistantLines, 5),
      maxRepeatedAssistantBlocks: positiveInteger(raw.maxRepeatedAssistantBlocks, 5),
      maxAssistantBlockChars: positiveInteger(raw.maxAssistantBlockChars, 16_384),
      stopPatterns,
      pseudoToolCallThreshold: nonNegativeInteger(raw.pseudoToolCallThreshold, 3),
      pseudoToolCallPatterns,
      oscillationDetection: raw.oscillationDetection !== false,
      maxOscillationRepeats: positiveInteger(raw.maxOscillationRepeats, 3),
      payloadBloatGuard: raw.payloadBloatGuard !== false,
      maxToolResultChars: nonNegativeInteger(raw.maxToolResultChars, 65_536),
      maxTargetDenialsBeforeEscalation: positiveInteger(raw.maxTargetDenialsBeforeEscalation, 3),
    };
  };
  let raw = syncFrom(getConfig());
  const state = new LoopGuardState({
    ...raw,
    logger: ctx.logger,
    onViolation: (event) => logGuardViolation(ctx, event),
  });
  const assistantState = new AssistantOutputGuardState({
    maxRepeatedAssistantLines: raw.maxRepeatedAssistantLines,
    maxRepeatedAssistantBlocks: raw.maxRepeatedAssistantBlocks,
    maxAssistantBlockChars: raw.maxAssistantBlockChars,
  });
  const applyLiveConfig = () => {
    raw = syncFrom(getConfig());
    state.updateConfig({ ...raw, logger: ctx.logger });
    if (typeof assistantState.updateConfig === 'function') assistantState.updateConfig(raw);
  };
  if (typeof ctx.on === 'function') {
    ctx.on('loader/volatile-update', () => applyLiveConfig());
    ctx.on('app-boot/config-reload', () => applyLiveConfig());
    ctx.on('internal/update', () => applyLiveConfig());
  }
  ctx.inject(['settings'], (sctx) => {
    if (!sctx?.settings) return;
    let disposeConfigure;
    try {
      if (typeof sctx.settings.configure === 'function') {
        disposeConfigure = sctx.settings.configure({ auto: false }, ctx.fiber);
      }
    } catch (error) {
      ctx.logger?.warn?.('dsh-agent-loop-guard: settings configure failed: ' + (error instanceof Error ? error.message : String(error)));
    }
    const readLiveSettings = () => {
      try {
        if (typeof sctx.settings.describe === 'function') {
          const desc = sctx.settings.describe().find((row) => row.ns === NS);
          if (desc && desc.value && typeof desc.value === 'object') {
            return resolveConfig(desc.value);
          }
        }
      } catch (error) {
        ctx.logger?.warn?.('dsh-agent-loop-guard: settings describe failed: ' + (error instanceof Error ? error.message : String(error)));
      }
      return null;
    };
    getConfig = () => readLiveSettings() ?? resolveConfig(ctx.fiber?.config ?? config) ?? {};
    applyLiveConfig();
    const disposeDocUpdated = typeof sctx.on === 'function'
      ? sctx.on('settings/document-updated', (updatedNs) => {
          if (updatedNs === NS) {
            applyLiveConfig();
          }
        })
      : null;
    const cleanup = () => {
      if (typeof disposeConfigure === 'function') {
        try {
          disposeConfigure();
        } catch (error) {
          ctx.logger?.debug?.('dsh-agent-loop-guard: disposeConfigure error: ' + (error instanceof Error ? error.message : String(error)));
        }
      }
      if (typeof disposeDocUpdated === 'function') {
        try {
          disposeDocUpdated();
        } catch (error) {
          ctx.logger?.debug?.('dsh-agent-loop-guard: disposeDocUpdated error: ' + (error instanceof Error ? error.message : String(error)));
        }
      }
    };
    if (typeof sctx.effect === 'function') {
      sctx.effect(() => cleanup, 'dsh-agent-loop-guard: settings');
    }
  });
  // Mount updater and telemetry routes when webServer is available
  ctx.inject(['webServer'], (wctx) => {
    try {
      const mountUpdater = () => registerPluginUpdater(wctx, {
        endpoint: '/api/@goodandready/dsh-agent-loop-guard/update',
        packageName: name,
        manifestUrl: new URL('../package.json', import.meta.url),
      });
      if (typeof wctx.effect === 'function') {
        wctx.effect(mountUpdater, 'dsh-agent-loop-guard: updater');
      } else {
        mountUpdater();
      }
      const mountTelemetry = () => {
        if (typeof wctx.webServer?.register !== 'function') return () => {};
        const disposeTelemetry = wctx.webServer.register({
          kind: 'exact',
          path: '/api/@goodandready/dsh-agent-loop-guard/telemetry',
          handler: async (request, response, peer) => {
            if (!isTrustedTelemetryRequest(request, wctx, peer)) {
              response.writeHead(403, {
                'content-type': 'application/json; charset=utf-8',
                'cache-control': 'no-store',
              });
              response.end(JSON.stringify({ error: 'Rejected non-local or cross-origin telemetry request.' }));
              return;
            }
            if (request.method === 'GET' || request.method === 'HEAD') {
              const data = state.getTelemetry();
              response.writeHead(200, {
                'content-type': 'application/json; charset=utf-8',
                'cache-control': 'no-store',
              });
              response.end(request.method === 'HEAD' ? undefined : JSON.stringify(data));
              return;
            }
            if (request.method === 'POST') {
              state.resetTelemetry();
              response.writeHead(200, {
                'content-type': 'application/json; charset=utf-8',
                'cache-control': 'no-store',
              });
              response.end(JSON.stringify({ ok: true, reset: true }));
              return;
            }
            response.writeHead(405, { allow: 'GET, HEAD, POST' });
            response.end();
          },
        });
        const disposeOverride = registerOverrideRoute(wctx, state);
        const disposeMetrics = registerMetricsRoute(wctx, state);
        return () => { if (typeof disposeTelemetry === 'function') disposeTelemetry(); if (typeof disposeOverride === 'function') disposeOverride(); if (typeof disposeMetrics === 'function') disposeMetrics(); };
      };
      if (typeof wctx.effect === 'function') {
        wctx.effect(mountTelemetry, 'dsh-agent-loop-guard: telemetry');
      } else {
        mountTelemetry();
      }
    } catch (error) {
      ctx.logger?.warn?.('dsh-agent-loop-guard: webServer routes registration error: ' + (error instanceof Error ? error.message : String(error)));
    }
  });
  ctx.on('agent/pre-step', async ({ agent, turn, messages, signal }, next) => {
    const decision = await next();
    if (decision.kind === 'reject' || signal.aborted) return decision;
    state.beginTurn(agent, turn, state.hasStopRequest(messages));
    return decision;
  });
  ctx.on('tools/execute', async (execution, next) => {
    state.commitCall(execution.agent, execution.callId);
    state.markRealToolCall(execution.agent);
    const result = await next();
    if (raw.payloadBloatGuard === false || !result || (raw.maxToolResultChars ?? 65_536) <= 0) return result;
    return truncateExecutionResult(result, raw.maxToolResultChars ?? 65_536, state, execution);
  });
  ctx.on('tools/result', (execution, result) => {
    const payload = result !== undefined ? { ...execution, result } : execution;
    state.recordResult(execution?.agent, payload, result);
  });
  ctx.on('session/event', (session, event) => {
    if (typeof event.type === 'string' && /compact/i.test(event.type)) state.markCompaction(session);
    const outputGuardActive = raw.assistantOutputGuard !== false;
    const pseudoGuardActive = (raw.pseudoToolCallThreshold ?? 3) > 0;
    const reasoningGuardActive = raw.reasoningOutputGuard !== false;
    if (!outputGuardActive && !pseudoGuardActive && !reasoningGuardActive) return;
    if (event.type === 'assistant/chunk') {
      const chunk = event.data?.chunk;
      if (reasoningGuardActive && typeof chunk?.text === 'string' && /(?:reasoning|thinking|think)/i.test(String(chunk?.type || ''))) {
        const rHit = assistantState.observeReasoningDelta(session, chunk.text, event.data?.turn);
        if (rHit) cancelOnReasoningHit(ctx, session, rHit, state, cancelForOutputLoop);
        if (chunk.type !== 'text-delta') return;
      }
      if (chunk?.type === 'text-delta') {
        if (pseudoGuardActive && typeof chunk.text === 'string') {
          state.observeAssistantText(session, chunk.text);
        }
        if (reasoningGuardActive && typeof chunk.text === 'string') {
          const rHit = assistantState.observeAssistantReasoningText(session, chunk.text, event.data?.turn);
          if (rHit) cancelOnReasoningHit(ctx, session, rHit, state, cancelForOutputLoop);
        }
        if (outputGuardActive) {
          const hit = assistantState.observeText(session.id, {
            turn: event.data?.turn,
            step: event.data?.step,
            index: chunk.index,
            text: chunk.text,
          });
          cancelOnOutputHit(ctx, session, assistantState, hit, state);
        }
      } else if (chunk?.type === 'block-end' && outputGuardActive) {
        const hit = assistantState.endBlock(session.id);
        cancelOnOutputHit(ctx, session, assistantState, hit, state);
      }
      return;
    }
    if (event.type === 'assistant/message') {
      const message = event.data?.message;
      const text = assistantTextFromMessage(message);
      if (pseudoGuardActive && text) {
        state.observeAssistantText(session, text);
      }
      if (reasoningGuardActive && text) {
        const rHit = assistantState.observeAssistantReasoningText(session, text, event.data?.turn);
        if (rHit) cancelOnReasoningHit(ctx, session, rHit, state, cancelForOutputLoop);
      }
      if (outputGuardActive) {
        const hit = assistantState.observeMessage(session.id, {
          id: message?.id ?? event.seq,
          turn: event.data?.turn,
          step: event.data?.step,
          index: message?.index ?? 0,
          text,
        });
        cancelOnOutputHit(ctx, session, assistantState, hit, state);
      }
      return;
    }
    if (event.type === 'user/message') {
      if (pseudoGuardActive) state.resetForUser(session);
      if (outputGuardActive) assistantState.resetForUser(session.id);
      return;
    }
    if (event.type === 'tool/call') {
      if (pseudoGuardActive) state.markRealToolCall(session);
      if (outputGuardActive) assistantState.markToolCall(session.id, callIdFromEvent(event));
      return;
    }
    if (event.type === 'tool/result') {
      if (outputGuardActive) assistantState.markToolResult(session.id, callIdFromEvent(event));
      return;
    }
    if (event.type === 'step/end') {
      if (outputGuardActive) {
        const hit = assistantState.endStep(session.id);
        cancelOnOutputHit(ctx, session, assistantState, hit, state);
      }
      return;
    }
    if (event.type === 'turn/end') {
      if (pseudoGuardActive) {
        const pseudoHit = state.endTurn(session, event.data);
        if (pseudoHit?.hit) {
          cancelOnPseudoHit(ctx, session, pseudoHit, state);
        }
      }
      if (outputGuardActive) {
        const hit = assistantState.endTurn(session.id);
        cancelOnOutputHit(ctx, session, assistantState, hit, state);
      }
      return;
    }
  });
  ctx.on('session/disposed', (session) => {
    assistantState.dispose(session.id);
    state.disposeSession(session.id);
  });
  if (typeof ctx.on === 'function') ctx.on('dispose', () => state.disposeOverrides?.());
  return ctx.tools.guard((execution) => state.denyReason(execution.agent, execution.name, execution.arguments, execution.callId));
}
