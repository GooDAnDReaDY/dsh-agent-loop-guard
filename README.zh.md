# 📦 @goodandready/dsh-agent-loop-guard

<div align="center">

<h3>面向 DeepSeek Harness 的工具调用与智能体流式输出死循环熔断引擎</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-agent-loop-guard"><img src="https://img.shields.io/npm/v/@goodandready/dsh-agent-loop-guard.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-agent-loop-guard.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-20%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/作者全部项目-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="作者全部项目"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>如果您喜欢这个插件，请在 GitHub 上为它点亮 Star</strong> — 这能让我知道插件对您有用，并鼓励我继续开发和维护它。
      <br><br>
      🐛 <strong>如果您发现 Bug 或希望增加功能</strong>，请使用任意语言在 GitHub 上提交 Issue — 我会评估您的建议，并在后续版本中实现有价值的改进。
    </td>
  </tr>
</table>

</div>

---

## ⚡ 核心定位与解决痛点

在自主 AI 智能体执行复杂多阶段研发任务时，遇到工具调用异常、指令模糊或模型幻觉时，极易陷入无限重试死循环：反复读取同一文件、以完全相同的参数反复调用工具却无实际产出，或在流式输出中无限重复相同的文本。此类死循环不仅迅速耗尽上下文 Token 预算，还会导致 UI 卡死与 API 额度浪费。

**`@goodandready/dsh-agent-loop-guard`** 是专为 DeepSeek Harness 打造的原生宿主运行时防死循环熔断插件，无需修改 DSH 核心代码即可提供全面防护：

1. **进度感知型工具防循环（Progress-Aware Epochs）**：仅在工具调用未产生任何状态变化或新证据时判定为死循环。合法的有效迭代（如 `读` ➔ `写` ➔ `读` ➔ `写`）完全不受限制。
2. **文本输出流防死循环（Assistant Output Guard）**：实时监测智能体流式输出，精准识别跨回合或跨步骤的单行及多行 Markdown 段落重复，安全中断生成而不破坏历史对话。
3. **平滑降级至仅回答模式（Answer-Only Mode）**：触发死循环拦截时，向模型返回结构化 DSH 拒绝信息，强制要求模型输出文本向用户说明当前遇到的瓶颈。
4. **目标配额守卫与无变化重复读取保护（Target Quota Guard）**：防止智能体针对单个文件无限空转消耗 Token（如重复读取未变动文件 20+ 次）。自动规范化跨平台路径（`extractTargetKey`），检测无变化内容哈希（`LOOP_GUARD_UNREFRESHED_READ`），施加单目标调用配额（`LOOP_GUARD_TARGET_QUOTA`），并提供非全局锁定的点对点拒绝机制。
5. **工具重复报错拦截（Error Thrashing Guard）**：即使调用参数不同，也能归一化识别相同错误类型（`FS_ENOENT`、`EXIT_*`、`HTTP_*` 等）并阻断无效重试。
6. **智能自纠正引导（Smart Steering）**：两阶段保护机制，在硬熔断前提供纠偏提示（`[LOOP_GUARD_STEER]`），引导模型自主改变策略。
7. **拦截日志与一键诊断包**：环形遥测缓冲区记录最近事件及其调用链，并在设置面板提供一键复制诊断数据功能。
8. **灵敏度预设（Presets）**：设置卡片提供 Strict / Balanced / Autonomous 一键预设切换。
9. **日志隐私脱敏**：所有安全警告日志自动对 Token、密码、API Key 等敏感数据进行 `[redacted]` 掩码处理。

---

## 🏗️ 架构设计

```mermaid
graph TD
    subgraph DSH ["DeepSeek Harness 核心运行时"]
        Turn["智能体回合执行<br/>(LLM 推理与工具调用)"]
        Stream["助手流式输出<br/>(text-delta 与 block-end)"]
        UserStop["用户指令分析<br/>(停止词识别: stop, halt, 停止)"]
    end

    subgraph LoopGuard ["@goodandready/dsh-agent-loop-guard"]
        ToolInterceptor["ctx.tools.guard 拦截器<br/>(执行前校验 denyReason)"]
        ProgressEpoch["进度纪元追踪器<br/>(参数与结果哈希签名)"]
        OutputState["AssistantOutputGuardState<br/>(重复单行与段落判定)"]
        SafeLogger["脱敏事件日志器<br/>(敏感凭证掩码)"]
    end

    subgraph Actions ["防护动作"]
        Allow["放行工具执行<br/>(产生新结果或有效进展)"]
        Deny["拦截并强制文本回答<br/>(要求智能体总结原因)"]
        Cancel["平滑取消当前会话<br/>(keepInbox: false 中止失控输出)"]
    end

    Turn -->|agent/pre-step & 工具调用| ToolInterceptor
    ToolInterceptor --> ProgressEpoch
    ProgressEpoch -->|确认产生新状态| Allow
    ProgressEpoch -->|重复无进展或超额| Deny
    Stream --> OutputState
    OutputState -->|超出文本重复阈值| Cancel
    UserStop -->|即刻锁定停止| Deny
    Deny -.-> SafeLogger
    Cancel -.-> SafeLogger
```

