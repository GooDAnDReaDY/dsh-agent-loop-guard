import { LoopGuardState } from './guard-state.js';
import { AssistantOutputGuardState } from './assistant-output-state.js';
import { GUARD_PRESETS } from './guard-helpers.js';
import { estimateResultChars } from './target-quota-guard.js';

const PRESET_NAMES = ['strict', 'balanced', 'autonomous'];

function buildReplayConfig(presetName, overrides) {
  const chosen = GUARD_PRESETS[presetName] || GUARD_PRESETS.balanced;
  const { name: _name, ...presetValues } = chosen;
  const custom = overrides && typeof overrides === 'object' ? overrides : {};
  return { ...presetValues, ...custom, dryRunMode: false };
}

function eventType(ev) {
  return String(ev?.type ?? ev?.kind ?? '');
}

function resultChars(value) {
  try {
    return estimateResultChars(value);
  } catch {
    return typeof value === 'string' ? value.length : 0;
  }
}

export function replayEvents(events, options = {}) {
  const list = Array.isArray(events) ? events : [];
  const presetName = options.preset || 'balanced';
  const config = buildReplayConfig(presetName, options.config);
  let clock = Number.isFinite(options.startTime) ? options.startTime : 1_700_000_000_000;
  const now = () => (clock += 1);
  const guard = new LoopGuardState({ ...config, now, logger: undefined, onViolation: undefined });
  let assistant = null;
  try {
    assistant = new AssistantOutputGuardState(config);
  } catch {
    assistant = null;
  }
  const agent = options.agent || 'replay-agent';
  const allowedCalls = new Map();
  const deniedCalls = new Set();
  let currentTurn = 0;
  let turns = 0;
  let toolCalls = 0;
  let toolResults = 0;
  let totalOutputChars = 0;
  let deniedCount = 0;
  let preventedChars = 0;
  let firstSteering = null;
  let firstHardBlock = null;
  let firstOutputBlock = null;

  for (let index = 0; index < list.length; index += 1) {
    const ev = list[index] && typeof list[index] === 'object' ? list[index] : {};
    const type = eventType(ev);
    if (type === 'turn') {
      turns += 1;
      currentTurn = Number.isFinite(ev.turn) ? ev.turn : turns;
      guard.beginTurn(agent, currentTurn, Boolean(ev.stopRequested ?? ev.stop));
      if (assistant && typeof assistant.resetForUser === 'function') {
        try { assistant.resetForUser(agent); } catch { void 0; }
      }
      continue;
    }
    if (type === 'tool_call') {
      if (Number.isFinite(ev.turn) && ev.turn !== currentTurn) {
        turns += 1;
        currentTurn = ev.turn;
        guard.beginTurn(agent, currentTurn, Boolean(ev.stopRequested ?? ev.stop));
      } else if (currentTurn === 0) {
        turns += 1;
        currentTurn = 1;
        guard.beginTurn(agent, currentTurn, false);
      }
      toolCalls += 1;
      const name = String(ev.name ?? ev.tool ?? ev.toolName ?? ev.tool_name ?? ev.data?.name ?? 'unknown');
      const args = ev.args ?? ev.arguments ?? ev.input ?? ev.data?.args ?? ev.data?.arguments ?? {};
      const callId = String(ev.callId ?? ev.call_id ?? ev.id ?? ('call-' + index));
      const denial = guard.denyReason(agent, name, args, callId);
      if (denial !== undefined) {
        deniedCount += 1;
        deniedCalls.add(callId);
        const message = String(denial);
        if (message.startsWith('[LOOP_GUARD_STEER]')) {
          if (!firstSteering) {
            firstSteering = { eventIndex: index, callId, tool: name, turn: currentTurn, messageLength: message.length, message };
          }
        } else if (!firstHardBlock) {
          const code = (/^\[([A-Z0-9_]+)\]/.exec(message) || [])[1] || 'LOOP_GUARD_BLOCK';
          firstHardBlock = { eventIndex: index, callId, tool: name, turn: currentTurn, code, reason: message, messageLength: message.length };
        }
      } else {
        allowedCalls.set(callId, { name, args });
      }
      continue;
    }
    if (type === 'tool_result') {
      toolResults += 1;
      const callId = String(ev.callId ?? ev.call_id ?? ev.id ?? '');
      const result = ev.result ?? ev.output ?? ev.data?.result ?? ev.data?.output ?? ev.text ?? ev.content ?? '';
      const chars = resultChars(result);
      totalOutputChars += chars;
      if (deniedCalls.has(callId) || (firstHardBlock && index > firstHardBlock.eventIndex)) preventedChars += chars;
      if (allowedCalls.has(callId)) {
        guard.commitCall(agent, callId);
        guard.recordResult(agent, {
          callId,
          result,
          error: ev.error,
          isError: ev.isError ?? ev.is_error,
          progressToken: ev.progressToken,
        });
        allowedCalls.delete(callId);
      }
      continue;
    }
    if (type === 'assistant_text') {
      const text = String(ev.text ?? ev.content ?? ev.data?.text ?? '');
      guard.observeAssistantText(agent, text);
      if (assistant && typeof assistant.observeText === 'function') {
        try {
          const hit = assistant.observeText(agent, { turn: currentTurn, step: ev.step ?? 0, index: ev.index ?? 0, text });
          if (hit && !firstOutputBlock) {
            firstOutputBlock = {
              eventIndex: index,
              code: String(hit.code || hit.reason || 'LOOP_GUARD_OUTPUT'),
              reason: String(hit.reason || hit.code || 'output loop'),
              messageLength: String(hit.reason || hit.code || '').length,
            };
          }
        } catch {
          void 0;
        }
      }
      continue;
    }
  }

  return {
    preset: presetName,
    events: list.length,
    turns,
    toolCalls,
    toolResults,
    deniedCalls: deniedCount,
    preventedCalls: deniedCount,
    preventedChars,
    totalOutputChars,
    totalCalls: toolCalls,
    calls: toolCalls,
    outputChars: totalOutputChars,
    preventedOutputChars: preventedChars,
    redundantCalls: deniedCount,
    firstSteering,
    firstSteer: firstSteering,
    firstBlock: firstHardBlock,
    firstHardBlock,
    firstOutputBlock,
    violations: guard.metrics.totalViolations || 0,
    steeredCount: guard.metrics.steeredCount || 0,
    byCode: { ...guard.metrics.byCode },
  };
}

