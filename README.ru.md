# 📦 @goodandready/dsh-agent-loop-guard

<div align="center">

<h3>Аварийный предохранитель от зацикливания вызовов инструментов и текстового потока агента для DeepSeek Harness</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-agent-loop-guard"><img src="https://img.shields.io/npm/v/@goodandready/dsh-agent-loop-guard.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-agent-loop-guard.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-20%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/Все_проекты_автора-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="Все проекты автора"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>Если вам нравится этот плагин, поставьте ему звезду на GitHub</strong> — это покажет мне, что плагин вам полезен, и будет мотивировать меня развивать его дальше.
      <br><br>
      🐛 <strong>Если вы нашли баг или хотите предложить новый функционал</strong>, создайте issue на GitHub на любом языке — я рассмотрю ваше предложение и реализую полезные идеи в одной из следующих версий плагина.
    </td>
  </tr>
</table>

</div>

---

## ⚡ Назначение и решаемая проблема

При выполнении многоэтапных задач автономные ИИ-агенты могут попадать в петли повторных попыток: бесконечно перечитывать один и тот же файл без изменений, раз за разом безуспешно вызывать инструмент с одними и теми же параметрами или повторять одинаковые строки в потоковом ответе. Такие зацикливания приводят к мгновенному исчерпанию контекста и токенов, заморозке интерфейса и бесполезной трате бюджета.

**`@goodandready/dsh-agent-loop-guard`** — нативный плагин для среды выполнения DeepSeek Harness, предотвращающий зацикливание агента на уровне хоста без вмешательства в ядро DSH:

1. **Контроль прогресса инструментов (Progress-Aware Epochs)**: повторные вызовы инструментов блокируются *только тогда*, когда с прошлой попытки не изменилось состояние системы или результат. Легитимные продуктивные циклы (например, `чтение` ➔ `правка` ➔ `чтение` ➔ `правка`) выполняются абсолютно свободно.
2. **Предохранитель генерации текста (Assistant Output Loop Guard)**: отслеживает повторение отдельных строк и целых многострочных абзацев между шагами и ходами, выполняя мягкую отмену генерации без потери истории диалога.
3. **Безопасный переход в режим ответа (Answer-Only Mode)**: при фиксации зацикливания инструмент не просто падает с ошибкой, а возвращает структурированный отказ, обязывающий модель сформулировать текстовый ответ пользователю с объяснением проблемы.
4. **Target Quota Guard & защита от повторных чтений**: Предотвращает бесконечное сжигание токенов на отдельных файлах (например, 20+ повторных чтений файла без изменений). Канонизирует пути файлов (`extractTargetKey`), отслеживает неизмененный контент (`LOOP_GUARD_UNREFRESHED_READ`) и лимитирует операции над файлом (`LOOP_GUARD_TARGET_QUOTA`) с мягким неканоническим отказом без блокировки других инструментов.
5. **Error Thrashing Guard**: Предотвращение серий одинаковых ошибок инструментов (`FS_ENOENT`, `FS_EPERM`, `EXIT_*`, `HTTP_*` и др.) даже при разных параметрах.
6. **Smart Steering**: Двухступенчатая защита с упреждающей подсказкой самоисправления (`[LOOP_GUARD_STEER]`) до применения жесткого cancel.
7. **Журнал инцидентов и дамп диагностики**: Кольцевой буфер инцидентов с цепочками вызовов и кнопка быстрого копирования дампа в Web UI.
8. **Пресеты чувствительности**: Переключение профилей в один клик (`Strict`, `Balanced`, `Autonomous Coding`) в карточке настроек.
9. **Маскирование секретов в журналах**: любые ключи доступа, токены и пароли автоматически заменяются на `[redacted]` в диагностических логах.

---

## 🏗️ Архитектура работы

