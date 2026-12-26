import { GUARD_PRESETS } from './guard-helpers.js';

const PRESET_NAMES = new Set(Object.keys(GUARD_PRESETS));
const SELECTOR_TYPES = new Set(['workspace', 'channel', 'agent']);

function normalizeWorkspace(value) {
  const text = String(value || '').replace(/\\/g, '/').replace(/\/+$/g, '');
  return text || '/';
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function globToRegex(pattern, caseInsensitive) {
  const source = '^' + escapeRegex(pattern).replace(/\\\*/g, '.*').replace(/\\\?/g, '.') + '$';
  return new RegExp(source, caseInsensitive ? 'iu' : 'u');
}

function normalizeRuleList(input) {
  if (Array.isArray(input)) return input.filter((x) => typeof x === 'string').map((x) => x.trim()).filter(Boolean);
  if (typeof input === 'string') return input.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  return [];
}

export function normalizeContextPresetRules(value, fallback = []) {
  if (value === undefined) return Array.isArray(fallback) ? [...fallback] : [];
  return normalizeRuleList(value);
}

export function parseContextPresetRules(input = []) {
  const rules = [];
  const errors = [];
  for (const raw of normalizeRuleList(input)) {
    const eq = raw.indexOf('=');
    if (eq <= 0 || eq === raw.length - 1) {
      errors.push(`invalid contextPresetRules rule "${raw}": expected selector=preset`);
      continue;
    }
    const selector = raw.slice(0, eq).trim();
    const preset = raw.slice(eq + 1).trim().toLowerCase();
    const colon = selector.indexOf(':');
    const type = colon > 0 ? selector.slice(0, colon).trim().toLowerCase() : '';
    const patternRaw = colon > 0 ? selector.slice(colon + 1).trim() : '';
    if (!SELECTOR_TYPES.has(type) || !patternRaw) {
      errors.push(`invalid contextPresetRules rule "${raw}": selector must be workspace:, channel: or agent:`);
      continue;
    }
    if (!PRESET_NAMES.has(preset)) {
      errors.push(`invalid contextPresetRules rule "${raw}": unknown preset "${preset}"`);
      continue;
    }
    const pattern = type === 'workspace' ? normalizeWorkspace(patternRaw) : patternRaw;
    const hasGlob = /[*?]/.test(pattern);
    const literalLength = pattern.replace(/[*?]/g, '').length;
    const specificity = (hasGlob ? 0 : 10000) + literalLength;
    const regex = globToRegex(pattern, type !== 'workspace');
    rules.push({ raw, type, pattern, preset, glob: hasGlob, regex, specificity });
  }
  return { rules, errors };
}

function pickString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

export function compileContextPresetRulesInto(guard, input) {
  const parsed = parseContextPresetRules(input);
  guard.contextRules = parsed.rules;
  return parsed.errors;
}

export function extractAgentContext(agent) {
  const obj = agent !== null && typeof agent === 'object' ? agent : {};
  const session = obj.session !== null && typeof obj.session === 'object' ? obj.session : {};
  const header = session.header !== null && typeof session.header === 'object' ? session.header : {};
  const config = session.config !== null && typeof session.config === 'object' ? session.config : {};
  const metadata = obj.metadata !== null && typeof obj.metadata === 'object' ? obj.metadata : {};
  const context = obj.context !== null && typeof obj.context === 'object' ? obj.context : {};
  const sessionAgent = session.agent !== null && typeof session.agent === 'object' ? session.agent : {};
  const workspace = pickString(
    obj.workspace, obj.cwd, obj.workingDirectory, obj.dir, obj.projectRoot,
    session.workspace, session.cwd, session.workingDirectory, session.dir,
    header.workspace, header.cwd, config.workspace, config.cwd,
    metadata.workspace, metadata.cwd, context.workspace, context.cwd,
  );
  const channel = pickString(
    obj.channel, obj.source, obj.transport, obj.platform,
    session.channel, session.source, session.transport, session.kind,
    header.channel, header.source, config.channel, metadata.channel, context.channel,
  );
  const stringAgent = typeof agent === 'string' ? agent.replace(/^(?:session:|agent:|object:)/, '') : undefined;
  const agentId = pickString(
    obj.agentId, obj.agent_id, obj.name, obj.role,
    session.agentId, session.agent_id, sessionAgent.id, sessionAgent.name,
    config.agentId, header.agentId, metadata.agentId, metadata.agent, context.agentId,
    stringAgent, session.id, obj.id,
  );
  return { workspace, channel, agentId };
}

function ruleMatches(rule, ctx) {
  const value = rule.type === 'workspace' ? ctx.workspace : (rule.type === 'channel' ? ctx.channel : ctx.agentId);
  if (!value) return false;
  const candidate = rule.type === 'workspace' ? normalizeWorkspace(value) : String(value);
  return rule.regex.test(candidate);
}

export function resolveEffectiveConfig(agent, baseConfig = {}, compiledRules = null) {
  const base = baseConfig && typeof baseConfig === 'object' ? baseConfig : {};
  const rules = Array.isArray(compiledRules)
    ? compiledRules
    : parseContextPresetRules(base.contextPresetRules).rules;
  if (rules.length === 0) return base;
  const ctx = extractAgentContext(agent);
  let match = null;
  for (const rule of rules) {
    if (!ruleMatches(rule, ctx)) continue;
    if (!match || rule.specificity > match.specificity) match = rule;
  }
  if (!match) return base;
  const preset = GUARD_PRESETS[match.preset];
  if (!preset) return base;
  const { name: _presetName, ...presetValues } = preset;
  return {
    ...base,
    ...presetValues,
    dryRunMode: base.dryRunMode,
    stopPatterns: base.stopPatterns,
    contextPresetRules: base.contextPresetRules,
    effectivePreset: match.preset,
    effectivePresetRule: match.raw,
  };
}