export function replayTrace(events, options = {}) {
  const presetName = options.preset || 'balanced';
  const selected = replayEvents(events, { ...options, preset: presetName });
  const presets = {};
  for (const name of PRESET_NAMES) {
    presets[name] = replayEvents(events, { ...options, preset: name });
  }
  return {
    ...selected,
    selectedPreset: options.config ? 'custom' : presetName,
    presets,
    comparative: presets,
  };
}

export function formatReplayReport(report) {
  const sel = report.firstSteering ? `event #${report.firstSteering.eventIndex} (${report.firstSteering.tool})` : 'none';
  const hard = report.firstHardBlock
    ? `event #${report.firstHardBlock.eventIndex} ${report.firstHardBlock.code} (${report.firstHardBlock.tool}, ${report.firstHardBlock.messageLength} chars)`
    : 'none';
  const lines = [
    `Replay report (${report.selectedPreset || report.preset})`,
    `Events: ${report.events}, Turns: ${report.turns}, Tool calls: ${report.toolCalls}, Denied: ${report.deniedCalls}`,
    `First Smart Steering: ${sel}`,
    `First hard block: ${hard}`,
    `Prevented: ${report.preventedCalls} calls, ${report.preventedChars} output chars`,
    'Presets comparison:',
    'Preset      | Calls | Denied | First steer | Hard block | Prevented calls | Prevented chars',
  ];
  for (const name of PRESET_NAMES) {
    const r = report.presets?.[name];
    if (!r) continue;
    const steer = r.firstSteering ? String(r.firstSteering.eventIndex) : '-';
    const block = r.firstHardBlock ? `${r.firstHardBlock.code}@${r.firstHardBlock.eventIndex}` : '-';
    lines.push(`${name.padEnd(11)} | ${String(r.toolCalls).padStart(5)} | ${String(r.deniedCalls).padStart(6)} | ${steer.padStart(11)} | ${block.padEnd(10)} | ${String(r.preventedCalls).padStart(15)} | ${String(r.preventedChars).padStart(15)}`);
  }
  return lines.join('\n');
}