```mermaid
graph TD
    subgraph DSH ["Среда выполнения DeepSeek Harness"]
        Turn["Ход выполнения агента<br/>(Рассуждение LLM и вызовы инструментов)"]
        Stream["Поток генерации ассистента<br/>(text-delta и block-end)"]
        UserStop["Анализ сообщений пользователя<br/>(Стоп-слова: стоп, хватит, прекрати)"]
    end

    subgraph LoopGuard ["@goodandready/dsh-agent-loop-guard"]
        ToolInterceptor["Перехватчик ctx.tools.guard<br/>(Проверка denyReason перед запуском)"]
        ProgressEpoch["Трекер эпох прогресса<br/>(Хэширование аргументов и результатов)"]
        OutputState["AssistantOutputGuardState<br/>(Анализ повторов строк и блоков)"]
        SafeLogger["Санитизация журналов<br/>(Маскирование Bearer/API токенов)"]
    end

    subgraph Actions ["Действия защиты"]
        Allow["Разрешить выполнение инструмента<br/>(Новый результат / зафиксирован прогресс)"]
        Deny["Отказ с переходом в режим ответа<br/>(Требование текстового резюме от агента)"]
        Cancel["Мягкая отмена сессии<br/>(keepInbox: false при зацикливании текста)"]
    end

    Turn -->|agent/pre-step и вызов инструмента| ToolInterceptor
    ToolInterceptor --> ProgressEpoch
    ProgressEpoch -->|Изменение состояния подтверждено| Allow
    ProgressEpoch -->|Дубликат или превышен лимит| Deny
    Stream --> OutputState
    OutputState -->|Превышен лимит повторов текста| Cancel
    UserStop -->|Мгновенная фиксация остановки| Deny
    Deny -.-> SafeLogger
    Cancel -.-> SafeLogger
```

---

## ✨ Подробный разбор возможностей

### 1. Эпохи прогресса и дифференциация вызовов

В отличие от примитивных счётчиков, плагин анализирует реальную полезность действий агента:

* **Детерминированные отпечатки**: строит стабильные сигнатуры аргументов (`callFingerprint`) и результатов вызовов (`resultFingerprint`).
* **Эпохи полезного действия**: как только вызов приводит к новому результату (изменился файл, вернулся новый diff или токен прогресса), счётчик холостых попыток обнуляется.
* **Изоляция сетевых операций**: различные методы и эндпоинты (например, разные API-запросы Gitea или curl) не склеиваются по общему базовому URL.
* **Белый список инструментов отслеживания задач**: инструменты ведения списков задач (`todo_write`) обладают собственным независимым бюджетом, предотвращая ложные срабатывания при обновлении чек-листов.

### 2. Коды нарушений и реакции предохранителя