---

## ✨ 核心特性深度解析

### 1. 进度感知型工具调用判定

与盲目统计调用次数的简单计数器不同，本插件精准区分**有效迭代**与**停滞循环**：

* **确定性指纹签名**：为调用参数（`callFingerprint`）与返回结果（`resultFingerprint`）生成确定性 JSON 指纹。
* **进度纪元追踪（Progress Epochs）**：一旦操作产生新证据（如文件修改成功、返回新差异或进度 Token），无进展计数器立即重置。
* **网络与 VCS 细粒度隔离**：不同的 HTTP 端点或请求方法（如 Gitea API 的不同资源操作）绝不会因基础域名相同而发生误判。
* **进度工具独立白名单**：专用于维护任务清单的工具（如 `todo_write`）拥有独立的无进展预算，避免更新进度时误触拦截。

### 2. 拦截代码速查与触发策略

| 拦截代码 | 触发场景 | 默认阈值 | 防护动作 |
|:---|:---|:---|:---|
| `LOOP_GUARD_STOP` | 用户发送了终止或要求回答的指令（`stop`, `halt`, `cancel`, `停止`, `等等`, `回答`） | 立即触发 | 拦截后续工具调用，强制智能体立即返回文本答复 |
| `LOOP_GUARD_DUPLICATE` | 连续以完全相同参数调用工具且返回结果毫无变化 | 1 次重复 | 阻止原地踏步，强制更换执行策略 |
| `LOOP_GUARD_REPEAT` | 同一工具组在未产生新状态的情况下连续重复调用 | `maxCallsPerRepeatGroup` (5) | 防止单一工具过度空转 |
| `LOOP_GUARD_LIMIT` | 当前回合自上次产出有效进展以来的总无效调用次数超标 | `maxToolAttemptsPerTurn` (64) | 限制单回合探索预算上限 |
| `LOOP_GUARD_PROGRESS_LIMIT` | 连续调用进度工具而未产生任何任务变更 | `maxProgressToolCallsPerTurn` (16) | 防止陷入无限修改清单死循环 |
| `LOOP_GUARD_OUTPUT` | 智能体在流式输出中重复输出相同单行或完整段落 | `maxRepeatedAssistantLines` (5) | 通过 `agent.cancel()` 安全中断当前输出 |
| `LOOP_GUARD_PSEUDO_TOOL_CALL` | 连续 completed 回合输出伪工具调用语法（如 `<invoke>`）且 0 次真实工具调用 | `pseudoToolCallThreshold` (3) | 通过 `agent.cancel()` 安全中断当前会话 |
| `LOOP_GUARD_OSCILLATION` | 多工具交替震荡循环（例如 A ➔ B ➔ A ➔ B 乒乓死循环）且无状态进展 | `maxOscillationRepeats` (3) | 拦截交替空转循环；提示智能体切换策略或直接回答 |
| `LOOP_GUARD_PAYLOAD_TRUNCATED` | 工具返回结果字符数超出安全阈值 | `maxToolResultChars` (65536) | 安全截断过大输出（保留首尾）并注入引导提示；记录遥测且不中断工具执行 |
| `LOOP_GUARD_STAGNATION` | 连续空/无进展结果，或长时间只读无进展序列 | `maxEmptyResultStreak` (6) / `maxReadOnlyStreak` (0) | 先智能引导，再拦截并记录遥测/事件（dry-run 不拦截） |
| `LOOP_GUARD_NEAR_DUPLICATE` | 同一工具近似重复且结果不变/失败的调用序列 | `maxNearDuplicateCalls` (4) | 先智能引导，再拦截并记录遥测/事件 |
| `LOOP_GUARD_EDIT_OSCILLATION` | 文件编辑回到本回合已出现过的状态 | `maxEditOscillationsPerTarget` (2) | 按目标引导，随后拦截并记录遥测/事件 |
| `LOOP_GUARD_SCHEMA_THRASHING` | 同一工具反复出现参数模式校验错误 | `maxSchemaErrorsPerTool` (3) | 针对性引导后拦截并提示检查模式 |
| `LOOP_GUARD_WRITE_CHURN` | 重复整文件覆盖超出单目标写入预算 | `maxWriteCharsPerTargetPerTurn` (120000) | 先引导再拦截，并提示可能截断 |
| `sideEffectTools` | `array` | `[]` | 高风险副作用工具名称/glob 模式列表。 |
| `sideEffectShellPatterns` | `array` | `[]` | 可选危险 shell 命令模式列表。 |
| `maxSideEffectCallsPerTurn` | `number` | `5` | 每回合副作用调用上限（0 表示禁用）。 |
| `maxSideEffectDuplicates` | `number` | `1` | 相同副作用调用立即拦截阈值（0 表示禁用）。 |
| `toolQuarantineErrorThreshold` | `number` | `3` | 连续基础设施错误达到上限后隔离工具/MCP（0 表示禁用）。 |
| `toolQuarantineSec` | `number` | `120` | 工具/MCP 隔离时长（秒，最大 1800）。 |
| `delegationToolNames` | `array` | `["delegate","subagent","invoke_subagent","spawn_agent","task"]` | 子代理委派工具名称。 |
| `maxDelegationsPerTurn` | `number` | `8` | 每回合子代理委派上限（0 表示禁用）。 |
| `maxDelegationDepth` | `number` | `3` | 子代理递归深度上限（0 表示禁用）。 |
| `perToolLimits` | `array` | `[]` | 按工具配额，格式 `tool=limit`（精确或 glob 模式，最长 glob 优先）。 |
| `maxTurnToolResultChars` | `number` | `200000` | 单回合累计工具结果字符上限（0 表示禁用）。 |
| `maxTurnDurationSec` | `number` | `0` | 单回合时长上限（秒，0 表示禁用；Strict 为 300）。 |
| `maxParallelToolCallsPerStep` | `number` | `0` | 每步最大并行活跃工具调用数（0 表示禁用；Strict 为 8）。 |
| `maxToolCallsPerMinute` | `number` | `60` | 60 秒滑动窗口内最大工具调用数（0 表示禁用）。 |
| `crossTurnMemoryTurns` | `number` | `0` | 跨回合死胡同记忆回合窗口（0 表示禁用；Strict 为 3，最大 20）。 |
| `crossTurnMemoryTtlSec` | `number` | `600` | 跨回合死胡同记忆 TTL 秒（0 表示无 TTL）。 |
| `maxPostCompactionRereads` | `number` | `4` | 压缩/新回合后未变更文件最大重读次数，超过后阻止（0 表示禁用）。 |
| `compactionDigestTtlSec` | `number` | `900` | 压缩后读取摘要 TTL 秒。 |
| `contextPresetRules` | `array` | `[]` | 上下文预设规则 `workspace:<glob>=<preset>`、`channel:<glob>=<preset>`、`agent:<glob>=<preset>`。 |
| `customRules` | `array` | `[]` | 自定义规则 `toolGlob \| argPattern \| maxCalls [\| hint]`（最多 32 条，模板 <= 256，ReDoS 安全匹配）。 |
| `maxReflexiveChainDepth` | `number` | `0` | 不可信输出引发的反射链最大深度，超过后引导/阻止（0 表示禁用；Strict 为 5）。 |
| `untrustedOutputTools` | `array` | `["web_fetch","web_search","http_get","browser_*","bash"]` | 被视为不可信输出的工具 glob 列表。 |
| `auditLogPath` | `string` | `''` | 轮转 JSONL 审计日志路径（留空表示禁用；禁止控制字符和 `..`）。 |
| `auditLogMaxBytes` | `number` | `1048576` | 下一条记录超过该大小时轮转到 `.1`。 |
| `alertWebhookUrl` | `string` | `''` | 硬阻止告警 Webhook URL（`https://` 或回环/内网 `http://`；每会话 30 秒去抖）。 |
| `enableMetricsEndpoint` | `boolean` | `false` | 对回环/内网客户端开放只读 Prometheus `/metrics`。 |
| `LOOP_GUARD_REASONING_LOOP` | 推理或 `<think>` 流中重复短语 | `maxRepeatedReasoningLines` (6) | 取消生成（dry-run 仅记录） |
| `LOOP_GUARD_REASONING_BUDGET` | 单回合推理字符超出预算 | `maxReasoningCharsPerTurn` (60000) | 取消生成（dry-run 仅记录） |
| `LOOP_GUARD_SIDE_EFFECT_LIMIT` | 重复/超限/连续错误的副作用调用 | `maxSideEffectCallsPerTurn` (5) / `maxSideEffectDuplicates` (1) | 立即拦截 |
| `LOOP_GUARD_TOOL_QUARANTINE` | 工具或 MCP 服务因基础设施错误进入隔离 | `toolQuarantineErrorThreshold` (3) | 隔离期内拒绝调用 |
| `LOOP_GUARD_DELEGATION_LOOP` | 委派 fan-out、重复提示或递归深度超限 | `maxDelegationsPerTurn` (8) / `maxDelegationDepth` (3) | 阻止继续委派 |
| `LOOP_GUARD_BUDGET_EXCEEDED` | 超出单回合工具结果体积或时长预算 | `maxTurnToolResultChars` (200000) / `maxTurnDurationSec` (0) | 75% 预警，随后 answerOnly 硬停止 |
| `LOOP_GUARD_TOOL_QUOTA` | 达到单工具调用配额 | `perToolLimits` / `strictToolLimit` | 引导、非锁定拒绝、升级 |
| `LOOP_GUARD_BURST_LIMIT` | 并行超限或每分钟速率超限 | `maxParallelToolCallsPerStep` (0) / `maxToolCallsPerMinute` (60) | 并行直接非锁定拒绝；速率先引导后拦截 |
| `LOOP_GUARD_CROSS_TURN_LOOP` | 重复上一回合的死胡同调用 | `crossTurnMemoryTurns` (0) / `crossTurnMemoryTtlSec` (600) | 先引导后阻止 |
| `LOOP_GUARD_AMNESIA_REREAD` | 压缩/新回合后重读未变更目标 | `maxPostCompactionRereads` (4) / `compactionDigestTtlSec` (900) | 先引导后阻止 |
| `LOOP_GUARD_CUSTOM_RULE` | 超过用户自定义规则限制 | `customRules` | 先引导后阻止并显示提示 |
| `LOOP_GUARD_REFLEXIVE_LOOP` | 参数逐字复制自不可信工具输出链 | `maxReflexiveChainDepth` (0) / `untrustedOutputTools` | 先引导后阻止 |
| `reasoningOutputGuard` | `boolean` | `true` | 启用推理/`<think>` 循环与预算守卫。 |
| `maxRepeatedReasoningLines` | `number` | `6` | 单回合推理重复短语上限，超过后取消生成（0 表示禁用）。 |
| `maxReasoningCharsPerTurn` | `number` | `60000` | 单回合推理字符上限，超过后取消生成（0 表示禁用）。 |
| `maxSchemaErrorsPerTool` | `number` | `3` | 单工具每回合参数模式校验错误上限（0 表示禁用）。 |
| `maxWriteCharsPerTargetPerTurn` | `number` | `120000` | 单目标文件每回合写入字符上限（0 表示禁用）。 |

