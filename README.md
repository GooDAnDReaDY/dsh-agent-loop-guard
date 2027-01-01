# 📦 @goodandready/dsh-agent-loop-guard

<div align="center">

<h3>Fail-Closed Runtime Tool-Call & Assistant Output Loop Breaker for DeepSeek Harness</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-agent-loop-guard"><img src="https://img.shields.io/npm/v/@goodandready/dsh-agent-loop-guard.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-agent-loop-guard.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-20%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/All_Author_Projects-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="All Author Projects"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>If you like this plugin, please star it on GitHub</strong> — it shows me that the plugin is useful to you and motivates me to keep developing it.
      <br><br>
      🐛 <strong>If you find a bug or would like to request a feature</strong>, open a GitHub issue in any language — I will review your proposal and implement useful suggestions in a future plugin version.
    </td>
  </tr>
</table>

</div>

---

## ⚡ Overview & Problem Solved

When autonomous AI coding agents encounter unexpected tool failures, ambiguous instructions, or hallucination loops, they often enter infinite retry cycles — repeatedly reading the same directory, editing identical lines without progress, or echoing identical output lines across streaming turns. These loops rapidly exhaust token budgets, lock execution threads, and waste API credits without ever completing user goals.

**`@goodandready/dsh-agent-loop-guard`** is a native host runtime plugin for DeepSeek Harness that intercepts and breaks loops before they spiral out of control:

1. **Progress-Aware Tool-Call Guard**: Employs epoch-based state tracking so that repeated calls are blocked *only* when no meaningful state changes or new evidence appear. Legitimate productive iterations (e.g. `read` ➔ `edit` ➔ `read` ➔ `edit`) remain fully unrestricted.
2. **Assistant Output Loop Breaker**: Detects text-only repetition (identical streaming lines or multi-line markdown blocks) across turns and steps, cleanly canceling runaway generation without damaging session history.
3. **Answer-Only Graceful Fallback**: Instead of terminating abruptly, the plugin triggers structured DSH denials that guide the LLM into answering with text explaining the bottleneck.
4. **Target Quota Guard & Unchanged Re-Read Protection**: Prevents runaway token-burning loops on individual files (such as 20+ re-reads of an unchanged file). Normalizes file paths across operating systems (`extractTargetKey`), detects identical content hashes (`LOOP_GUARD_UNREFRESHED_READ`), and enforces per-target quotas (`LOOP_GUARD_TARGET_QUOTA`) with non-latching denials preserving other tool operations.
5. **Error Thrashing Guard**: Halts runaway failure cycles sharing normalized error signatures (`FS_ENOENT`, `FS_EPERM`, `EXIT_*`, `HTTP_*`, etc.) even when parameters vary.
6. **Smart Steering**: 2-stage defense injecting actionable self-correction directives (`[LOOP_GUARD_STEER]`) before escalating to hard cancellation.
7. **Incident Journal & Diagnostic Dump**: Circular telemetry buffer tracking recent incidents with execution chains and 1-click dump copying in Web UI.
8. **Sensitivity Presets**: 1-click preset selector (`Strict`, `Balanced`, `Autonomous Coding`) for immediate threshold configuration. `Balanced` is a recommended starting profile and is intentionally stricter than the schema defaults.
9. **Zero Core Modifications**: Implemented purely through Cordis lifecycle hooks (`ctx.tools.guard`, `agent/pre-step`, `tools/execute`, `session/event`).

---

## 🏗️ Architecture

```mermaid
graph TD
    subgraph DSH ["DeepSeek Harness Core Runtime"]
        Turn["Agent Turn Execution<br/>(LLM Reasoning & Tool Calls)"]
        Stream["Assistant Output Stream<br/>(text-delta & block-end)"]
        UserStop["User Message Analysis<br/>(Stop words: stop, halt, прекрати)"]
    end

    subgraph LoopGuard ["@goodandready/dsh-agent-loop-guard"]
        ToolInterceptor["ctx.tools.guard Interceptor<br/>(denyReason evaluation)"]
        ProgressEpoch["Progress Epoch Tracker<br/>(Result & Argument Fingerprints)"]
        OutputState["AssistantOutputGuardState<br/>(Line & Block Deduplication)"]
        SafeLogger["Sanitized Event Logger<br/>(Token/Secret Redaction)"]
    end

    subgraph Actions ["Enforcement Actions"]
        Allow["Allow Tool Execution<br/>(Fresh state or valid progress)"]
        Deny["Answer-Only Denial<br/>(Mandates text summary from agent)"]
        Cancel["Session Cancel<br/>(keepInbox: false on runaway text)"]
    end

    Turn -->|Pre-step & Tool call| ToolInterceptor
    ToolInterceptor --> ProgressEpoch
    ProgressEpoch -->|Productive Result Diff| Allow
    ProgressEpoch -->|Duplicate / Budget Exceeded| Deny
    Stream --> OutputState
    OutputState -->|Exceeds Line/Block Repeat Limit| Cancel
    UserStop -->|Immediate Latch| Deny
    Deny -.-> SafeLogger
    Cancel -.-> SafeLogger
```