| Код защиты | Условие срабатывания | Лимит по умолчанию | Действие плагина |
|:---|:---|:---|:---|
| `LOOP_GUARD_STOP` | Пользователь отправил команду остановки (`стоп`, `хватит`, `прекрати`, `stop`, `halt`, `cancel`) | Мгновенно | Блокирует вызовы инструментов; требует немедленный текстовый ответ |
| `LOOP_GUARD_DUPLICATE` | Повторный вызов с идентичными аргументами и неизменным результатом | 1 повтор | Пресекает топтание на месте; требует сменить подход |
| `LOOP_GUARD_REPEAT` | Череда вызовов инструментов одной группы без изменения состояния | `maxCallsPerRepeatGroup` (5) | Останавливает монотонные повторы |
| `LOOP_GUARD_LIMIT` | Суммарное число бесплодных попыток за текущий ход | `maxToolAttemptsPerTurn` (64) | Ограничивает общий бюджет холостых действий |
| `LOOP_GUARD_PROGRESS_LIMIT` | Повторные вызовы progress-инструментов без реального продвижения | `maxProgressToolCallsPerTurn` (16) | Блокирует бесконечную перезапись todo |
| `LOOP_GUARD_OUTPUT` | Модель генерирует одинаковые строки или блоки текста | `maxRepeatedAssistantLines` (5) | Мягко прерывает сессию через `agent.cancel()` |
| `LOOP_GUARD_PSEUDO_TOOL_CALL` | Зацикливание на выводе псевдовызовов инструментов (`<invoke>` и др.) при 0 реальных вызовов | `pseudoToolCallThreshold` (3) | Чистая отмена сессии через `agent.cancel()` |
| `LOOP_GUARD_OSCILLATION` | Циклическое чередование инструментов (пинг-понг / осцилляция вида A ➔ B ➔ A ➔ B) без изменения состояния | `maxOscillationRepeats` (3) | Пресекает колебательный цикл; направляет агента сменить стратегию |
| `LOOP_GUARD_PAYLOAD_TRUNCATED` | Результат работы инструмента превысил лимит допустимого размера | `maxToolResultChars` (65536) | Безопасно усекает аномальный вывод (head + tail) с баннером рекомендаций; фиксирует в телеметрии |
| `LOOP_GUARD_STAGNATION` | Серия пустых/безрезультатных вызовов или затянувшаяся read-only серия без прогресса | `maxEmptyResultStreak` (6) / `maxReadOnlyStreak` (0) | Smart Steering, затем блокировка; телеметрия/инцидент (dry-run безопасен) |
| `LOOP_GUARD_NEAR_DUPLICATE` | Серия почти одинаковых вызовов одного инструмента с неизменным/ошибочным исходом | `maxNearDuplicateCalls` (4) | Smart Steering, затем блокировка; телеметрия/инцидент |
| `LOOP_GUARD_EDIT_OSCILLATION` | Правка файла возвращает его к уже виденному состоянию в этом ходе | `maxEditOscillationsPerTarget` (2) | Steering по цели, затем блокировка; телеметрия/инцидент |
| `LOOP_GUARD_SCHEMA_THRASHING` | Повторяющиеся ошибки валидации схемы аргументов одного инструмента | `maxSchemaErrorsPerTool` (3) | Целевой steering, затем блокировка с подсказкой по схеме |
| `LOOP_GUARD_WRITE_CHURN` | Повторные полные перезаписи превышают бюджет записи цели | `maxWriteCharsPerTargetPerTurn` (120000) | Steering, затем блокировка; также предупреждение об усечении |
| `sideEffectTools` | `array` | `[]` | Имена/glob-шаблоны инструментов с высокорисковыми побочными эффектами. |
| `sideEffectShellPatterns` | `array` | `[]` | Опциональные шаблоны опасных shell-команд. |
| `maxSideEffectCallsPerTurn` | `number` | `5` | Максимум побочных вызовов за ход (0 = выключено). |
| `maxSideEffectDuplicates` | `number` | `1` | Максимум идентичных побочных вызовов до немедленной блокировки (0 = выключено). |
| `toolQuarantineErrorThreshold` | `number` | `3` | Подряд инфраструктурных ошибок до карантина инструмента/MCP (0 = выключено). |
| `toolQuarantineSec` | `number` | `120` | Длительность карантина инструмента/MCP в секундах (макс. 1800). |
| `delegationToolNames` | `array` | `["delegate","subagent","invoke_subagent","spawn_agent","task"]` | Имена инструментов делегирования субагентам. |
| `maxDelegationsPerTurn` | `number` | `8` | Максимум делегирований субагентам за ход (0 = выключено). |
| `maxDelegationDepth` | `number` | `3` | Максимум глубины рекурсии субагентов (0 = выключено). |
| `perToolLimits` | `array` | `[]` | Квоты по инструментам в формате `tool=limit` (точные или glob-шаблоны; самый длинный glob приоритетнее). |
| `maxTurnToolResultChars` | `number` | `200000` | Максимум суммарных символов результатов инструментов за ход (0 = выключено). |
| `maxTurnDurationSec` | `number` | `0` | Максимум длительности хода в секундах (0 = выключено; в Strict — 300). |
| `maxParallelToolCallsPerStep` | `number` | `0` | Максимум одновременно активных вызовов инструментов на шаг (0 = выключено; в Strict — 8). |
| `maxToolCallsPerMinute` | `number` | `60` | Максимум вызовов инструментов в скользящем окне 60 секунд (0 = выключено). |
| `crossTurnMemoryTurns` | `number` | `0` | Окно межходовой памяти тупиков в ходах (0 = выключено; в Strict — 3, максимум 20). |
| `crossTurnMemoryTtlSec` | `number` | `600` | TTL межходовой памяти тупиков в секундах (0 = без TTL). |
| `maxPostCompactionRereads` | `number` | `4` | Максимум повторных чтений неизменённого файла после компакции/нового хода до блокировки (0 = выключено). |
| `compactionDigestTtlSec` | `number` | `900` | TTL дайджеста прочитанных целей после компакции в секундах. |
| `contextPresetRules` | `array` | `[]` | Контекстные правила пресетов `workspace:<glob>=<preset>`, `channel:<glob>=<preset>`, `agent:<glob>=<preset>`. |
| `customRules` | `array` | `[]` | Пользовательские правила `toolGlob \| argPattern \| maxCalls [\| hint]` (до 32 правил, шаблон <= 256, ReDoS-безопасный матчер). |
| `maxReflexiveChainDepth` | `number` | `0` | Максимальная глубина рефлексивной цепочки из недоверенного вывода до steering/блокировки (0 = выкл; в Strict — 5). |
| `untrustedOutputTools` | `array` | `["web_fetch","web_search","http_get","browser_*","bash"]` | Glob-шаблоны инструментов, чей вывод считается недоверенным для reflexive shield. |
| `auditLogPath` | `string` | `''` | Путь ротируемого JSONL аудит-лога (пусто = выкл; без управляющих символов и `..`). |
| `auditLogMaxBytes` | `number` | `1048576` | Ротация JSONL в `.1`, когда следующая строка превысит размер. |
| `alertWebhookUrl` | `string` | `''` | URL webhook для жёстких блокировок (`https://` или loopback/private LAN `http://`; debounce 30с на сессию). |
| `enableMetricsEndpoint` | `boolean` | `false` | Включить read-only Prometheus `/metrics` для loopback/private LAN. |
| `LOOP_GUARD_REASONING_LOOP` | Повторяющиеся фразы в reasoning или `<think>` потоке | `maxRepeatedReasoningLines` (6) | Отменяет генерацию (dry-run только логирует) |
| `LOOP_GUARD_REASONING_BUDGET` | Reasoning превысил бюджет символов за ход | `maxReasoningCharsPerTurn` (60000) | Отменяет генерацию (dry-run только логирует) |
| `LOOP_GUARD_SIDE_EFFECT_LIMIT` | Дубликат/лимит/повтор ошибок высокорискового побочного вызова | `maxSideEffectCallsPerTurn` (5) / `maxSideEffectDuplicates` (1) | Немедленная блокировка |
| `LOOP_GUARD_TOOL_QUARANTINE` | Инструмент или MCP-сервер в карантине после инфраструктурных ошибок | `toolQuarantineErrorThreshold` (3) | Отклоняет вызовы на `toolQuarantineSec` |
| `LOOP_GUARD_DELEGATION_LOOP` | Превышены fan-out, дубликат промпта или глубина рекурсии | `maxDelegationsPerTurn` (8) / `maxDelegationDepth` (3) | Блокирует делегирование |
| `LOOP_GUARD_BUDGET_EXCEEDED` | Превышен бюджет объёма результатов или длительности хода | `maxTurnToolResultChars` (200000) / `maxTurnDurationSec` (0) | Предупреждение на 75%, затем жёсткий стоп answerOnly |
| `LOOP_GUARD_TOOL_QUOTA` | Достигнута квота вызовов инструмента | `perToolLimits` / `strictToolLimit` | Steering, не-защёлкивающийся отказ, эскалация |
| `LOOP_GUARD_BURST_LIMIT` | Превышен параллелизм или интенсивность за минуту | `maxParallelToolCallsPerStep` (0) / `maxToolCallsPerMinute` (60) | Параллельный отказ non-latching; rate — steering затем блок |
| `LOOP_GUARD_CROSS_TURN_LOOP` | Повтор тупикового вызова с предыдущего хода | `crossTurnMemoryTurns` (0) / `crossTurnMemoryTtlSec` (600) | Steering, затем блокировка |
| `LOOP_GUARD_AMNESIA_REREAD` | Повторное чтение неизменённых целей после компакции/нового хода | `maxPostCompactionRereads` (4) / `compactionDigestTtlSec` (900) | Steering, затем блокировка |
| `LOOP_GUARD_CUSTOM_RULE` | Превышен лимит пользовательского правила | `customRules` | Steering, затем блокировка с подсказкой |
| `LOOP_GUARD_REFLEXIVE_LOOP` | Аргументы скопированы из недоверенного вывода инструмента | `maxReflexiveChainDepth` (0) / `untrustedOutputTools` | Steering, затем блокировка |
| `reasoningOutputGuard` | `boolean` | `true` | Включить защиту от циклов и перерасхода reasoning/`<think>`. |
| `maxRepeatedReasoningLines` | `number` | `6` | Максимум повторяющихся фраз рассуждений за ход до отмены (0 = выключено). |
| `maxReasoningCharsPerTurn` | `number` | `60000` | Максимум символов reasoning за ход до отмены (0 = выключено). |
| `maxSchemaErrorsPerTool` | `number` | `3` | Максимум ошибок валидации схемы на инструмент за ход до блокировки (0 = выключено). |
| `maxWriteCharsPerTargetPerTurn` | `number` | `120000` | Максимум символов записи на целевой файл за ход (0 = выключено). |