### 3. 流式文本防死循环机制

* **行规范化**：自动剔除多余空格与不可见回车符，精准捕获带格式的文本重复。
* **段落哈希**：支持最长 `maxAssistantBlockChars` (16,384 字节) 的多行 Markdown 块哈希比对。
* **长耗时工具豁免**：在工具实际执行期间，文本中断检测自动保持静默，避免长任务被误杀。
* **用户输入无损重置**：用户发起新对话轮次时，检测状态自动全量清理重置。

### 4. 凭证脱敏与日志隐私防护

所有防护告警日志均会自动针对敏感凭证执行脱敏处理：
* Bearer 令牌、密码、Cookie 与查询参数凭据（`token=`, `api-key=`, `secret=`）在写入日志前一律替换为 `[redacted]`。
* 对深度嵌套的参数对象执行深度与宽度截断，杜绝超大 JSON 解析引发的内存泄漏。

### 5. 原生 WebUI 设置卡片、实时防护遥测与一键平滑更新

* **原生设置面板集成**：直接内嵌于 DSH Web 控制台「设置 ➔ 插件 ➔ 插件设置」卡片列表中（`plugins.item` / `plugins.row.config`）。
* **对齐 DSH 设计规范**：完全基于 DSH 标准设计令牌变量（`--dsw-alias-*`）与无障碍标签绑定（`htmlFor`/`id`），搭配轻量级平滑展开 Chevron 图标，零外部重型 UI 库依赖。
* **实时防护遥测看板**：在设置卡片中直观呈现当前运行时拦截的死循环总数（`LOOP_GUARD_DUPLICATE`, `LOOP_GUARD_REPEAT`, `LOOP_GUARD_LIMIT`, `LOOP_GUARD_OUTPUT`），支持通过 `/api/@goodandready/dsh-agent-loop-guard/telemetry` 安全端点一键重置计数。
* **一键无缝在线更新**：卡片自动联动 npm 官方源检查最新版本，支持通过经过鉴权的本地环回 API（`/api/@goodandready/dsh-agent-loop-guard/update`）在后台安全完成版本升级。