---

## ✨ Full Feature Breakdown

### 1. Progress-Aware Tool Execution Tracking

Unlike naive counters that blindly limit tool invocations, `dsh-agent-loop-guard` distinguishes between **productive iteration** and **stagnant loops**:

* **Canonical Fingerprinting**: Creates deterministic JSON signatures of tool arguments (`callFingerprint`) and results (`resultFingerprint`).
* **Progress Epochs**: When an edit or command yields a different result, the session transitions to a new progress epoch, resetting the failure budget.
* **Granular HTTP/VCS Safety**: Distinct endpoints and HTTP methods (e.g., Gitea API operations or curl scripts) are never collapsed under a shared base URL.
* **Progress Tool Whitelist**: Designated progress tools (`todo_write`, etc.) maintain independent no-progress budgets so task checklists do not trigger false positives.

### 2. Guard Violation Codes & Enforcement Modes

When a loop is detected, the guard rejects the call with structured diagnostics and enforces **Answer-Only Mode** for the rest of the turn:

| Guard Code | Trigger Condition | Default Limit | Guard Action |
|:---|:---|:---|:---|
| `LOOP_GUARD_STOP` | User sent stop command (`stop`, `halt`, `cancel`, `стоп`, `остановись`, `прекрати`) | Immediate | Rejects tool call; requires immediate text reply |
| `LOOP_GUARD_DUPLICATE` | Identical call arguments with identical result to previous attempt | 1 retry | Blocks exact repeat; demands alternative approach |
| `LOOP_GUARD_REPEAT` | Repeated calls within current group without state change | `maxCallsPerRepeatGroup` (5) | Prevents spinning on single tool |
| `LOOP_GUARD_LIMIT` | Total non-productive tool attempts since last successful progress | `maxToolAttemptsPerTurn` (64) | Caps turn exploratory budget |
| `LOOP_GUARD_PROGRESS_LIMIT` | Successive invocations of progress tools without content changes | `maxProgressToolCallsPerTurn` (16) | Prevents infinite todo-writing loops |
| `LOOP_GUARD_OUTPUT` | Assistant generated identical lines or multi-line blocks | `maxRepeatedAssistantLines` (5) | Cancels session cleanly via `agent.cancel()` |
| `LOOP_GUARD_PSEUDO_TOOL_CALL` | Consecutive completed turns outputting pseudo tool-call syntax (`<invoke>`, etc.) with 0 real tools | `pseudoToolCallThreshold` (3) | Cancels session cleanly via `agent.cancel()` |
| `LOOP_GUARD_OSCILLATION` | Multi-tool alternating cycle (e.g. A ➔ B ➔ A ➔ B) repeated without state change | `maxOscillationRepeats` (3) | Blocks oscillating loop; provides actionable steering guidance |
| `LOOP_GUARD_PAYLOAD_TRUNCATED` | Tool execution output exceeded maximum safe result size | `maxToolResultChars` (65536) | Safely truncates oversized payload (head + tail) with steering banner; records in telemetry |
| `LOOP_GUARD_STAGNATION` | Consecutive empty/no-progress results or an extended read-only streak without progress | `maxEmptyResultStreak` (6) / `maxReadOnlyStreak` (0) | Smart-steers, then blocks; records telemetry/incident (dry-run safe) |
| `LOOP_GUARD_NEAR_DUPLICATE` | Series of near-duplicate calls of one tool with unchanged/failed outcomes | `maxNearDuplicateCalls` (4) | Smart-steers, then blocks; records telemetry/incident |
| `LOOP_GUARD_EDIT_OSCILLATION` | File edit returns to a previously seen state in the current turn | `maxEditOscillationsPerTarget` (2) | Steers per target, then blocks; records telemetry/incident |
| `LOOP_GUARD_SCHEMA_THRASHING` | Repeated argument schema validation errors on one tool | `maxSchemaErrorsPerTool` (3) | Targeted steering, then blocks with schema-specific guidance |
| `LOOP_GUARD_WRITE_CHURN` | Repeated full-file rewrites exceed the per-target write budget | `maxWriteCharsPerTargetPerTurn` (120000) | Steering, then blocks; truncation warning also emitted |
| `sideEffectTools` | `array` | `[]` | Tool name/glob patterns treated as high-risk side effects. |
| `sideEffectShellPatterns` | `array` | `[]` | Optional shell command patterns treated as high-risk side effects. |
| `maxSideEffectCallsPerTurn` | `number` | `5` | Maximum high-risk side-effect calls per turn (0 = disabled). |
| `maxSideEffectDuplicates` | `number` | `1` | Maximum identical side-effect calls before immediate block (0 = disabled). |
| `toolQuarantineErrorThreshold` | `number` | `3` | Consecutive infrastructure errors before tool/MCP quarantine (0 = disabled). |
| `toolQuarantineSec` | `number` | `120` | Tool/MCP quarantine duration in seconds (max 1800). |
| `delegationToolNames` | `array` | `["delegate","subagent","invoke_subagent","spawn_agent","task"]` | Tool names treated as subagent delegation. |
| `maxDelegationsPerTurn` | `number` | `8` | Maximum subagent delegations per turn (0 = disabled). |
| `maxDelegationDepth` | `number` | `3` | Maximum subagent recursion depth (0 = disabled). |
| `perToolLimits` | `array` | `[]` | Per-tool quotas in `tool=limit` format (exact or glob patterns; longest glob wins). |
| `maxTurnToolResultChars` | `number` | `200000` | Maximum cumulative tool result characters per turn (0 = disabled). |
| `maxTurnDurationSec` | `number` | `0` | Maximum turn duration in seconds (0 = disabled; Strict uses 300). |
| `maxParallelToolCallsPerStep` | `number` | `0` | Maximum concurrently active tool calls per step (0 = disabled; Strict uses 8). |
| `maxToolCallsPerMinute` | `number` | `60` | Maximum tool calls in a sliding 60-second window (0 = disabled). |
| `crossTurnMemoryTurns` | `number` | `0` | Cross-turn dead-end memory window in turns (0 = disabled; Strict uses 3, max 20). |
| `crossTurnMemoryTtlSec` | `number` | `600` | Cross-turn dead-end memory TTL in seconds (0 = no TTL). |
| `maxPostCompactionRereads` | `number` | `4` | Maximum unchanged file rereads after compaction/new turn before blocking (0 = disabled). |
| `compactionDigestTtlSec` | `number` | `900` | Post-compaction read digest TTL in seconds. |
| `contextPresetRules` | `array` | `[]` | Context-aware preset rules `workspace:<glob>=<preset>`, `channel:<glob>=<preset>`, `agent:<glob>=<preset>`. |
| `customRules` | `array` | `[]` | Custom rules `toolGlob \| argPattern \| maxCalls [\| hint]` (max 32 rules, pattern length <= 256, ReDoS-safe matcher). |
| `maxReflexiveChainDepth` | `number` | `0` | Max reflexive chain depth from untrusted tool output before steering/blocking (0 = disabled; Strict 5). |
| `untrustedOutputTools` | `array` | `["web_fetch","web_search","http_get","browser_*","bash"]` | Tool globs whose output is treated as untrusted for the reflexive loop shield. |
| `auditLogPath` | `string` | `''` | Optional rotating JSONL audit log path (empty = disabled; no control chars or `..`). |
| `auditLogMaxBytes` | `number` | `1048576` | Rotate audit JSONL to `.1` when the next line would exceed this size. |
| `alertWebhookUrl` | `string` | `''` | Hard-block webhook URL (`https://` or loopback/private LAN `http://`; 30s per-session debounce). |
| `enableMetricsEndpoint` | `boolean` | `false` | Expose read-only Prometheus `/metrics` endpoint to loopback/private LAN clients. |
| `LOOP_GUARD_REASONING_LOOP` | Repeated reasoning phrases inside reasoning or `<think>` stream | `maxRepeatedReasoningLines` (6) | Cancels generation (dry-run logs only) |
| `LOOP_GUARD_REASONING_BUDGET` | Reasoning stream exceeds per-turn character budget | `maxReasoningCharsPerTurn` (60000) | Cancels generation (dry-run logs only) |
| `LOOP_GUARD_SIDE_EFFECT_LIMIT` | Duplicate/capped/error-thrashing high-risk side-effect call | `maxSideEffectCallsPerTurn` (5) / `maxSideEffectDuplicates` (1) | Immediate high-risk block |
| `LOOP_GUARD_TOOL_QUARANTINE` | Tool or MCP server quarantined after infrastructure errors | `toolQuarantineErrorThreshold` (3) | Rejects calls for `toolQuarantineSec` |
| `LOOP_GUARD_DELEGATION_LOOP` | Delegation fan-out, duplicate prompt or recursion depth exceeded | `maxDelegationsPerTurn` (8) / `maxDelegationDepth` (3) | Blocks delegation attempt |
| `LOOP_GUARD_BUDGET_EXCEEDED` | Turn tool-result volume or duration budget exceeded | `maxTurnToolResultChars` (200000) / `maxTurnDurationSec` (0) | 75% steering warning, then answerOnly hard stop |
| `LOOP_GUARD_TOOL_QUOTA` | Per-tool call quota reached | `perToolLimits` / `strictToolLimit` | Steering, non-latching denial, escalation |
| `LOOP_GUARD_BURST_LIMIT` | Parallel overflow or sliding-minute call rate exceeded | `maxParallelToolCallsPerStep` (0) / `maxToolCallsPerMinute` (60) | Parallel non-latching reject; rate steering then block |
| `LOOP_GUARD_CROSS_TURN_LOOP` | Repeated dead-end call from a previous turn | `crossTurnMemoryTurns` (0) / `crossTurnMemoryTtlSec` (600) | Steering then block |
| `LOOP_GUARD_AMNESIA_REREAD` | Rereading unchanged targets after compaction/new turn | `maxPostCompactionRereads` (4) / `compactionDigestTtlSec` (900) | Steering then block |
| `LOOP_GUARD_CUSTOM_RULE` | User-defined custom rule limit exceeded | `customRules` | Steering then block with custom hint |
| `LOOP_GUARD_REFLEXIVE_LOOP` | Arguments copied from untrusted tool output chain | `maxReflexiveChainDepth` (0) / `untrustedOutputTools` | Steering then block |
| `reasoningOutputGuard` | `boolean` | `true` | Enable reasoning/`<think>` loop and budget guard. |
| `maxRepeatedReasoningLines` | `number` | `6` | Maximum repeated reasoning phrases per turn before cancellation (0 = disabled). |
| `maxReasoningCharsPerTurn` | `number` | `60000` | Maximum reasoning characters per turn before cancellation (0 = disabled). |
| `maxSchemaErrorsPerTool` | `number` | `3` | Maximum schema validation errors per tool per turn before blocking (0 = disabled). |
| `maxWriteCharsPerTargetPerTurn` | `number` | `120000` | Maximum write characters per target file per turn (0 = disabled). |

