window.__ModuleLoader__.load({
  id: '@goodandready/dsh-agent-loop-guard',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    const React = require('react');
    const NS = '@goodandready/dsh-agent-loop-guard';
    const PKG = '@goodandready/dsh-agent-loop-guard';
    const ROW_ID = '@goodandready/dsh-agent-loop-guard';
    const ROW_CONFIG_KEY = PKG + '#' + ROW_ID;

    let PrimitivesChevron = null;
    try {
      const prim = require('@deepseek-ai/dsh-client-ui-primitives');
      if (prim && (prim.IconChevronDownOutline14 || prim.IconChevronDown || prim.IconChevronDown16)) {
        PrimitivesChevron = prim.IconChevronDownOutline14 || prim.IconChevronDown || prim.IconChevronDown16;
      }
    } catch (err) {
      console.warn?.('[dsh-agent-loop-guard] primitives unavailable, using SVG fallback:', err?.message || String(err));
    }
    const CSS_STYLES = `
.alg-page { width: 100%; min-width: 0; } .alg-card { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); border-radius: 12px; list-style: none; margin-bottom: 12px; overflow: hidden; transition: border-color 0.15s ease; } .alg-card:hover { border-color: var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
.alg-header-btn { appearance: none; width: 100%; font: inherit; color: inherit; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 12px; display: flex; align-items: center; gap: 12px; padding: 14px 16px; transition: background 0.15s ease; } .alg-header-btn:hover { background: var(--dsw-alias-interactive-bg-hover); } .alg-chevron { margin-left: auto; color: var(--dsw-alias-label-tertiary); display: flex; align-items: center; justify-content: center; transition: transform 0.2s ease; }
.alg-chevron.expanded { transform: rotate(180deg); } .alg-body { padding: 0 16px 8px; border-top: 1px solid var(--dsw-alias-border-l2); } .alg-field { display: flex; flex-direction: column; gap: 6px; padding: 8px 0; }
.alg-field label { font-size: 13px; color: var(--dsw-alias-label-secondary); cursor: pointer; } .alg-input { height: 34px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 0 12px; font-size: 13px; outline: none; transition: border-color 0.15s ease; } .alg-input:focus { border-color: var(--dsw-alias-brand-primary); }
.alg-checkbox-label { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--dsw-alias-label-primary); cursor: pointer; padding: 5px 0; } .alg-btn-primary { appearance: none; font: inherit; cursor: pointer; border: 0; border-radius: 8px; padding: 6px 16px; font-size: 13px; font-weight: 500; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-layer-3)); transition: opacity 0.15s ease; } .alg-btn-primary:hover:not(:disabled) { opacity: 0.9; }
.alg-btn-primary:disabled { opacity: 0.5; cursor: default; } .alg-btn-updater { appearance: none; font: inherit; cursor: pointer; border: 0; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 500; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-layer-3)); transition: opacity 0.15s ease; } .alg-btn-updater:hover:not(:disabled) { opacity: 0.9; }
.alg-btn-updater:disabled { opacity: 0.6; cursor: default; } .alg-btn-ghost { background: transparent; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-tertiary); border-radius: 4px; padding: 2px 8px; font-size: 11px; cursor: pointer; transition: color 0.15s ease, border-color 0.15s ease; } .alg-btn-ghost:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-label-secondary); }
.alg-presets { display: flex; align-items: center; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-border-l2); margin-bottom: 8px; flex-wrap: wrap; } .alg-btn-preset { appearance: none; font: inherit; cursor: pointer; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; padding: 3px 10px; font-size: 12px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); transition: all 0.15s ease; } .alg-btn-preset:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
.alg-incident-row { display: flex; align-items: center; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 40%, transparent); font-size: 11px; }
`;

    if (typeof document !== 'undefined') {
      const styleId = 'dsh-agent-loop-guard-styles';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.setAttribute('data-dsh-plugin', '@goodandready/dsh-agent-loop-guard');
        style.textContent = CSS_STYLES;
        document.head.appendChild(style);
      }
    }
    const en = {
      title: 'Agent Loop Guard', sub: 'Fail-closed tool-call and assistant-output loop limits', version: 'Version', updateChecking: 'Checking updates…', updateAvailable: 'Update available: v{v}', upToDate: 'Up to date',
      updateNow: 'Update Now', updateViaPluginsPage: 'Update in Plugins page', updating: 'Updating…', updateSuccess: 'Updated to v{v}. Restart DSH service to apply changes.', updateFailed: 'Update failed: {msg}', checkUpdateFailed: 'Check failed',
      telemetryTitle: 'Protection Telemetry', telemetryLoadFailed: 'Failed to load telemetry', totalBlocked: 'Loops Prevented', totalTruncations: 'Truncations', steeredCount: 'Smart Steers', lastViolation: 'Last Incident', noViolations: 'No loop violations detected in current runtime.',
      resetStats: 'Reset Stats', statsResetDone: 'Stats reset', statsResetFailed: 'Failed to reset stats', presetsTitle: 'Presets', presetStrict: 'Strict', presetBalanced: 'Balanced', presetAutonomous: 'Autonomous Coding',
      presetApplied: 'Preset {name} applied to form', copyDump: 'Copy Diagnostic Dump', dumpCopied: 'Diagnostic dump copied to clipboard', copyFailed: 'Failed to copy diagnostic data',
      incidentsTitle: 'Recent Incidents (Post-Mortem)', maxToolAttemptsPerTurn: 'Max tool attempts per turn (0 = disabled)', maxProgressToolCallsPerTurn: 'Max progress tool calls per turn', maxCallsPerRepeatGroup: 'Max calls per repeat group',
      strictTools: 'Strict tools (comma-separated, lower limit)', strictToolLimit: 'Strict tools limit', blockExactDuplicates: 'Block exact duplicate tool calls', dryRunMode: 'Dry-run / Audit mode (log only, do not reject)',
      assistantOutputGuard: 'Assistant output guard', maxRepeatedAssistantLines: 'Max repeated assistant lines', maxRepeatedAssistantBlocks: 'Max repeated assistant blocks', maxAssistantBlockChars: 'Max assistant block chars',
      progressToolNames: 'Progress tool names (comma-separated)', pseudoToolCallThreshold: 'Pseudo tool-call loop threshold (turns, 0 = disabled)', oscillationDetection: 'Oscillation loop guard (ping-pong cycles)', maxOscillationRepeats: 'Max oscillation repeats (2-4 step cycles)',
      payloadBloatGuard: 'Payload bloat guard (truncate huge outputs)', maxToolResultChars: 'Max tool result characters (0 = disabled)', stopPatterns: 'Stop patterns (/regex/ or literal, comma separated)', pseudoToolCallPatterns: 'Pseudo tool-call patterns (/regex/ or literal, comma separated)',
      errorThrashingGuard: 'Error thrashing guard (fail-loop detection)', maxConsecutiveFailures: 'Max consecutive failures before thrashing block', adaptiveSteering: 'Smart steering (guide agent before hard cancel)', targetQuotaGuard: 'Target quota guard (per-file loop protection)',
      maxUnchangedReadsPerTarget: 'Max unchanged reads per target file', maxReadsPerTarget: 'Max reads per target file per turn', maxEditsPerTarget: 'Max edits/writes per target file per turn', maxTargetAttempts: 'Max total operations per target file per turn',
      maxTargetDenialsBeforeEscalation: 'Max target denials before text-only escalation', maxEmptyResultStreak: 'Max consecutive empty/no-progress results (0 = disabled)', maxReadOnlyStreak: 'Max consecutive read-only calls without progress (0 = disabled)',
      maxNearDuplicateCalls: 'Max near-duplicate calls of one tool (0 = disabled)', fuzzySimilarityThreshold: 'Near-duplicate similarity threshold (0.5-0.99)', fuzzyExemptTools: 'Tools exempt from near-duplicate fuzzy guard (comma-separated glob patterns)', maxEditOscillationsPerTarget: 'Max edit-revert oscillations per target file (0 = disabled)',
      reasoningOutputGuard: 'Reasoning / <think> loop guard (cancel on reasoning loop)', maxRepeatedReasoningLines: 'Max repeated reasoning phrases in one turn',
      maxReasoningCharsPerTurn: 'Max reasoning characters per turn (0 = disabled)', maxSchemaErrorsPerTool: 'Max schema validation errors per tool (0 = disabled)', maxWriteCharsPerTargetPerTurn: 'Max write characters per target file per turn (0 = disabled)',
      sideEffectTools: 'Side-effect tools (comma-separated glob patterns)', sideEffectShellPatterns: 'Dangerous shell patterns (comma-separated)', maxSideEffectCallsPerTurn: 'Max side-effect calls per turn (0 = disabled)', maxSideEffectDuplicates: 'Max duplicate side-effect calls (0 = disabled)',
      toolQuarantineErrorThreshold: 'Infra errors before tool quarantine (0 = disabled)', toolQuarantineSec: 'Tool quarantine duration (seconds)',
      delegationToolNames: 'Subagent/delegation tool names (comma-separated)', maxDelegationsPerTurn: 'Max subagent delegations per turn (0 = disabled)', maxDelegationDepth: 'Max subagent recursion depth (0 = disabled)',
      perToolLimits: 'Per-tool quotas (tool=limit, comma or newline separated)', maxTurnToolResultChars: 'Max turn tool result chars (0 = disabled)', maxTurnDurationSec: 'Max turn duration seconds (0 = disabled)',
      maxParallelToolCallsPerStep: 'Max parallel tool calls per step (0 = disabled)', maxToolCallsPerMinute: 'Max tool calls per minute (0 = disabled)',
      contextPresetRules: 'Context preset rules (workspace:/path/*=autonomous, channel:telegram=strict, agent:cron-*=balanced; comma/newline separated)', crossTurnMemoryTurns: 'Cross-turn dead-end memory turns (0 = disabled)', crossTurnMemoryTtlSec: 'Cross-turn memory TTL seconds (0 = no TTL)', maxPostCompactionRereads: 'Max unchanged file rereads after compaction (0 = disabled)', compactionDigestTtlSec: 'Post-compaction read digest TTL seconds', customRules: 'Custom block rules (toolGlob | argPattern | maxCalls [| hint], one per line)', untrustedOutputTools: 'Untrusted output tool globs (comma-separated)', maxReflexiveChainDepth: 'Max reflexive chain depth from untrusted output (0 = disabled)', copyDump: 'Copy Diagnostic JSON', snooze15m: 'Snooze 15m', extendTurn: 'Extend +10', resumeProtection: 'Resume Protection', snoozeActive: 'Protection snoozed: {s}s remaining', totalOverrides: 'Manual overrides', tuningHint: 'Frequent limits? Try the Balanced or Autonomous preset.', overrideDone: 'Override applied', overrideFailed: 'Override failed: {msg}', activeSessionsTitle: 'Active Sessions', activeSessionsEmpty: 'No active sessions', heatNormal: 'Normal', heatWarned: 'Warned', heatLocked: 'Locked', auditLogPath: 'Audit log JSONL path (empty = disabled)', auditLogMaxBytes: 'Audit log rotation size in bytes', alertWebhookUrl: 'Alert webhook URL (https or local/private http)', enableMetricsEndpoint: 'Enable Prometheus /metrics endpoint (loopback/private LAN only)',
      invalidNumber: 'Enter a whole number ({min} or more)', invalidThreshold: 'Enter a number between {min} and {max}',
      saveRejected: 'The host rejected the settings update', settingsLoading: 'Loading settings…', settingsUnavailable: 'Settings for this plugin are unavailable in the current profile.',
      readOnlyProfile: 'This profile is read-only; settings cannot be saved.', saving: 'Saving…', ready: 'Save Settings', saved: 'Saved',
    };
    const zh = {
      title: 'Agent Loop Guard', sub: '工具调用与助手输出防死循环熔断限制', version: '版本', updateChecking: '正在检查更新…', updateAvailable: '发现新版本: v{v}', upToDate: '已是最新版本', updateNow: '立即更新', updateViaPluginsPage: '请在插件页面更新', updating: '正在更新…',
      updateSuccess: '已更新至 v{v}。请重启 DSH 服务以生效变更。', updateFailed: '更新失败: {msg}', checkUpdateFailed: '检查更新失败', telemetryTitle: '防护运行遥测', telemetryLoadFailed: '获取遥测数据失败', totalBlocked: '已拦截死循环', totalTruncations: '截断次数', steeredCount: '自纠正引导次数', lastViolation: '最近拦截事件', noViolations: '当前运行时未检测到死循环违规。',
      resetStats: '重置统计', statsResetDone: '统计已重置', statsResetFailed: '重置统计失败', presetsTitle: '灵敏度预设', presetStrict: '严格', presetBalanced: '平衡', presetAutonomous: '自主编程', presetApplied: '已应用预设: {name}', copyDump: '复制诊断数据', dumpCopied: '诊断数据已复制到剪贴板', copyFailed: '复制诊断数据失败',
      incidentsTitle: '最近拦截事件日志 (Post-Mortem)', maxToolAttemptsPerTurn: '单回合最大工具尝试次数（0 表示禁用）', maxProgressToolCallsPerTurn: '单回合最大进度工具调用次数', maxCallsPerRepeatGroup: '同组工具最大重复调用次数', strictTools: '严格限制工具（逗号分隔，触发更低阈值）', strictToolLimit: '严格工具调用上限',
      blockExactDuplicates: '立即拦截完全相同的重复工具调用', dryRunMode: '审计模拟模式（仅记录日志，不实际拦截）', assistantOutputGuard: '助手文本输出防循环守卫', maxRepeatedAssistantLines: '最大单行重复次数', maxRepeatedAssistantBlocks: '最大段落重复次数', maxAssistantBlockChars: '最大段落判定字符数',
      progressToolNames: '进度标记工具（逗号分隔）', pseudoToolCallThreshold: '伪工具调用空转拦截阈值（连续回合数，0 表示禁用）', oscillationDetection: '交替循环拦截（乒乓震荡检测）', maxOscillationRepeats: '最大交替循环重复次数（2-4 步序列）', payloadBloatGuard: '超大结果防膨胀拦截（截断巨大输出）', maxToolResultChars: '工具结果字符上限（0 表示禁用）',
      stopPatterns: '停止词模式（/正则/ 或字面量，逗号分隔）', pseudoToolCallPatterns: '伪工具调用模式（/正则/ 或字面量，逗号分隔）', errorThrashingGuard: '工具重复报错拦截（错误循环保护）', maxConsecutiveFailures: '连续报错熔断阈值', adaptiveSteering: '智能自纠正（熔断前引导修正）', targetQuotaGuard: '目标配额守卫（单文件/目标防死循环）',
      maxUnchangedReadsPerTarget: '单文件无变化最大重复读取次数', maxReadsPerTarget: '单文件最大读取次数', maxEditsPerTarget: '单文件最大修改次数', maxTargetAttempts: '单文件总操作次数上限', maxTargetDenialsBeforeEscalation: '目标拒绝达到上限后升级为纯文本模式', maxEmptyResultStreak: '连续空结果/无进展次数上限（0 表示禁用）', maxReadOnlyStreak: '无进展只读调用连续上限（0 表示禁用）',
      maxNearDuplicateCalls: '同一工具近似重复调用上限（0 表示禁用）', fuzzySimilarityThreshold: '近似重复相似度阈值（0.5-0.99）', fuzzyExemptTools: '不受近似重复模糊检测限制的工具（逗号分隔的 glob 模式）', maxEditOscillationsPerTarget: '单目标文件编辑回退震荡上限（0 表示禁用）', reasoningOutputGuard: '推理/<think> 循环守卫（检测到推理循环时取消生成）', maxRepeatedReasoningLines: '单回合推理重复短语上限',
      maxReasoningCharsPerTurn: '单回合推理字符上限（0 表示禁用）', maxSchemaErrorsPerTool: '单工具参数模式校验错误上限（0 表示禁用）', maxWriteCharsPerTargetPerTurn: '单目标文件每回合写入字符上限（0 表示禁用）', sideEffectTools: '副作用工具（逗号分隔的 glob 模式）', sideEffectShellPatterns: '危险 shell 命令模式（逗号分隔）',
      maxSideEffectCallsPerTurn: '每回合副作用调用上限（0 表示禁用）', maxSideEffectDuplicates: '副作用重复调用上限（0 表示禁用）', toolQuarantineErrorThreshold: '工具隔离所需基础设施错误次数（0 表示禁用）', toolQuarantineSec: '工具隔离时长（秒）',
      delegationToolNames: '子代理/委派工具名称（逗号分隔）', maxDelegationsPerTurn: '每回合子代理委派上限（0 表示禁用）', maxDelegationDepth: '子代理递归深度上限（0 表示禁用）', perToolLimits: '按工具配额（tool=limit，逗号或换行分隔）', maxTurnToolResultChars: '单回合工具结果字符上限（0 表示禁用）', maxTurnDurationSec: '单回合时长上限（秒，0 表示禁用）',
      maxParallelToolCallsPerStep: '每步最大并行工具调用数（0 表示禁用）', maxToolCallsPerMinute: '每分钟最大工具调用数（0 表示禁用）',
      contextPresetRules: '上下文预设规则（workspace:/path/*=autonomous、channel:telegram=strict、agent:cron-*=balanced；逗号或换行分隔）', crossTurnMemoryTurns: '跨回合死胡同记忆回合数（0 表示禁用）', crossTurnMemoryTtlSec: '跨回合记忆 TTL 秒（0 表示无 TTL）', maxPostCompactionRereads: '压缩后未变更文件最大重读次数（0 表示禁用）', compactionDigestTtlSec: '压缩后读取摘要 TTL 秒', customRules: '自定义规则（toolGlob | argPattern | maxCalls [| hint]，每行一条）', untrustedOutputTools: '不可信输出工具匹配（逗号分隔）', maxReflexiveChainDepth: '不可信输出引发的反射链最大深度（0 表示禁用）', copyDump: '复制诊断 JSON', snooze15m: '暂停 15 分钟', extendTurn: '延长 +10', resumeProtection: '恢复保护', snoozeActive: '保护已暂停：剩余 {s} 秒', totalOverrides: '手动覆盖', tuningHint: '频繁触发？尝试 Balanced 或 Autonomous 预设。', overrideDone: '覆盖已应用', overrideFailed: '覆盖失败：{msg}', activeSessionsTitle: '活动会话', activeSessionsEmpty: '暂无活动会话', heatNormal: '正常', heatWarned: '警告', heatLocked: '已锁定', auditLogPath: '审计 JSONL 日志路径（留空表示禁用）', auditLogMaxBytes: '审计日志轮转字节数', alertWebhookUrl: '告警 Webhook URL（https 或本地/内网 http）', enableMetricsEndpoint: '启用 Prometheus /metrics 端点（仅回环/内网）',
      invalidNumber: '请输入不小于 {min} 的整数', invalidThreshold: '请输入 {min} 到 {max} 之间的数值', saveRejected: '主机拒绝了设置更新', settingsLoading: '正在加载设置…', settingsUnavailable: '当前配置档无法使用此插件的设置。', readOnlyProfile: '此配置档为只读，无法保存设置。', saving: '正在保存…', ready: '保存配置', saved: '配置已保存',
    };
    const CLIENT_FETCH_TIMEOUT_MS = 15000;
    const NUMERIC_LIMITS = {
      maxToolAttemptsPerTurn: 0, maxProgressToolCallsPerTurn: 1, maxCallsPerRepeatGroup: 1, strictToolLimit: 1, maxRepeatedAssistantLines: 1, maxRepeatedAssistantBlocks: 1, maxAssistantBlockChars: 256,
      pseudoToolCallThreshold: 0, maxOscillationRepeats: 2, maxToolResultChars: 0, maxConsecutiveFailures: 2, maxUnchangedReadsPerTarget: 1, maxReadsPerTarget: 1, maxEditsPerTarget: 1, maxTargetAttempts: 1, maxTargetDenialsBeforeEscalation: 1,
      maxEmptyResultStreak: 0, maxReadOnlyStreak: 0, maxNearDuplicateCalls: 0, maxEditOscillationsPerTarget: 0, maxRepeatedReasoningLines: 0, maxReasoningCharsPerTurn: 0, maxSchemaErrorsPerTool: 0, maxWriteCharsPerTargetPerTurn: 0,
      maxSideEffectCallsPerTurn: 0, maxSideEffectDuplicates: 0, toolQuarantineErrorThreshold: 0, toolQuarantineSec: 1, maxDelegationsPerTurn: 0, maxDelegationDepth: 0,
      maxTurnToolResultChars: 0, maxTurnDurationSec: 0, maxParallelToolCallsPerStep: 0, maxToolCallsPerMinute: 0, crossTurnMemoryTurns: 0, crossTurnMemoryTtlSec: 0, maxPostCompactionRereads: 0, compactionDigestTtlSec: 0, maxReflexiveChainDepth: 0, auditLogMaxBytes: 0,
    };
    const DECIMAL_LIMITS = { fuzzySimilarityThreshold: { min: 0.5, max: 0.99 } };
    const BOOL_FIELDS = ['blockExactDuplicates', 'dryRunMode', 'assistantOutputGuard', 'reasoningOutputGuard', 'oscillationDetection',
      'payloadBloatGuard', 'errorThrashingGuard', 'adaptiveSteering', 'targetQuotaGuard', 'enableMetricsEndpoint'];
    function fetchWithTimeout(url, options, timeoutMs) {
      const opts = options || {};
      if (typeof AbortController === 'undefined' || typeof setTimeout !== 'function') return fetch(url, opts);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || CLIENT_FETCH_TIMEOUT_MS);
      return Promise.resolve(fetch(url, { ...opts, signal: controller.signal })).finally(() => clearTimeout(timer));
    }
    function parseNumericDraft(draft) {
      const values = {};
      const invalid = [];
      for (const [key, min] of Object.entries(NUMERIC_LIMITS)) {
        const raw = String(draft[key] ?? '').trim();
        const num = Number(raw);
        if (raw === '' || !Number.isInteger(num) || num < min) invalid.push({ key, min });
        else values[key] = num;
      }
      for (const [key, bounds] of Object.entries(DECIMAL_LIMITS)) {
        const raw = String(draft[key] ?? '').trim();
        const num = Number(raw);
        if (raw === '' || !Number.isFinite(num) || num < bounds.min || num > bounds.max) invalid.push({ key, min: bounds.min, max: bounds.max, decimal: true });
        else values[key] = num;
      }
      return { values, invalid };
    }
    function splitList(value) {
      return String(value || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    }
    function buildSettingsPayload(draft, values) {
      const out = {
        strictTools: splitList(draft.strictToolsText), progressToolNames: splitList(draft.progressToolNamesText), stopPatterns: splitList(draft.stopPatternsText), pseudoToolCallPatterns: splitList(draft.pseudoToolCallPatternsText),
        sideEffectTools: splitList(draft.sideEffectToolsText), sideEffectShellPatterns: splitList(draft.sideEffectShellPatternsText),
        delegationToolNames: splitList(draft.delegationToolNamesText), perToolLimits: splitList(draft.perToolLimitsText), contextPresetRules: splitList(draft.contextPresetRulesText), customRules: splitList(draft.customRulesText), untrustedOutputTools: splitList(draft.untrustedOutputToolsText), fuzzyExemptTools: splitList(draft.fuzzyExemptToolsText), auditLogPath: String(draft.auditLogPath || ''), alertWebhookUrl: String(draft.alertWebhookUrl || ''),
      };
      if (!out.progressToolNames.length) out.progressToolNames = ['todo_write'];
      for (const key of [...Object.keys(NUMERIC_LIMITS), ...Object.keys(DECIMAL_LIMITS)]) out[key] = values[key];
      for (const key of BOOL_FIELDS) out[key] = key === 'dryRunMode' ? Boolean(draft[key]) : draft[key] !== false;
      return out;
    }
    function buildSettingsOps(payload) {
      return Object.keys(payload).map((field) => ({ op: 'set', path: [field], value: payload[field] }));
    }
    const DEFAULTS = {
      maxToolAttemptsPerTurn: 64, maxProgressToolCallsPerTurn: 16, progressToolNames: ['todo_write'], maxCallsPerRepeatGroup: 5, strictTools: [], strictToolLimit: 3, blockExactDuplicates: true, dryRunMode: false, assistantOutputGuard: true, maxRepeatedAssistantLines: 5,
      maxRepeatedAssistantBlocks: 5, maxAssistantBlockChars: 16384, pseudoToolCallThreshold: 3, oscillationDetection: true, maxOscillationRepeats: 3, payloadBloatGuard: true, maxToolResultChars: 65536, errorThrashingGuard: true, maxConsecutiveFailures: 4, adaptiveSteering: true,
      targetQuotaGuard: true, maxUnchangedReadsPerTarget: 3, maxReadsPerTarget: 6, maxEditsPerTarget: 8, maxTargetAttempts: 12, maxTargetDenialsBeforeEscalation: 3, maxEmptyResultStreak: 6, maxReadOnlyStreak: 0, maxNearDuplicateCalls: 4,
      fuzzySimilarityThreshold: 0.85, fuzzyExemptTools: ['read_image'], maxEditOscillationsPerTarget: 2, reasoningOutputGuard: true, maxRepeatedReasoningLines: 6, maxReasoningCharsPerTurn: 60000, maxSchemaErrorsPerTool: 3, maxWriteCharsPerTargetPerTurn: 120000,
      maxSideEffectCallsPerTurn: 5, maxSideEffectDuplicates: 1, toolQuarantineErrorThreshold: 3, toolQuarantineSec: 120, maxDelegationsPerTurn: 8, maxDelegationDepth: 3,
      sideEffectTools: [], sideEffectShellPatterns: [], delegationToolNames: ['delegate', 'subagent', 'invoke_subagent', 'spawn_agent', 'task'],
      perToolLimits: [], maxTurnToolResultChars: 200000, maxTurnDurationSec: 0, maxParallelToolCallsPerStep: 0, maxToolCallsPerMinute: 60, crossTurnMemoryTurns: 0, crossTurnMemoryTtlSec: 600, maxPostCompactionRereads: 4, compactionDigestTtlSec: 900, contextPresetRules: [], customRules: [], untrustedOutputTools: ['web_fetch', 'web_search', 'http_get', 'browser_*', 'bash'], maxReflexiveChainDepth: 0, auditLogPath: '', auditLogMaxBytes: 1048576, alertWebhookUrl: '', enableMetricsEndpoint: false,
      stopPatterns: [], pseudoToolCallPatterns: [],
    };
    const CLIENT_PRESETS = {
      strict: { maxToolAttemptsPerTurn: 10, maxProgressToolCallsPerTurn: 3, maxCallsPerRepeatGroup: 2, strictToolLimit: 1, blockExactDuplicates: true,
        oscillationDetection: true, maxOscillationRepeats: 2, errorThrashingGuard: true, maxConsecutiveFailures: 3, payloadBloatGuard: true, maxToolResultChars: 32768,
        pseudoToolCallThreshold: 2, adaptiveSteering: true, targetQuotaGuard: true, maxUnchangedReadsPerTarget: 2, maxReadsPerTarget: 4, maxEditsPerTarget: 5, maxTargetAttempts: 8, maxTargetDenialsBeforeEscalation: 2, maxEmptyResultStreak: 4, maxReadOnlyStreak: 12, maxNearDuplicateCalls: 3,
        fuzzySimilarityThreshold: 0.85, maxEditOscillationsPerTarget: 1, reasoningOutputGuard: true, maxRepeatedReasoningLines: 4, maxReasoningCharsPerTurn: 30000, maxSchemaErrorsPerTool: 2, maxWriteCharsPerTargetPerTurn: 60000,
        maxSideEffectCallsPerTurn: 3, maxSideEffectDuplicates: 1, toolQuarantineErrorThreshold: 2, toolQuarantineSec: 120, maxDelegationsPerTurn: 4, maxDelegationDepth: 2, maxTurnToolResultChars: 100000, maxTurnDurationSec: 300, maxParallelToolCallsPerStep: 8, maxToolCallsPerMinute: 40,
        crossTurnMemoryTurns: 3, crossTurnMemoryTtlSec: 600, maxPostCompactionRereads: 4, compactionDigestTtlSec: 900, maxReflexiveChainDepth: 5 },
      balanced: { maxToolAttemptsPerTurn: 16, maxProgressToolCallsPerTurn: 6, maxCallsPerRepeatGroup: 3, strictToolLimit: 2, blockExactDuplicates: true,
        oscillationDetection: true, maxOscillationRepeats: 3, errorThrashingGuard: true, maxConsecutiveFailures: 4, payloadBloatGuard: true, maxToolResultChars: 65536,
        pseudoToolCallThreshold: 3, adaptiveSteering: true, targetQuotaGuard: true, maxUnchangedReadsPerTarget: 3, maxReadsPerTarget: 6, maxEditsPerTarget: 8, maxTargetAttempts: 12, maxTargetDenialsBeforeEscalation: 3, maxEmptyResultStreak: 6, maxReadOnlyStreak: 0, maxNearDuplicateCalls: 4,
        fuzzySimilarityThreshold: 0.85, maxEditOscillationsPerTarget: 2, reasoningOutputGuard: true, maxRepeatedReasoningLines: 6, maxReasoningCharsPerTurn: 60000, maxSchemaErrorsPerTool: 3, maxWriteCharsPerTargetPerTurn: 120000,
        maxSideEffectCallsPerTurn: 5, maxSideEffectDuplicates: 1, toolQuarantineErrorThreshold: 3, toolQuarantineSec: 120, maxDelegationsPerTurn: 8, maxDelegationDepth: 3, maxTurnToolResultChars: 200000, maxTurnDurationSec: 0, maxParallelToolCallsPerStep: 0, maxToolCallsPerMinute: 60,
        crossTurnMemoryTurns: 0, crossTurnMemoryTtlSec: 600, maxPostCompactionRereads: 4, compactionDigestTtlSec: 900, maxReflexiveChainDepth: 0 },
      autonomous: { maxToolAttemptsPerTurn: 32, maxProgressToolCallsPerTurn: 12, maxCallsPerRepeatGroup: 5, strictToolLimit: 3, blockExactDuplicates: true,
        oscillationDetection: true, maxOscillationRepeats: 4, errorThrashingGuard: true, maxConsecutiveFailures: 6, payloadBloatGuard: true, maxToolResultChars: 131072,
        pseudoToolCallThreshold: 4, adaptiveSteering: true, targetQuotaGuard: true, maxUnchangedReadsPerTarget: 5, maxReadsPerTarget: 10, maxEditsPerTarget: 12, maxTargetAttempts: 20, maxTargetDenialsBeforeEscalation: 4, maxEmptyResultStreak: 10, maxReadOnlyStreak: 0, maxNearDuplicateCalls: 5,
        fuzzySimilarityThreshold: 0.9, maxEditOscillationsPerTarget: 3, reasoningOutputGuard: true, maxRepeatedReasoningLines: 8, maxReasoningCharsPerTurn: 120000, maxSchemaErrorsPerTool: 4, maxWriteCharsPerTargetPerTurn: 240000,
        maxSideEffectCallsPerTurn: 8, maxSideEffectDuplicates: 1, toolQuarantineErrorThreshold: 5, toolQuarantineSec: 180, maxDelegationsPerTurn: 16, maxDelegationDepth: 4, maxTurnToolResultChars: 400000, maxTurnDurationSec: 0, maxParallelToolCallsPerStep: 0, maxToolCallsPerMinute: 120,
        crossTurnMemoryTurns: 0, crossTurnMemoryTtlSec: 600, maxPostCompactionRereads: 8, compactionDigestTtlSec: 900, maxReflexiveChainDepth: 0 },
    };
    function IncidentTelemetryPanel({ telemetry, tt, onCopyDump, onResetTelemetry, onOverride, showTuningHint }) {
      const truncCount = telemetry.totalTruncations || (telemetry.byCode && telemetry.byCode.LOOP_GUARD_PAYLOAD_TRUNCATED) || 0;
      const hasActivity = Boolean(telemetry.totalViolations > 0 || telemetry.steeredCount > 0 || truncCount > 0);
      const incidentColor = (code) => code === 'LOOP_GUARD_STEER' ? 'var(--dsw-alias-brand-primary)' : (code === 'LOOP_GUARD_PAYLOAD_TRUNCATED' ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-state-error-primary)');
      const stat = (label, value, color) => React.createElement('div', null, tt(label) + ': ', React.createElement('strong', { style: { color } }, value));
      return React.createElement('div', {
        style: { padding: '12px 14px', margin: '14px 0', background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 2%, transparent)', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)' }
      },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 } },
          React.createElement('span', { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, tt('telemetryTitle')),
          React.createElement('div', { style: { display: 'flex', gap: 6 } },
            (telemetry.totalViolations > 0 || truncCount > 0) && React.createElement('button', { className: 'alg-btn-ghost', onClick: onCopyDump }, tt('copyDump')),
            (hasActivity || (telemetry.incidents && telemetry.incidents.length > 0)) && React.createElement('button', { className: 'alg-btn-ghost', onClick: onResetTelemetry }, tt('resetStats'))
          )
        ),
        React.createElement(OverrideStatusBar, { telemetry, tt, onOverride, showTuningHint }), React.createElement(LiveSessionHeatStrip, { sessions: telemetry.activeSessions || [], tt }),
        React.createElement('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          telemetry.error
            ? React.createElement('span', { role: 'alert', 'aria-live': 'assertive', style: { color: 'var(--dsw-alias-state-error-primary)' } }, telemetry.error)
            : hasActivity
              ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                  React.createElement('div', { style: { display: 'flex', gap: 16, flexWrap: 'wrap' } },
                    stat('totalBlocked', telemetry.totalViolations || 0, 'var(--dsw-alias-state-warn-primary)'), stat('steeredCount', telemetry.steeredCount || 0, 'var(--dsw-alias-brand-primary)'),
                    stat('totalTruncations', truncCount, 'var(--dsw-alias-label-secondary)')
                  ),
                  telemetry.lastViolation && React.createElement('div', { style: { color: 'var(--dsw-alias-label-tertiary)' } },
                    tt('lastViolation') + ': ' + telemetry.lastViolation.code + ' (' + telemetry.lastViolation.tool + ')'
                  ),
                  telemetry.incidents && telemetry.incidents.length > 0 && React.createElement('div', { style: { marginTop: 6, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 6 } },
                    React.createElement('div', { style: { fontWeight: 500, marginBottom: 4 } }, tt('incidentsTitle')),
                    telemetry.incidents.slice(0, 12).map((inc, i) => React.createElement('div', { key: inc.id || i, className: 'alg-incident-row' },
                      inc.timestamp ? React.createElement('span', { style: { color: 'var(--dsw-alias-label-tertiary)', minWidth: 54, fontSize: 10 } }, new Date(inc.timestamp).toLocaleTimeString()) : null,
                      React.createElement('span', { style: { fontWeight: 500, color: incidentColor(inc.code) } }, inc.code),
                      React.createElement('span', { style: { color: 'var(--dsw-alias-label-tertiary)', marginLeft: 'auto' } }, inc.tool)
                    ))
                  )
                )
              : React.createElement('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, tt('noViolations'))
        )
      );
    }
    function LiveSessionHeatStrip({ sessions, tt }) {
      const list = Array.isArray(sessions) ? sessions.slice(0, 8) : [];
      const heatColor = (h) => h === 'locked' ? 'var(--dsw-alias-state-error-primary)' : (h === 'warm' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)');
      const heatLabel = (h) => tt(h === 'locked' ? 'heatLocked' : (h === 'warm' ? 'heatWarned' : 'heatNormal'));
      return React.createElement('div', { 'aria-live': 'polite', style: { marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--dsw-alias-border-l2)' } },
        React.createElement('div', { style: { fontSize: 12, fontWeight: 500, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4 } }, tt('activeSessionsTitle')),
        list.length === 0
          ? React.createElement('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' } }, tt('activeSessionsEmpty'))
          : list.map((s) => React.createElement('div', { key: s.sessionMask, style: { display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
              React.createElement('span', { style: { fontWeight: 500, color: heatColor(s.heatLevel), minWidth: 84 } }, s.sessionMask), React.createElement('span', { style: { color: heatColor(s.heatLevel), minWidth: 54 } }, heatLabel(s.heatLevel)),
              React.createElement('span', { style: { minWidth: 52 } }, `${Number(s.turnAttempts) || 0} / ${Number(s.maxTurnAttempts) || 0}`),
              React.createElement('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, s.lastToolName || '—')
            ))
      );
    }
    function OverrideStatusBar({ telemetry, tt, onOverride, showTuningHint }) {
      const active = Boolean(telemetry.snoozeActive);
      const remaining = Math.max(0, Math.ceil(Number(telemetry.snoozeRemainingSec) || 0));
      const total = Number(telemetry.totalOverrides) || 0;
      return React.createElement('div', { 'aria-live': 'polite', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
        active && React.createElement('span', { style: { fontSize: 11, color: 'var(--dsw-alias-state-warn-primary)', fontWeight: 500 } }, tt('snoozeActive', { s: remaining })),
        React.createElement('button', { type: 'button', className: 'alg-btn-ghost', onClick: () => onOverride('snooze', 900) }, tt('snooze15m')), React.createElement('button', { type: 'button', className: 'alg-btn-ghost', onClick: () => onOverride('extend', 10) }, tt('extendTurn')),
        active && React.createElement('button', { type: 'button', className: 'alg-btn-ghost', onClick: () => onOverride('resume') }, tt('resumeProtection')), React.createElement('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' } }, tt('totalOverrides') + ': ' + total),
        total >= 3 && showTuningHint && React.createElement('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, tt('tuningHint'))
      );
    }
    function resolveLocaleDict(ctx) {
      const snap = typeof ctx?.locale?.getLocale === 'function' ? ctx.locale.getLocale()
        : (typeof ctx?.locale?.getSnapshot === 'function' ? ctx.locale.getSnapshot() : null);
      const loc = typeof snap === 'string' ? snap : (snap?.active || snap?.locale || snap?.id);
      const locStr = String(loc || (typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en')).toLowerCase();
      return locStr.startsWith('zh') ? zh : en;
    }
    function PluginCard({ ctx: _ctx, t, bare, ...props }) {
      const isBare = Boolean(bare || props?.view === 'page');
      const [expanded, setExpanded] = React.useState(false);
      const isExpanded = Boolean(isBare || expanded);
      const [draft, setDraft] = React.useState({ ...DEFAULTS, progressToolNamesText: 'todo_write', strictToolsText: '', stopPatternsText: '', pseudoToolCallPatternsText: '', sideEffectToolsText: '', sideEffectShellPatternsText: '', delegationToolNamesText: 'delegate, subagent, invoke_subagent, spawn_agent, task', perToolLimitsText: '', contextPresetRulesText: '', customRulesText: '', untrustedOutputToolsText: 'web_fetch, web_search, http_get, browser_*, bash', fuzzyExemptToolsText: 'read_image' });
      const [status, setStatus] = React.useState('loading');
      const [saving, setSaving] = React.useState(false);
      const [msg, setMsg] = React.useState('');
      const [updateState, setUpdateState] = React.useState({ checking: false, updateAvailable: false, currentVersion: '', latestVersion: '', updating: false, notice: '', error: '', canAutoUpdate: true, isDesktop: false });
      const [telemetry, setTelemetry] = React.useState({ totalViolations: 0, steeredCount: 0, totalTruncations: 0, totalOverrides: 0, byCode: {}, lastViolation: null, incidents: [], activeSessions: [], snoozeActive: false, snoozeRemainingSec: 0, version: '', thresholds: {}, diagnostic: null });
      const scopeRef = React.useRef(null);
      if (!scopeRef.current && _ctx && _ctx.configForms) {
        try { scopeRef.current = _ctx.configForms.get(NS); } catch (e) { scopeRef.current = null; }
      }
      const scope = scopeRef.current;
      const [, setLocaleTick] = React.useState(0);
      React.useEffect(() => {
        if (typeof _ctx?.locale?.subscribe === 'function') return _ctx.locale.subscribe(() => setLocaleTick((c) => c + 1));
      }, []);
      const [writable, setWritable] = React.useState(true);
      const [msgIsError, setMsgIsError] = React.useState(false);
      const dict = resolveLocaleDict(_ctx);
      const tt = (k, params) => {
        let str = (typeof t === 'function' ? t(k) : null) || dict[k] || en[k] || k;
        if (params && typeof params === 'object') {
          for (const [pk, pv] of Object.entries(params)) str = str.replace(new RegExp('\\{' + pk + '\\}', 'g'), String(pv));
        }
        return str;
      };
      React.useEffect(() => {
        if (!scope) { setStatus('unavailable'); return; }
        let cancelled = false;
        const syncFromSnapshot = (snap) => {
          if (!snap || typeof snap !== 'object') return;
          if ('writable' in snap) setWritable(snap.writable !== false);
          if ('status' in snap) {
            if (snap.status === 'loading') { setStatus('loading'); return; }
            if (snap.status === 'unavailable') { setStatus('unavailable'); return; }
          }
          const vals = snap.value !== undefined ? snap.value : (snap.values !== undefined ? snap.values : snap);
          if (vals && typeof vals === 'object') {
            const names = Array.isArray(vals.progressToolNames) ? vals.progressToolNames : DEFAULTS.progressToolNames;
            const strict = Array.isArray(vals.strictTools) ? vals.strictTools : DEFAULTS.strictTools;
            const stopList = Array.isArray(vals.stopPatterns) ? vals.stopPatterns : DEFAULTS.stopPatterns;
            const pseudoList = Array.isArray(vals.pseudoToolCallPatterns) ? vals.pseudoToolCallPatterns : DEFAULTS.pseudoToolCallPatterns;
            setDraft((d) => ({
              ...d, ...DEFAULTS, ...vals, progressToolNamesText: names.join(', '), strictToolsText: strict.join(', '), stopPatternsText: stopList.join(', '), pseudoToolCallPatternsText: pseudoList.join(', '),
              sideEffectToolsText: (Array.isArray(vals.sideEffectTools) ? vals.sideEffectTools : DEFAULTS.sideEffectTools).join(', '), sideEffectShellPatternsText: (Array.isArray(vals.sideEffectShellPatterns) ? vals.sideEffectShellPatterns : DEFAULTS.sideEffectShellPatterns).join(', '),
              delegationToolNamesText: (Array.isArray(vals.delegationToolNames) && vals.delegationToolNames.length ? vals.delegationToolNames : DEFAULTS.delegationToolNames).join(', '), perToolLimitsText: (Array.isArray(vals.perToolLimits) ? vals.perToolLimits : DEFAULTS.perToolLimits).join(', '),
              contextPresetRulesText: (Array.isArray(vals.contextPresetRules) ? vals.contextPresetRules : DEFAULTS.contextPresetRules).join(', '),
              customRulesText: (Array.isArray(vals.customRules) ? vals.customRules : DEFAULTS.customRules).join('\n'), untrustedOutputToolsText: (Array.isArray(vals.untrustedOutputTools) && vals.untrustedOutputTools.length ? vals.untrustedOutputTools : DEFAULTS.untrustedOutputTools).join(', '), fuzzyExemptToolsText: (Array.isArray(vals.fuzzyExemptTools) ? vals.fuzzyExemptTools : DEFAULTS.fuzzyExemptTools).join(', '),
            }));
          }
          setStatus('ready');
        };
        try {
          if (typeof scope.getSnapshot === 'function') syncFromSnapshot(scope.getSnapshot());
          else if (typeof scope.get === 'function') Promise.resolve(scope.get()).then((s) => { if (!cancelled) syncFromSnapshot(s); }).catch(() => { if (!cancelled) setStatus('unavailable'); });
          else setStatus('unavailable');
        } catch (_) { if (!cancelled) setStatus('unavailable'); }
        const unsub = typeof scope.subscribe === 'function' ? scope.subscribe(() => {
          if (!cancelled && typeof scope.getSnapshot === 'function') {
            try { syncFromSnapshot(scope.getSnapshot()); } catch (err) { setMsgIsError(true); setMsg(String(err && err.message || err)); }
          }
        }) : null;
        return () => { cancelled = true; if (typeof unsub === 'function') unsub(); };
      }, [scope]);
      React.useEffect(() => {
        if (!isExpanded) return;
        let cancelled = false;
        setUpdateState((s) => ({ ...s, checking: true, error: '' }));
        (async () => {
          try {
            const res = await fetchWithTimeout('/api/@goodandready/dsh-agent-loop-guard/update');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (cancelled) return;
            setUpdateState((s) => ({ ...s, checking: false, updateAvailable: Boolean(data.updateAvailable), currentVersion: data.currentVersion || '', latestVersion: data.latestVersion || '',
              updating: false, notice: '', error: '', canAutoUpdate: data.canAutoUpdate !== false, isDesktop: !!data.isDesktop }));
          } catch (err) {
            if (!cancelled) setUpdateState((s) => ({ ...s, checking: false, error: tt('checkUpdateFailed') }));
          }
        })();
        const loadTelemetry = async () => {
          try {
            const res = await fetchWithTimeout('/api/@goodandready/dsh-agent-loop-guard/telemetry');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (cancelled) return;
            setTelemetry({ totalViolations: Number(data.totalViolations) || 0, steeredCount: Number(data.steeredCount) || 0, totalTruncations: Number(data.totalTruncations) || 0, totalOverrides: Number(data.totalOverrides) || 0, byCode: data.byCode || {}, lastViolation: data.lastViolation || null, incidents: Array.isArray(data.incidents) ? data.incidents : [], activeSessions: Array.isArray(data.activeSessions) ? data.activeSessions : [], snoozeActive: Boolean(data.snoozeActive), snoozeRemainingSec: Number(data.snoozeRemainingSec) || 0, version: data.version || '', thresholds: data.thresholds || {}, diagnostic: data.diagnostic || null, error: null });
          } catch (err) {
            if (!cancelled) setTelemetry((t) => ({ ...t, error: tt('telemetryLoadFailed') }));
          }
        };
        loadTelemetry();
        const telemetryTimer = typeof setInterval === 'function' ? setInterval(loadTelemetry, 5000) : null;
        return () => { cancelled = true; if (telemetryTimer !== null && typeof clearInterval === 'function') clearInterval(telemetryTimer); };
      }, [isExpanded]);
      const editable = status === 'ready' && writable;
      async function onSave() {
        if (!scope || saving || !editable) return;
        setSaving(true); setMsg(''); setMsgIsError(false);
        const parsed = parseNumericDraft(draft);
        if (parsed.invalid.length) {
          setSaving(false); setMsgIsError(true);
          setMsg(parsed.invalid.map(({ key, min, max, decimal }) => tt(key) + ': ' + (decimal ? tt('invalidThreshold', { min, max }) : tt('invalidNumber', { min }))).join('; '));
          return;
        }
        const payload = buildSettingsPayload(draft, parsed.values);
        const snapshot = typeof scope.getSnapshot === 'function' ? scope.getSnapshot() : null;
        if (snapshot && snapshot.writable === false) { setSaving(false); setMsgIsError(true); setMsg(tt('readOnlyProfile')); return; }
        const errs = [];
        try {
          if (typeof scope.mutate === 'function') {
            const ok = await scope.mutate(buildSettingsOps(payload), snapshot?.revision);
            if (ok === false) errs.push(tt('saveRejected'));
          } else {
            for (const [k, v] of Object.entries(payload)) {
              try { if ((await scope.set(k, v)) === false) errs.push(k + ': ' + tt('saveRejected')); }
              catch (e) { errs.push(k + ': ' + (e && e.message || String(e))); }
            }
          }
        } catch (e) { errs.push(e && e.message || String(e)); }
        setSaving(false);
        if (errs.length) { setMsgIsError(true); setMsg(errs.join('; ')); }
        else setMsg(tt('saved'));
      }
      function applyPreset(name) {
        if (!CLIENT_PRESETS[name]) return;
        setDraft((d) => ({ ...d, ...CLIENT_PRESETS[name] }));
        setMsgIsError(false);
        setMsg(tt('presetApplied', { name: tt('preset' + name.charAt(0).toUpperCase() + name.slice(1)) }));
      }
      function onCopyDump() {
        try {
          const dump = telemetry.diagnostic || { version: telemetry.version || updateState.currentVersion || 'unknown', thresholds: telemetry.thresholds || {}, telemetry: { totalViolations: telemetry.totalViolations || 0, steeredCount: telemetry.steeredCount || 0, totalTruncations: telemetry.totalTruncations || 0, totalOverrides: telemetry.totalOverrides || 0, byCode: telemetry.byCode || {}, lastViolation: telemetry.lastViolation || null }, incidents: telemetry.incidents || [] };
          const clip = typeof navigator !== 'undefined' && navigator.clipboard?.writeText
            ? navigator.clipboard.writeText(JSON.stringify(dump)) : Promise.reject(new Error('clipboard unavailable'));
          Promise.resolve(clip).then(() => { setMsgIsError(false); setMsg(tt('dumpCopied')); }).catch(() => { setMsgIsError(true); setMsg(tt('copyFailed')); });
        } catch (e) { setMsgIsError(true); setMsg(tt('copyFailed')); }
      }
      async function onTriggerUpdate() {
        if (updateState.updating) return;
        setUpdateState((s) => ({ ...s, updating: true, error: '', notice: '' }));
        try {
          const res = await fetchWithTimeout('/api/@goodandready/dsh-agent-loop-guard/update', { method: 'POST', headers: { 'x-dsh-plugin-update': '1' } });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error(data.error || 'HTTP ' + res.status);
          setUpdateState((s) => ({ ...s, updating: false, updateAvailable: false, currentVersion: data.updatedVersion || s.latestVersion,
            notice: tt('updateSuccess', { v: data.updatedVersion || s.latestVersion }) }));
        } catch (err) { setUpdateState((s) => ({ ...s, updating: false, error: tt('updateFailed', { msg: err.message || String(err) }) })); }
      }
      async function onResetTelemetry() {
        try {
          const res = await fetchWithTimeout('/api/@goodandready/dsh-agent-loop-guard/telemetry', { method: 'POST', headers: { 'x-dsh-loop-guard': '1' } });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          setTelemetry({ totalViolations: 0, steeredCount: 0, totalTruncations: 0, totalOverrides: 0, byCode: {}, lastViolation: null, incidents: [], activeSessions: [], snoozeActive: telemetry.snoozeActive, snoozeRemainingSec: telemetry.snoozeRemainingSec, version: telemetry.version || '', thresholds: telemetry.thresholds || {}, diagnostic: telemetry.diagnostic || null, error: null });
          setMsgIsError(false); setMsg(tt('statsResetDone'));
        } catch (err) { setMsgIsError(true); setMsg(tt('statsResetFailed')); }
      }
      async function onOverride(action, extra) {
        try {
          const body = action === 'extend' ? { action, extra } : (action === 'snooze' ? { action, durationSec: extra } : { action });
          const res = await fetchWithTimeout('/api/@goodandready/dsh-agent-loop-guard/override', { method: 'POST', headers: { 'x-dsh-loop-guard': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.error) throw new Error(data.error || ('HTTP ' + res.status));
          setTelemetry((t) => ({ ...t, snoozeActive: Boolean(data.snoozeActive), snoozeRemainingSec: Number(data.snoozeRemainingSec) || 0, totalOverrides: Number(data.totalOverrides) || ((t.totalOverrides || 0) + 1) }));
          setMsgIsError(false); setMsg(tt('overrideDone'));
        } catch (err) { setMsgIsError(true); setMsg(tt('overrideFailed', { msg: err && err.message || String(err) })); }
      }
      const renderChevron = () => {
        const cls = 'alg-chevron' + (expanded ? ' expanded' : '');
        if (PrimitivesChevron) return React.createElement(PrimitivesChevron, { className: cls, style: { width: 14, height: 14, color: 'inherit' } });
        return React.createElement('svg', { className: cls, width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', style: { flexShrink: 0 } }, React.createElement('polyline', { points: '6 9 12 15 18 9' }));
      };
      const field = (key, input) => {
        const id = 'alg-' + key;
        const linkedInput = React.isValidElement && React.isValidElement(input) ? React.cloneElement(input, { id }) : input;
        return React.createElement('div', { key, className: 'alg-field' }, React.createElement('label', { htmlFor: id }, tt(key)), linkedInput);
      };
      const num = (k) => React.createElement('input', { type: 'number', step: k === 'fuzzySimilarityThreshold' ? '0.01' : '1', className: 'alg-input', value: draft[k], disabled: !editable, onChange: (e) => setDraft((d) => ({ ...d, [k]: e.target.value })) });
      const str = (k) => React.createElement('input', { type: 'text', className: 'alg-input', value: draft[k], disabled: !editable, onChange: (e) => setDraft((d) => ({ ...d, [k]: e.target.value })) });
      const check = (k) => React.createElement('label', { key: k, className: 'alg-checkbox-label' }, React.createElement('input', { type: 'checkbox', checked: !!draft[k], disabled: !editable, onChange: (e) => setDraft((d) => ({ ...d, [k]: e.target.checked })) }), tt(k));
      const stateBanner = status === 'loading' ? { role: 'status', live: 'polite', color: 'var(--dsw-alias-label-secondary)', text: tt('settingsLoading') }
        : status === 'unavailable' ? { role: 'alert', live: 'assertive', color: 'var(--dsw-alias-state-error-primary)', text: tt('settingsUnavailable') }
        : !writable ? { role: 'alert', live: 'assertive', color: 'var(--dsw-alias-state-warn-primary)', text: tt('readOnlyProfile') } : null;
      const header = React.createElement('button', { className: 'alg-header-btn', onClick: () => setExpanded(!expanded), 'aria-expanded': expanded },
        React.createElement('span', { style: { display: 'flex', flexDirection: 'column' } },
          React.createElement('span', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 } }, tt('title'),
            React.createElement('span', { style: { fontSize: 11, fontWeight: 500, padding: '2px 6px', borderRadius: 6, background: 'color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, transparent)', color: 'var(--dsw-alias-brand-primary)' } }, updateState.currentVersion ? 'v' + updateState.currentVersion : (updateState.checking ? '…' : '—'))
          ),
          React.createElement('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, tt('sub'))
        ),
        renderChevron()
      );
      const body = React.createElement('div', { className: 'alg-body' },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
          React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              React.createElement('span', { style: { fontSize: 13, fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } }, tt('version') + ': ' + (updateState.currentVersion ? 'v' + updateState.currentVersion : '—')),
              React.createElement('span', {
                style: { fontSize: 11, padding: '1px 6px', borderRadius: 4,
                  background: updateState.updateAvailable ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, transparent)' : 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 15%, transparent)',
                  color: updateState.updateAvailable ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-state-success-primary)' }
              }, updateState.checking ? tt('updateChecking') : (updateState.updateAvailable ? tt('updateAvailable', { v: updateState.latestVersion }) : (updateState.currentVersion ? tt('upToDate') : '—')))
            ),
            updateState.error && React.createElement('span', { role: 'alert', 'aria-live': 'assertive', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 } }, updateState.error)
          ),
          updateState.updateAvailable && ((updateState.isDesktop || !updateState.canAutoUpdate)
            ? React.createElement('span', { className: 'alg-updater-hint', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, tt('updateViaPluginsPage'))
            : React.createElement('button', { className: 'alg-btn-updater', onClick: onTriggerUpdate, disabled: updateState.updating }, updateState.updating ? tt('updating') : tt('updateNow')))
        ),
        updateState.notice && React.createElement('div', { role: 'status', 'aria-live': 'polite',
          style: { padding: '8px 12px', marginBottom: 12, background: 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent)', color: 'var(--dsw-alias-state-success-primary)', borderRadius: 6, fontSize: 12, border: '1px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 20%, transparent)' }
        }, updateState.notice),
        stateBanner && React.createElement('div', { role: stateBanner.role, 'aria-live': stateBanner.live,
          style: { padding: '8px 12px', marginTop: 10, borderRadius: 6, fontSize: 12, border: '1px solid var(--dsw-alias-border-l2)', color: stateBanner.color }
        }, stateBanner.text),
        React.createElement('div', { className: 'alg-presets' },
          React.createElement('span', { style: { fontSize: 12, fontWeight: 500, color: 'var(--dsw-alias-label-secondary)', marginRight: 4 } }, tt('presetsTitle') + ':'),
          React.createElement('button', { type: 'button', className: 'alg-btn-preset', disabled: !editable, onClick: () => applyPreset('strict') }, tt('presetStrict')),
          React.createElement('button', { type: 'button', className: 'alg-btn-preset', disabled: !editable, onClick: () => applyPreset('balanced') }, tt('presetBalanced')),
          React.createElement('button', { type: 'button', className: 'alg-btn-preset', disabled: !editable, onClick: () => applyPreset('autonomous') }, tt('presetAutonomous'))
        ),
        React.createElement(IncidentTelemetryPanel, { telemetry, tt, onCopyDump, onResetTelemetry, onOverride, showTuningHint: Number(draft.maxToolAttemptsPerTurn) <= 16 }),
        field('maxToolAttemptsPerTurn', num('maxToolAttemptsPerTurn')), field('maxProgressToolCallsPerTurn', num('maxProgressToolCallsPerTurn')),
        field('maxCallsPerRepeatGroup', num('maxCallsPerRepeatGroup')), field('strictTools', str('strictToolsText')), field('strictToolLimit', num('strictToolLimit')), check('blockExactDuplicates'), check('dryRunMode'), check('assistantOutputGuard'),
        field('maxRepeatedAssistantLines', num('maxRepeatedAssistantLines')), field('maxRepeatedAssistantBlocks', num('maxRepeatedAssistantBlocks')), field('maxAssistantBlockChars', num('maxAssistantBlockChars')), field('progressToolNames', str('progressToolNamesText')),
        field('pseudoToolCallThreshold', num('pseudoToolCallThreshold')), field('stopPatterns', str('stopPatternsText')), field('pseudoToolCallPatterns', str('pseudoToolCallPatternsText')), check('oscillationDetection'), field('maxOscillationRepeats', num('maxOscillationRepeats')),
        check('payloadBloatGuard'), field('maxToolResultChars', num('maxToolResultChars')), check('errorThrashingGuard'), field('maxConsecutiveFailures', num('maxConsecutiveFailures')), check('adaptiveSteering'), check('targetQuotaGuard'),
        field('maxUnchangedReadsPerTarget', num('maxUnchangedReadsPerTarget')), field('maxReadsPerTarget', num('maxReadsPerTarget')), field('maxEditsPerTarget', num('maxEditsPerTarget')), field('maxTargetAttempts', num('maxTargetAttempts')),
        field('maxTargetDenialsBeforeEscalation', num('maxTargetDenialsBeforeEscalation')), field('maxEmptyResultStreak', num('maxEmptyResultStreak')), field('maxReadOnlyStreak', num('maxReadOnlyStreak')),
        field('maxNearDuplicateCalls', num('maxNearDuplicateCalls')), field('fuzzySimilarityThreshold', num('fuzzySimilarityThreshold')), field('fuzzyExemptTools', str('fuzzyExemptToolsText')), field('maxEditOscillationsPerTarget', num('maxEditOscillationsPerTarget')),
        check('reasoningOutputGuard'), field('maxRepeatedReasoningLines', num('maxRepeatedReasoningLines')), field('maxReasoningCharsPerTurn', num('maxReasoningCharsPerTurn')),
        field('maxSchemaErrorsPerTool', num('maxSchemaErrorsPerTool')), field('maxWriteCharsPerTargetPerTurn', num('maxWriteCharsPerTargetPerTurn')),
        field('sideEffectTools', str('sideEffectToolsText')), field('sideEffectShellPatterns', str('sideEffectShellPatternsText')), field('delegationToolNames', str('delegationToolNamesText')),
        field('maxSideEffectCallsPerTurn', num('maxSideEffectCallsPerTurn')), field('maxSideEffectDuplicates', num('maxSideEffectDuplicates')), field('toolQuarantineErrorThreshold', num('toolQuarantineErrorThreshold')),
        field('toolQuarantineSec', num('toolQuarantineSec')), field('maxDelegationsPerTurn', num('maxDelegationsPerTurn')), field('maxDelegationDepth', num('maxDelegationDepth')),
        field('perToolLimits', str('perToolLimitsText')), field('maxTurnToolResultChars', num('maxTurnToolResultChars')), field('maxTurnDurationSec', num('maxTurnDurationSec')),
        field('maxParallelToolCallsPerStep', num('maxParallelToolCallsPerStep')), field('maxToolCallsPerMinute', num('maxToolCallsPerMinute')),
        field('contextPresetRules', str('contextPresetRulesText')), field('crossTurnMemoryTurns', num('crossTurnMemoryTurns')), field('crossTurnMemoryTtlSec', num('crossTurnMemoryTtlSec')), field('customRules', str('customRulesText')), field('untrustedOutputTools', str('untrustedOutputToolsText')), field('maxReflexiveChainDepth', num('maxReflexiveChainDepth')),
        field('maxPostCompactionRereads', num('maxPostCompactionRereads')), field('compactionDigestTtlSec', num('compactionDigestTtlSec')),
        field('auditLogPath', str('auditLogPath')), field('auditLogMaxBytes', num('auditLogMaxBytes')), field('alertWebhookUrl', str('alertWebhookUrl')), check('enableMetricsEndpoint'),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, paddingTop: 14, borderTop: '1px solid var(--dsw-alias-border-l2)', marginTop: 10 } },
          React.createElement('button', { className: 'alg-btn-primary', onClick: onSave, disabled: saving || !editable }, saving ? tt('saving') : tt('ready')),
          msg && React.createElement('span', { role: 'status', 'aria-live': 'polite', style: { fontSize: 13, color: msgIsError ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-success-primary)' } }, msg)
        )
      );
      if (isBare) return React.createElement('div', { className: 'alg-page' }, body);
      return React.createElement('li', { className: 'alg-card' }, header, expanded && body);
    }
    function PluginItem(props) {
      if (props && props.view === 'summary') {
        const d = resolveLocaleDict(props.ctx);
        return React.createElement('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, d.sub || en.sub);
      }
      return React.createElement(PluginCard, { ...props, bare: Boolean(props && (props.bare || props.view === 'page')) });
    }
    exports.inject = ['slots', 'configForms', 'locale'];
    exports.apply = function apply(ctx) {
      if (typeof ctx.locale?.register === 'function') {
        const reg = () => ctx.locale.register(NS, { en, zh });
        if (typeof ctx.effect === 'function') ctx.effect(reg, 'dsh-agent-loop-guard: locale');
        else reg();
      }
      function registerSlotWhenReady(slotName, registerFn) {
        if (!ctx.slots) return () => {};
        if (typeof ctx.slots.inject === 'function') {
          try {
            return ctx.slots.inject(slotName, () => {
              try { return registerFn(); }
              catch (err) { console.warn('[' + NS + '] Error registering slot ' + slotName + ':', err); return () => {}; }
            });
          } catch (err) {
            console.warn('[' + NS + '] Failed to inject slot ' + slotName + ':', err);
          }
        }
        if (typeof ctx.slots.register === 'function') {
          try { return registerFn(); }
          catch (err) { console.warn('[' + NS + '] Failed direct registration for ' + slotName + ':', err); }
        }
        return () => {};
      }
      const mountSlots = () => {
        const disposers = [];
        const add = (slotName, registerFn) => {
          const off = registerSlotWhenReady(slotName, registerFn);
          if (typeof off === 'function') disposers.push(off);
        };
        add('plugins.row.config', () =>
          ctx.slots.register(
            { name: 'plugins.row.config', key: ROW_CONFIG_KEY, order: 10, locale: NS, inject: () => ({ ctx }) },
            (props) => React.createElement(PluginItem, { ...props, ctx: (props && props.ctx) || ctx })
          )
        );
        add('plugins.item', () =>
          ctx.slots.register(
            { name: 'plugins.item', id: ROW_ID, order: 10, label: () => 'Agent Loop Guard', locale: NS, inject: () => ({ ctx }) },
            (props) => React.createElement(PluginCard, { ...props, ctx: (props && props.ctx) || ctx })
          )
        );
        return () => {
          for (const off of disposers.reverse()) {
            try { off(); }
            catch (err) { console.warn('[' + NS + '] Error disposing slot:', err); }
          }
        };
      };
      if (typeof ctx.effect === 'function') ctx.effect(mountSlots, 'dsh-agent-loop-guard: slots');
      else mountSlots();
    };
    return module.exports;
  },
});