---

## ✅ 环境要求

- DeepSeek Harness (`dsh`)，`engines.dsh` 范围：`>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`。
- Node.js 20+ 运行环境（随 DSH 提供）。
- 仅可选更新检查与一键更新需要访问 npm registry。

## 📦 快速安装

通过 DeepSeek Harness CLI 一键安装：

```bash
dsh plugin --profile web add @goodandready/dsh-agent-loop-guard
```

重启 DSH 并刷新浏览器工作区。

---

## ⚙️ 配置指南

在 `config.yaml` 或 Web UI 设置面板中配置：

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

### 配置参数参考表

| 参数名 | 类型 | 默认值 | 功能说明 |
|:---|:---|:---|:---|
| `maxToolAttemptsPerTurn` | `number` | `64` | 单回合最大无进展工具调用预算。设为 `0` 可禁用此聚合上限。 |
| `maxProgressToolCallsPerTurn` | `number` | `16` | 进度标记工具（`todo_write`）连续无进展调用的上限。 |
| `progressToolNames` | `array` | `["todo_write"]` | 标记任务进度的工具名称数组。 |
| `maxCallsPerRepeatGroup` | `number` | `5` | 同一组工具未产生新结果时允许调用的最大次数。 |
| `maxCallsPerToolPerTurn` | `number` | `5` | *(已废弃)* `maxCallsPerRepeatGroup` 的向后兼容别名。两者同时存在时优先使用 `maxCallsPerRepeatGroup`。UI 卡片中有意隐藏以避免混淆。 |
| `strictTools` | `array` | `[]` | 受到更严格重复调用限制的敏感/修改类工具名称列表。 |
| `strictToolLimit` | `number` | `3` | `strictTools` 列表中工具的最大允许重复次数。 |
| `blockExactDuplicates` | `boolean` | `true` | 是否立即拦截结果毫无变化的连续相同调用。 |
| `dryRunMode` | `boolean` | `false` | 审计模式：仅记录告警与遥测指标，不实际拦截调用，也不修改工具结果。 |
| `assistantOutputGuard` | `boolean` | `true` | 是否开启助手流式文本输出防死循环监测。 |
| `maxRepeatedAssistantLines` | `number` | `5` | 触发输出中断的连续相同单行阈值。 |
| `maxRepeatedAssistantBlocks` | `number` | `5` | 触发输出中断的连续重复段落阈值。 |
| `maxAssistantBlockChars` | `number` | `16384` | 捕获用于段落指纹比对的最大字符数。 |
| `pseudoToolCallThreshold` | `number` | `3` | 伪工具调用空转拦截阈值（连续回合数，0 表示禁用）。 |
| `pseudoToolCallPatterns` | `array` | `[]` | 自定义 `/正则/flags` 模式或字面量关键词列表，用于检测伪工具调用。 |
| `stopPatterns` | `array` | `[]` | 自定义 `/正则/flags` 模式或字面量关键词列表，用于检测用户停止指令。 |
| `oscillationDetection` | `boolean` | `true` | 是否启用多工具交替循环检测（如 A ➔ B ➔ A ➔ B 乒乓震荡）。 |
| `maxOscillationRepeats` | `number` | `3` | 触发交替循环拦截的最大重复次数（2-4 步序列）。 |
| `payloadBloatGuard` | `boolean` | `true` | 超大结果防膨胀保护（自动截断过大输出）。 |
| `maxToolResultChars` | `number` | `65536` | 工具结果字符上限（超过此长度安全截断头部与尾部，0 表示禁用）。 |
| `errorThrashingGuard` | `boolean` | `true` | 工具连续报错熔断拦截保护（防止报错死循环）。 |
| `maxConsecutiveFailures` | `number` | `4` | 触发连续报错熔断的最大失败次数。 |
| `adaptiveSteering` | `boolean` | `true` | 是否启用智能引导纠正（在硬性中断前给予纠正提示）。 |
| `targetQuotaGuard` | `boolean` | `true` | 是否启用目标配额守卫（单文件/目标防死循环）。 |
| `maxUnchangedReadsPerTarget` | `number` | `3` | 单文件内容无变化时的最大允许重复读取次数。 |
| `maxReadsPerTarget` | `number` | `6` | 单回合针对单个文件的最大读取操作次数。 |
| `maxEditsPerTarget` | `number` | `8` | 单回合针对单个文件的最大修改/写入操作次数。 |
| `maxTargetAttempts` | `number` | `12` | 单回合针对单个文件的总操作次数上限。 |
| `maxTargetDenialsBeforeEscalation` | `number` | `3` | 同一目标被配额拒绝的最大次数，达到后升级为仅文本模式。 |
| `maxEmptyResultStreak` | `number` | `6` | 连续空/无进展工具结果达到上限时触发停滞保护（0 表示禁用）。 |
| `maxReadOnlyStreak` | `number` | `0` | 无进展只读/搜索/检查调用连续上限（0 表示禁用；Strict 预设为 12）。 |
| `maxNearDuplicateCalls` | `number` | `4` | 同一工具近似重复且结果不变/失败的调用上限（0 表示禁用）。 |
| `fuzzySimilarityThreshold` | `number` | `0.85` | 近似重复检测的 Jaccard 相似度阈值（0.5-0.99）。 |
| `fuzzyExemptTools` | `array` | `["read_image"]` | 调用由内容区分、不受近似重复模糊检测限制的工具名称/glob 模式（完全重复、配额与预算保护仍然生效）。 |
| `maxEditOscillationsPerTarget` | `number` | `2` | 单目标文件每回合编辑回退震荡上限（0 表示禁用）。 |