### 3. Assistant Output Stream Guard

Runaway LLM generation can manifest as repetitive narration without tool calls. The output guard monitors streaming text in real time:

* **Line Normalization**: Collapses carriage returns and whitespace to catch formatted repetition.
* **Multi-Line Block Detection**: Hashes blocks up to `maxAssistantBlockChars` (16,384 bytes) to detect cyclical paragraph generation.
* **Active Tool Immunity**: While tool calls are executing, output cancellation is temporarily suppressed to avoid false alarms during long tasks.
* **Lossless Deduplication**: Cleanses streaming chunks and message buffers without losing valid context.

### 4. Enterprise Privacy & Token Redaction

All loop guard warning logs automatically redact sensitive credentials:
* Bearer tokens, passwords, cookies, and query parameter secrets (`token=`, `api-key=`, `secret=`) are replaced with `[redacted]` before reaching logs.
* Deeply nested argument trees are bounded to prevent memory leaks during massive JSON payloads.

### 5. Native WebUI Settings, Telemetry & One-Click Updater

* **Integrated Settings Card**: Placed directly inside DSH Web UI under *Settings ➔ Plugins ➔ Plugin Settings* (`plugins.item` / `plugins.row.config`).
* **Native DSH Design System**: Styled exclusively using standard DSH design variables (`--dsw-alias-*`), accessible `<label>`/`<input>` associations (`htmlFor`/`id`), and smooth chevron rotation without external UI dependencies.
* **Live Protection Telemetry**: Real-time counters of blocked loops (`LOOP_GUARD_DUPLICATE`, `LOOP_GUARD_REPEAT`, `LOOP_GUARD_LIMIT`, `LOOP_GUARD_OUTPUT`) with instant statistics reset via `/api/@goodandready/dsh-agent-loop-guard/telemetry`.
* **One-Click In-Place Updater**: Seamless version verification against the npm registry and one-click upgrades via authenticated loopback API (`/api/@goodandready/dsh-agent-loop-guard/update`).

