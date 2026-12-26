const SCHEMA_ERROR_MARKERS = [
  /invalid arguments/iu,
  /validation error/iu,
  /expected (?:string|number|boolean|array|object)/iu,
  /required property/iu,
  /missing required/iu,
  /unexpected token/iu,
  /json parse/iu,
  /zoderror/iu,
  /schema/iu,
];

function toolNameFromCall(call) {
  const fingerprint = String(call?.fingerprint || '');
  return fingerprint.split(':', 1)[0] || '';
}

export function isSchemaValidationError(outcome) {
  if (!outcome || outcome.successful) return false;
  const value = outcome.errorValue;
  if (value === null || value === undefined) return false;
  let text;
  if (typeof value === 'string') text = value;
  else {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  }
  text = String(text || '').slice(0, 4096);
  return SCHEMA_ERROR_MARKERS.some((marker) => marker.test(text));
}

export function createSchemaThrashState() {
  return { schemaErrorCounts: new Map() };
}

export function resetSchemaThrashState(state) {
  if (state) state.schemaErrorCounts = new Map();
}

export function recordSchemaOutcome(state, call, outcome) {
  if (!state || !call) return;
  const tool = toolNameFromCall(call);
  if (!tool) return;
  if (!state.schemaErrorCounts) state.schemaErrorCounts = new Map();
  if (outcome?.successful) {
    state.schemaErrorCounts.delete(tool);
    state.steeredCodes?.delete?.('LOOP_GUARD_SCHEMA_THRASHING:' + tool);
    return;
  }
  if (isSchemaValidationError(outcome)) {
    state.schemaErrorCounts.set(tool, (state.schemaErrorCounts.get(tool) || 0) + 1);
  }
}

export function checkSchemaThrashGuard(guard, state, agent, name, args, callId) {
  const max = guard.config.maxSchemaErrorsPerTool ?? 3;
  if (!max || max <= 0) return undefined;
  const tool = String(name);
  const count = state.schemaErrorCounts?.get(tool) || 0;
  if (count <= 0) return undefined;
  const steerKey = 'LOOP_GUARD_SCHEMA_THRASHING:' + tool;
  if (count >= max || (guard.config.adaptiveSteering && count >= max - 1)) {
    return guard.handleViolation(
      state,
      agent,
      name,
      args,
      callId,
      'LOOP_GUARD_SCHEMA_THRASHING',
      `tool "${tool}" failed argument schema validation ${count} time(s) (limit ${max}); re-read the tool schema, verify required parameters and argument types before retrying`,
      steerKey,
    );
  }
  return undefined;
}
