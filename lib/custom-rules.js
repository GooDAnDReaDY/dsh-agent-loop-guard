const MAX_RULES = 32;
const MAX_PATTERN_LENGTH = 256;
const MAX_ARGS_TEXT = 8192;

export function normalizeCustomRules(value, fallback = []) {
  if (value === undefined) return Array.isArray(fallback) ? [...fallback] : [];
  const list = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(/\n/) : []);
  return list.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.trim());
}

export function globMatch(pattern, text) {
  const p = String(pattern || '').toLowerCase();
  const s = String(text || '').toLowerCase();
  let pi = 0;
  let si = 0;
  let star = -1;
  let mark = 0;
  while (si < s.length) {
    if (pi < p.length && (p[pi] === '?' || p[pi] === s[si])) {
      pi++;
      si++;
    } else if (pi < p.length && p[pi] === '*') {
      star = pi++;
      mark = si;
    } else if (star !== -1) {
      pi = star + 1;
      si = ++mark;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '*') pi++;
  return pi === p.length;
}

export function parseCustomRules(input = []) {
  const rules = [];
  const errors = [];
  const lines = normalizeCustomRules(input, []);
  for (const raw of lines) {
    if (rules.length >= MAX_RULES) {
      errors.push(`customRules limit ${MAX_RULES} exceeded; rule ignored: "${raw.slice(0, 80)}"`);
      continue;
    }
    const parts = raw.split('|');
    if (parts.length < 3) {
      errors.push(`invalid custom rule "${raw.slice(0, 80)}": expected toolGlob | argPattern | maxCalls [| hint]`);
      continue;
    }
    const toolPattern = parts[0].trim();
    const argPattern = parts[1].trim();
    const maxCalls = Number(parts[2].trim());
    const hint = parts.slice(3).join('|').trim().slice(0, 300);
    if (!toolPattern || !argPattern) {
      errors.push(`invalid custom rule "${raw.slice(0, 80)}": tool and argument patterns are required`);
      continue;
    }
    if (toolPattern.length > MAX_PATTERN_LENGTH || argPattern.length > MAX_PATTERN_LENGTH) {
      errors.push(`invalid custom rule "${raw.slice(0, 80)}": pattern length must be <= ${MAX_PATTERN_LENGTH}`);
      continue;
    }
    if (!Number.isInteger(maxCalls) || maxCalls < 1) {
      errors.push(`invalid custom rule "${raw.slice(0, 80)}": maxCalls must be an integer >= 1`);
      continue;
    }
    rules.push({
      index: rules.length,
      raw,
      toolPattern,
      argPattern,
      maxCalls,
      hint,
      toolHasGlob: /[*?]/.test(toolPattern),
      argHasGlob: /[*?]/.test(argPattern),
    });
  }
  return { rules, errors };
}

export function compileCustomRulesInto(guard, input) {
  const parsed = parseCustomRules(input);
  guard.customRules = parsed.rules;
  return parsed.errors;
}

function collectArgStrings(value, out, depth = 0) {
  if (out.joinedLength >= MAX_ARGS_TEXT || out.values >= 64 || depth > 4) return;
  if (typeof value === 'string') {
    const text = value.slice(0, MAX_ARGS_TEXT - out.joinedLength);
    out.parts.push(text);
    out.joinedLength += text.length + 1;
    out.values += 1;
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 32)) collectArgStrings(item, out, depth + 1);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value).slice(0, 32)) collectArgStrings(item, out, depth + 1);
  }
}

function argsText(args) {
  const out = { parts: [], joinedLength: 0, values: 0 };
  collectArgStrings(args, out, 0);
  return out.parts.join('\n').slice(0, MAX_ARGS_TEXT);
}

function matchesPattern(rule, text) {
  const lowered = text.toLowerCase();
  const pattern = rule.argPattern.toLowerCase();
  if (!rule.argHasGlob) return lowered.includes(pattern);
  return globMatch(pattern, lowered);
}

export function matchingCustomRules(rules, name, args) {
  if (!Array.isArray(rules) || rules.length === 0) return [];
  const text = argsText(args);
  return rules.filter((rule) => globMatch(rule.toolPattern, String(name || '')) && matchesPattern(rule, text));
}

export function checkCustomRulesGuard(guard, state, agent, name, args, callId) {
  if (!Array.isArray(guard.customRules) || guard.customRules.length === 0) return undefined;
  if (!guard.config?.customRules?.length) return undefined;
  const matched = matchingCustomRules(guard.customRules, name, args);
  if (matched.length === 0) return undefined;
  if (!state.customRuleCounts) state.customRuleCounts = new Map();
  for (const rule of matched) {
    const key = rule.index + ':' + rule.raw;
    const count = state.customRuleCounts.get(key) || 0;
    if (count >= rule.maxCalls) {
      const hint = rule.hint ? ` Custom hint: ${rule.hint}` : '';
      const detail = `custom rule "${rule.toolPattern} | ${rule.argPattern} | ${rule.maxCalls}" exceeded (${count + 1}/${rule.maxCalls}) for tool "${name}".${hint}`;
      const result = guard.handleViolation(
        state, agent, name, args, callId, 'LOOP_GUARD_CUSTOM_RULE', detail, 'LOOP_GUARD_CUSTOM_RULE:' + key,
      );
      if (result !== undefined) return result;
    }
  }
  for (const rule of matched) {
    const key = rule.index + ':' + rule.raw;
    state.customRuleCounts.set(key, (state.customRuleCounts.get(key) || 0) + 1);
  }
  return undefined;
}