### 3. Предотвращение зацикливания текстового вывода

Иногда модель зацикливается не на инструментах, а на генерации текста (повторяет одну фразу в цикле streaming):

* **Нормализация строк**: очищает невидимые символы переноса и множественные пробелы.
* **Детекция абзацев**: хэширует блоки текста до `maxAssistantBlockChars` (16 384 байт).
* **Иммунитет во время выполнения инструментов**: пока агент ждёт завершения длительной команды, отмена текста временно блокируется.
* **Чистый сброс**: при отправке нового сообщения пользователем состояние детектора полностью очищается.

### 4. Санитизация журналов и защита приватности

Все предупреждающие записи журнала автоматически маскируют чувствительные учетные данные:
* Токены Bearer, пароли, cookie и секреты в query-параметрах (`token=`, `api-key=`, `secret=`) заменяются на `[redacted]` до записи в лог.
* Ограничена глубина вложенности деревьев аргументов для предотвращения утечек памяти при разборе крупных JSON-структур.

### 5. Веб-интерфейс, живая телеметрия и обновление в один клик

* **Интегрированная карточка настроек**: нативно встроена во вкладку *«Настройки → Плагины → Настройки плагинов»* (`plugins.item` / `plugins.row.config`).
* **Дизайн-система DSH**: построена строго на системных переменных DSH (`--dsw-alias-*`), доступных связках `<label>`/`<input>` (`htmlFor`/`id`) и нативном шевроне с плавной анимацией без тяжёлых сторонних UI-библиотек.
* **Телеметрия инцидентов**: живые счётчики заблокированных петель (`LOOP_GUARD_DUPLICATE`, `LOOP_GUARD_REPEAT`, `LOOP_GUARD_LIMIT`, `LOOP_GUARD_OUTPUT`) с возможностью мгновенного сброса через защищённый маршрут `/api/@goodandready/dsh-agent-loop-guard/telemetry`.
* **One-Click Updater**: проверка актуальных версий в реестре npm и обновление плагина в один клик через защищённый loopback API (`/api/@goodandready/dsh-agent-loop-guard/update`).