---

## 🧪 测试与校验
 
运行全部 51 个自动化单元与集成测试及静态代码检查：
 
```bash
npm test
npm run check
```
 
---
 
## 📄 开源许可证
 
* **开源许可证**: MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
* **更新历史**: 完整版本演进历史与特性发布记录详见 [CHANGELOG.md](CHANGELOG.md)。

## 轨迹回放与诊断导出
离线回放保存的 JSON/JSONL 会话轨迹，可使用任意预设或自定义配置：

```bash
node scripts/replay-trace.mjs trace.jsonl --preset balanced
node scripts/replay-trace.mjs trace.jsonl --preset strict --json
node scripts/replay-trace.mjs trace.jsonl --config config.json
```

支持事件：`turn`、`tool_call`（`name`、`args`、`callId`）、`tool_result`（`callId`、`result`）、`assistant_text`（`text`）。报告包含调用/回合总数、首次 Smart Steering、首次硬阻止（代码、原因、拒绝长度）、被阻止的调用与输出字符数，以及 Strict/Balanced/Autonomous 对比表。Web UI 遥测中的 **Copy Diagnostic JSON** 会复制脱敏诊断 JSON：插件版本、数值阈值、计数器与已脱敏事件（不含绝对路径、原始 session ID、参数或密钥）。

## Prometheus 指标
设置 `enableMetricsEndpoint: true` 后开放只读 Prometheus/OpenMetrics 指标 `/api/@goodandready/dsh-agent-loop-guard/metrics`（仅 GET、仅回环/内网，执行 DSH 核心连接门禁；关闭时 404，不可信来源 403）。导出指标：`dsh_loop_guard_violations_total{code}`、`dsh_loop_guard_steering_total`、`dsh_loop_guard_truncations_total`、`dsh_loop_guard_active_sessions`、`dsh_loop_guard_info{version}`。

```yaml
scrape_configs:
  - job_name: dsh-agent-loop-guard
    metrics_path: /api/@goodandready/dsh-agent-loop-guard/metrics
    static_configs:
      - targets: ['127.0.0.1:3080']
```
