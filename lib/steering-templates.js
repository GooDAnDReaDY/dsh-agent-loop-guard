const SEARCH_TOOLS = new Set(['grep', 'find', 'search', 'ripgrep', 'glob', 'list_dir']);
const READ_TOOLS = new Set(['read_file', 'view_file', 'cat', 'open', 'read', 'head', 'tail']);
const EDIT_TOOLS = new Set(['edit_file', 'write_file', 'patch', 'replace', 'edit', 'write']);
const EXEC_TOOLS = new Set(['bash', 'shell', 'run_command', 'exec', 'terminal']);
const WEB_TOOLS = new Set(['web_search', 'web_fetch', 'fetch', 'http', 'http_get']);

export function classifyToolCategory(toolName) {
  const name = String(toolName || '').toLowerCase();
  if (WEB_TOOLS.has(name) || name.startsWith('http') || name.startsWith('browser_')) return 'web';
  if (SEARCH_TOOLS.has(name)) return 'search';
  if (READ_TOOLS.has(name)) return 'read';
  if (EDIT_TOOLS.has(name)) return 'edit';
  if (EXEC_TOOLS.has(name)) return 'exec';
  return 'generic';
}

const REREAD_CODES = new Set([
  'LOOP_GUARD_DUPLICATE', 'LOOP_GUARD_REPEAT', 'LOOP_GUARD_UNREFRESHED_READ',
  'LOOP_GUARD_CROSS_TURN_LOOP', 'LOOP_GUARD_AMNESIA_REREAD', 'LOOP_GUARD_TARGET_QUOTA',
]);
const STAGNATION_CODES = new Set([
  'LOOP_GUARD_DUPLICATE', 'LOOP_GUARD_REPEAT', 'LOOP_GUARD_STAGNATION',
  'LOOP_GUARD_NEAR_DUPLICATE', 'LOOP_GUARD_TARGET_QUOTA',
]);
const ERROR_CODES = new Set([
  'LOOP_GUARD_ERROR_THRASHING', 'LOOP_GUARD_SCHEMA_THRASHING', 'LOOP_GUARD_LIMIT',
]);
const EDIT_CODES = new Set([
  'LOOP_GUARD_EDIT_OSCILLATION', 'LOOP_GUARD_TARGET_QUOTA', 'LOOP_GUARD_WRITE_CHURN',
  'LOOP_GUARD_DUPLICATE', 'LOOP_GUARD_REPEAT',
]);
const WEB_CODES = new Set([
  'LOOP_GUARD_DUPLICATE', 'LOOP_GUARD_REPEAT', 'LOOP_GUARD_TARGET_QUOTA',
  'LOOP_GUARD_STAGNATION', 'LOOP_GUARD_REFLEXIVE_LOOP', 'LOOP_GUARD_UNREFRESHED_READ',
  'LOOP_GUARD_AMNESIA_REREAD',
]);

export function toolAwareGuidance(code, toolName) {
  const category = classifyToolCategory(toolName);
  if (category === 'search' && STAGNATION_CODES.has(code)) {
    return 'Widen the search pattern, inspect the directory structure, or reuse matches already found.';
  }
  if (category === 'read' && REREAD_CODES.has(code)) {
    return 'The file content is already in context and unchanged; move on to analysis or editing.';
  }
  if (category === 'exec' && (ERROR_CODES.has(code) || code === 'LOOP_GUARD_REFLEXIVE_LOOP')) {
    return 'Do not rerun the same command; read the error text or failing test source and fix the root cause.';
  }
  if (category === 'edit' && EDIT_CODES.has(code)) {
    return 'Step back, re-check the full requirements, and apply one deliberate change instead of small reverts.';
  }
  if (category === 'web' && (WEB_CODES.has(code) || ERROR_CODES.has(code))) {
    return 'Synthesize the answer from already loaded pages or refine the query.';
  }
  return '';
}