---

## ✅ Требования

- DeepSeek Harness (`dsh`), диапазон `engines.dsh`: `>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`.
- Среда выполнения Node.js 20+ (поставляется с DSH).
- Доступ к npm registry нужен только для проверки обновлений и обновления одним кликом.

## 📦 Установка

Установка через командную строку DeepSeek Harness:

```bash
dsh plugin --profile web add @goodandready/dsh-agent-loop-guard
```

Перезапустите DSH и обновите вкладку браузера.

---

## ⚙️ Конфигурация

Настройка через файл `config.yaml` или панель управления DSH:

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

### Таблица параметров конфигурации

| Параметр | Тип | По умолчанию | Описание |
|:---|:---|:---|:---|
| `maxToolAttemptsPerTurn` | `number` | `64` | Максимум холостых вызовов за ход. Значение `0` отключает суммарный бюджет. |
| `maxProgressToolCallsPerTurn` | `number` | `16` | Максимум вызовов progress-инструментов (`todo_write`) подряд без изменений. |
| `progressToolNames` | `array` | `["todo_write"]` | Список имён инструментов, маркирующих прогресс задач. |
| `maxCallsPerRepeatGroup` | `number` | `5` | Максимум повторений инструментов одной группы без смены результата. |
| `maxCallsPerToolPerTurn` | `number` | `5` | *(Устарело)* Устаревший алиас для `maxCallsPerRepeatGroup`. При указании обоих параметров приоритет имеет `maxCallsPerRepeatGroup`. В UI-карточке опущен во избежание дублирования. |
| `strictTools` | `array` | `[]` | Список имён инструментов с пониженным лимитом повторов (например, изменяющие файлы/состояние). |
| `strictToolLimit` | `number` | `3` | Максимальный лимит повторов для инструментов из списка `strictTools`. |
| `blockExactDuplicates` | `boolean` | `true` | Немедленно блокировать повторные идентичные вызовы без изменения состояния. |
| `dryRunMode` | `boolean` | `false` | Режим аудита: фиксация нарушений в логах и телеметрии без принудительной остановки вызовов и без изменения результатов. |
| `assistantOutputGuard` | `boolean` | `true` | Включить мониторинг зацикливания текстового потока модели. |
| `maxRepeatedAssistantLines` | `number` | `5` | Порог повторяющихся одинаковых строк текста для прерывания генерации. |
| `maxRepeatedAssistantBlocks` | `number` | `5` | Порог повторяющихся многострочных блоков до отмены хода. |
| `maxAssistantBlockChars` | `number` | `16384` | Максимальный размер текстового блока для хэширования (в байтах). |
| `pseudoToolCallThreshold` | `number` | `3` | Порог непрерывных ходов с псевдовызовами без реальных инструментов для отмены сессии (0 = отключено). |
| `pseudoToolCallPatterns` | `array` | `[]` | Пользовательские шаблоны в форме `/regex/flags` или литеральные строки для обнаружения псевдовызовов. |
| `stopPatterns` | `array` | `[]` | Пользовательские шаблоны в форме `/regex/flags` или литеральные строки для команд остановки пользователя. |
| `oscillationDetection` | `boolean` | `true` | Обнаружение осциллирующих циклов инструментов (пинг-понг вроде A ➔ B ➔ A ➔ B). |
| `maxOscillationRepeats` | `number` | `3` | Максимум повторов цикла осцилляции (длиной 2-4 шага) перед блокировкой. |
| `payloadBloatGuard` | `boolean` | `true` | Обрезка и защита от раздувания результатов вызова инструментов. |
| `maxToolResultChars` | `number` | `65536` | Максимум символов в результате инструмента перед безопасным усечением (0 = выкл). |
| `errorThrashingGuard` | `boolean` | `true` | Защита от серий повторяющихся ошибок инструментов (fail-loop detection). |
| `maxConsecutiveFailures` | `number` | `4` | Порог непрерывных ошибок инструментов до принудительной остановки. |
| `adaptiveSteering` | `boolean` | `true` | Умное наставление модели перед жестким прерыванием хода. |
| `targetQuotaGuard` | `boolean` | `true` | Квоты обращений к файлам и ресурсам (защита от зацикливания на одной цели). |
| `maxUnchangedReadsPerTarget` | `number` | `3` | Максимум повторных чтений неизмененного файла/ресурса перед блокировкой. |
| `maxReadsPerTarget` | `number` | `6` | Максимум операций чтения одного целевого файла за ход. |
| `maxEditsPerTarget` | `number` | `8` | Максимум операций изменения/записи одного целевого файла за ход. |
| `maxTargetAttempts` | `number` | `12` | Суммарный лимит любых операций над целевым файлом за ход. |
| `maxTargetDenialsBeforeEscalation` | `number` | `3` | Максимум повторных отказов по квоте одной цели до эскалации в режим только текста. |
| `maxEmptyResultStreak` | `number` | `6` | Максимум подряд пустых/безрезультатных вызовов до stagnation steering/блокировки (0 = выключено). |
| `maxReadOnlyStreak` | `number` | `0` | Максимум подряд read/search/inspect вызовов без прогресс-шага (0 = выключено; в Strict — 12). |
| `maxNearDuplicateCalls` | `number` | `4` | Максимум почти одинаковых вызовов одного инструмента с неизменным/ошибочным исходом (0 = выключено). |
| `fuzzySimilarityThreshold` | `number` | `0.85` | Порог сходства Jaccard для поиска почти дубликатов (0.5-0.99). |
| `fuzzyExemptTools` | `array` | `["read_image"]` | Имена/glob-паттерны инструментов, вызовы которых различаются по содержимому и исключены из fuzzy-проверки почти-дубликатов (точные дубликаты, квоты и бюджеты продолжают действовать). |
| `maxEditOscillationsPerTarget` | `number` | `2` | Максимум колебаний правок файла «туда-обратно» за ход до блокировки (0 = выключено). |