---

## Requirements

- DeepSeek Harness (`dsh`) `engines.dsh`: `>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`.
- Node.js 20+ runtime (provided by DSH).
- Access to the npm registry is needed only for optional update checks and one-click updates.

## 📦 Installation

Install via DeepSeek Harness CLI:

```bash
dsh plugin --profile web add @goodandready/dsh-agent-loop-guard
```

Restart DSH Web UI and reload your workspace.

---

## ⚙️ Configuration

Configure via `config.yaml` or through the Web UI settings:

```yaml
# config.yaml
dsh-agent-loop-guard:
  maxToolAttemptsPerTurn: 64
  maxProgressToolCallsPerTurn: 16
  progressToolNames:
    - todo_write
  maxCallsPerRepeatGroup: 5
  blockExactDuplicates: true
  assistantOutputGuard: true
  maxRepeatedAssistantLines: 5
  maxRepeatedAssistantBlocks: 5
  maxAssistantBlockChars: 16384
```

### Settings Reference Table

| Key | Type | Default | Description |
|:---|:---|:---|:---|
| `maxToolAttemptsPerTurn` | `number` | `64` | Maximum un-productive tool attempts allowed before forcing an answer. Set to `0` to disable aggregate budget. |
| `maxProgressToolCallsPerTurn` | `number` | `16` | Maximum consecutive calls to progress tools (`todo_write`) without substantive progress. |
| `progressToolNames` | `array` | `["todo_write"]` | Array of tool names considered progress markers. |
| `maxCallsPerRepeatGroup` | `number` | `5` | Maximum tool calls allowed within the same repeat group without producing a new result. |
| `maxCallsPerToolPerTurn` | `number` | `5` | *(Deprecated)* Legacy alias for `maxCallsPerRepeatGroup`. If both are specified, `maxCallsPerRepeatGroup` takes precedence. Omitted from UI card to avoid confusion. |
| `strictTools` | `array` | `[]` | Array of tool names subjected to lower repeat tolerance (e.g. mutating tools). |
| `strictToolLimit` | `number` | `3` | Maximum repeat count allowed for tools specified in `strictTools`. |
| `blockExactDuplicates` | `boolean` | `true` | Immediately block consecutive identical calls with zero state change. |
| `dryRunMode` | `boolean` | `false` | Audit mode: logs violations and tracks telemetry without aborting or modifying tool calls. |
| `assistantOutputGuard` | `boolean` | `true` | Enable real-time detection and cancellation of repetitive assistant output loops. |
| `maxRepeatedAssistantLines` | `number` | `5` | Threshold of consecutive identical output lines to trigger session cancellation. |
| `maxRepeatedAssistantBlocks` | `number` | `5` | Threshold of repeated multi-line markdown blocks before aborting generation. |
| `maxAssistantBlockChars` | `number` | `16384` | Maximum byte length captured for block fingerprinting. |
| `pseudoToolCallThreshold` | `number` | `3` | Consecutive completed turns with pseudo tool calls and 0 real tools before cancellation (0 = disabled). |
| `pseudoToolCallPatterns` | `array` | `[]` | Slash-delimited regex (`/pattern/flags`) or literal string patterns for pseudo tool-call detection. |
| `stopPatterns` | `array` | `[]` | Slash-delimited regex (`/pattern/flags`) or literal string patterns for user stop commands. |
| `oscillationDetection` | `boolean` | `true` | Enable detection of alternating ping-pong cycles across tools (e.g. A ➔ B ➔ A ➔ B). |
| `maxOscillationRepeats` | `number` | `3` | Maximum cycles of 2-4 step oscillations permitted before loop block. |
| `payloadBloatGuard` | `boolean` | `true` | Enable truncation and payload guard for oversized tool responses. |
| `maxToolResultChars` | `number` | `65536` | Maximum allowed character length for tool results before truncating (0 = disabled). |
| `errorThrashingGuard` | `boolean` | `true` | Enable fail-loop detection and fast-abort on repeated tool errors. |
| `maxConsecutiveFailures` | `number` | `4` | Maximum consecutive tool errors before error thrashing block is enforced. |
| `adaptiveSteering` | `boolean` | `true` | Enable smart steering to guide agents toward recovery before hard turn termination. |
| `targetQuotaGuard` | `boolean` | `true` | Enable target-level per-file and per-resource quota protection. |
| `maxUnchangedReadsPerTarget` | `number` | `3` | Maximum repeated reads of an unchanged file/resource target before refusal. |
| `maxReadsPerTarget` | `number` | `6` | Maximum total read operations allowed on a single target per turn. |
| `maxEditsPerTarget` | `number` | `8` | Maximum edit or write operations allowed on a single target per turn. |
| `maxTargetAttempts` | `number` | `12` | Maximum total tool operations allowed across all actions for a single target per turn. |
| `maxTargetDenialsBeforeEscalation` | `number` | `3` | Maximum non-latching target-quota denials on the same target before escalating to text-only mode. |
| `maxEmptyResultStreak` | `number` | `6` | Maximum consecutive empty/no-progress tool results before stagnation steering/block (0 = disabled). |
| `maxReadOnlyStreak` | `number` | `0` | Maximum consecutive read/search/inspect calls without a progress step (0 = disabled; Strict preset uses 12). |
| `maxNearDuplicateCalls` | `number` | `4` | Maximum near-duplicate calls of one tool with unchanged/failed outcomes before blocking (0 = disabled). |
| `fuzzySimilarityThreshold` | `number` | `0.85` | Jaccard similarity threshold for near-duplicate detection (0.5-0.99). |
| `fuzzyExemptTools` | `array` | `["read_image"]` | Tool names/globs whose calls differ by content and are exempt from the fuzzy near-duplicate guard (exact duplicate, quota and budget guards still apply). |
| `maxEditOscillationsPerTarget` | `number` | `2` | Maximum edit-revert oscillations per target file per turn before blocking (0 = disabled). |