---

## 🧪 Тестирование
 
Запуск полного набора из 51 автоматизированного теста и статической проверки:
 
```bash
npm test
npm run check
```
 
---
 
## 📄 Лицензия
 
* **Лицензия**: MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
* **История изменений**: Подробная хронология всех релизов и миграций ведётся в [CHANGELOG.md](CHANGELOG.md).

## Воспроизведение трасс и диагностический экспорт
Офлайн-прогон сохранённой JSON/JSONL трассы через guard с любым пресетом или конфигом:

```bash
node scripts/replay-trace.mjs trace.jsonl --preset balanced
node scripts/replay-trace.mjs trace.jsonl --preset strict --json
node scripts/replay-trace.mjs trace.jsonl --config config.json
```

Поддерживаемые события: `turn`, `tool_call` (`name`, `args`, `callId`), `tool_result` (`callId`, `result`), `assistant_text` (`text`). Отчёт содержит число вызовов/ходов, первый Smart Steering, первый жёсткий блок (код, причина, длина отказа), предотвращённые вызовы/символы и сравнительную таблицу Strict/Balanced/Autonomous. Кнопка **Copy Diagnostic JSON** в телеметрии Web UI копирует обезличенный дамп: версия плагина, числовые пороги, счётчики и редакшенные инциденты (без абсолютных путей, сырых session ID, аргументов и секретов).

## Метрики Prometheus
Включите `enableMetricsEndpoint: true`, чтобы открыть read-only метрики Prometheus/OpenMetrics по адресу `/api/@goodandready/dsh-agent-loop-guard/metrics` (только GET, только loopback/private LAN, проверка core DSH connection gate; 404 при выключенном, 403 для недоверенных). Метрики: `dsh_loop_guard_violations_total{code}`, `dsh_loop_guard_steering_total`, `dsh_loop_guard_truncations_total`, `dsh_loop_guard_active_sessions`, `dsh_loop_guard_info{version}`.

```yaml
scrape_configs:
  - job_name: dsh-agent-loop-guard
    metrics_path: /api/@goodandready/dsh-agent-loop-guard/metrics
    static_configs:
      - targets: ['127.0.0.1:3080']
```