---

## 🧪 Testing & Verification

The reviewed `package-lock.json` pins the peer dependency graph used for audit and CI. Use `npm ci` for a clean, lockfile-respecting install:

```bash
npm ci
npm test
npm run check
npm audit --omit=dev --audit-level=high
```

---

## 🖼️ Visual Verification

![Agent Loop Guard settings card v0.3.11 — ready, validation error, and saved states](media/visual-verification.png)

## 📄 License

* **License**: MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
* **Changelog**: Detailed release history and migration notes are maintained in [CHANGELOG.md](CHANGELOG.md).

## Trace Replay & Diagnostic Export
Replay a recorded JSON/JSONL session trace offline through the guard with any preset or custom config:

```bash
node scripts/replay-trace.mjs trace.jsonl --preset balanced
node scripts/replay-trace.mjs trace.jsonl --preset strict --json
node scripts/replay-trace.mjs trace.jsonl --config config.json
```

Supported events: `turn`, `tool_call` (`name`, `args`, `callId`), `tool_result` (`callId`, `result`), `assistant_text` (`text`). The report includes call/turn totals, first Smart Steering, first hard block (code, reason, response length), prevented calls/output chars, and a Strict/Balanced/Autonomous comparison table. In Web UI telemetry, **Copy Diagnostic JSON** copies a sanitized dump with plugin version, numeric thresholds, counters and redacted incidents (no absolute paths, raw session IDs, arguments or secrets).

## Prometheus Metrics
Set `enableMetricsEndpoint: true` to expose read-only Prometheus/OpenMetrics text metrics at `/api/@goodandready/dsh-agent-loop-guard/metrics` (GET only, loopback and private LAN only, core DSH request gate enforced; returns 404 while disabled and 403 for untrusted sources). Exported metrics: `dsh_loop_guard_violations_total{code}`, `dsh_loop_guard_steering_total`, `dsh_loop_guard_truncations_total`, `dsh_loop_guard_active_sessions`, `dsh_loop_guard_info{version}`.

```yaml
scrape_configs:
  - job_name: dsh-agent-loop-guard
    metrics_path: /api/@goodandready/dsh-agent-loop-guard/metrics
    static_configs:
      - targets: ['127.0.0.1:3080']
```
