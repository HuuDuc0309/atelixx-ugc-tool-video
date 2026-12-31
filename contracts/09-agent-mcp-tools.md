# 09 — Agent service: SDK options, MCP tools, luật system prompt

## Vòng đời 1 job `agent.run`

1. `GET /internal/projects/:projectId/context` → `ctx`.
2. `POST /internal/runs/:runId/start { agentModel: ctx.agentModel }`.
3. Gọi Claude Agent SDK `query()` (options bên dưới) với user prompt build từ `ctx`.
4. Stream message: text của assistant gom lại làm `assistantMessage` (bản cuối). Không đẩy từng token.
5. **v8 (T-920):** `generate_video` trả ngay khi api nhận job → hook `PostToolUse` cắt phiên (không lượt model nào nữa). `finally`:
   - đã có job được nhận (`jobCtx.generation.mediaJobId != null`, kể cả phiên lỗi sau đó) → `POST /internal/runs/:runId/handoff { generationId }`; run + project vẫn `running`, **worker `media.video` chốt run** (project, tin nhắn mặc định, `run.completed|run.error` + `run.locked`);
   - chưa có job (agent lỗi / không gọi tool / tool bị từ chối) → `POST /internal/runs/:runId/finish` `failed` + error (+ `assistantMessage` agent đã viết, vd lời báo lỗi) như cũ.
   Phiên agent (và job `agent.run`) kết thúc sau vài giây; không còn giữ tới khi video xong.

## SDK options (bắt buộc)

```ts
query({
  prompt: buildUserPrompt(ctx),
  options: {
    cwd: env.WORK_SPACE_DIR,                       // /workspace (read-only mount)
    settingSources: ['project'],                   // nạp .claude/skills từ work_space
    systemPrompt: SYSTEM_PROMPT + '\n' + ctx.agentConfig.extraSystemPrompt,
    tools: ['Skill', 'Read', 'Glob', 'Grep'],       // base built-ins; Bash/Write/Edit/Web* không tồn tại với model
    permissionMode: 'dontAsk',
    allowedTools: ['Skill', 'Read', 'Glob', 'Grep', 'mcp__app__get_project_context', 'mcp__app__generate_video',
                   'mcp__app__generate_voice',                                // v10 T-922: chỉ dùng được khi template có `voice`
                   'mcp__app__run_script', 'mcp__app__write_scratch'],   // v7 T-918: 2 tool cuối chỉ khi run có scratch dir
    disallowedTools: ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'],
    mcpServers: { app: createAppMcpServer(jobCtx) },  // in-process: createSdkMcpServer + tool()
    strictMcpConfig: true,                         // v7 T-918: bỏ qua mọi MCP server khai báo trong work_space
    hooks: {                                        // v7 T-918: cổng chặn mọi tool call (deny-by-default)
      PreToolUse: [{ hooks: [toolGate], onFailure: 'block' }],
      PreSkillShellCommand: [{ hooks: [denySkillShell], onFailure: 'block' }],
      PostToolUse: [{ hooks: [stopAfterVideo], onFailure: 'continue' }],   // v8 T-920: chỉ khi MCP wiring có `stopAfter`
    },
    model: ctx.agentModel,
    maxTurns: ctx.agentConfig.maxTurns,
    env: {
      ...cleanEnv(process.env),                    // v7 T-918: bỏ ANTHROPIC_*/CLAUDE_* và mọi biến *_TOKEN/*_SECRET/*_PASSWORD/*_API_KEY, MONGO_*/REDIS_*/MINIO_*/GEMINI_*/HIGGSFIELD_*/TEIN_*/ROUTER_*
      ANTHROPIC_BASE_URL: env.ROUTER_BASE_URL,     // http://llm-router:20128 — KHÔNG có /v1
      ANTHROPIC_AUTH_TOKEN: env.ROUTER_API_KEY,    // Bearer key từ dashboard 9router
      CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR,    // /claude-config (volume)
    },
  },
});
```
- Không dùng `resume` (mỗi project 1 lượt).
- **Không có Bash/Write/Edit** (T-918): agent chạy script skill + ghi file nháp qua 2 MCP tool `run_script`/`write_scratch` (mục "Script sandbox"), không qua shell. Lý do không dùng `Bash` + `canUseTool`: Bash đi qua shell (parse chuỗi dễ bị lách), thừa hưởng toàn bộ env của CLI (router key, service token), có tham số thoát (`dangerouslyDisableSandbox`, `run_in_background`); và với `permissionMode: 'dontAsk'` + `allowedTools` thì `canUseTool` không được gọi — SDK khuyến nghị dùng hook `PreToolUse` để chặn mọi tool call.
- **Cổng PreToolUse (T-918, `src/tool-policy.ts`)**: chỉ cho tool nằm trong `[...tools, ...allowedTools]`; tool `mcp__*` phải đến từ server in-process (`mcp_server.source === 'sdk'` nếu CLI báo); `Read`/`Glob`/`Grep` chỉ được chạm đường dẫn (sau `realpath`, chặn `..`, `~`, symlink thoát) trong `WORK_SPACE_DIR`, scratch của run, và `<CLAUDE_CONFIG_DIR>/projects` (nơi CLI lưu tool result lớn). `onFailure: 'block'`: hook lỗi = chặn. Skill không được chạy lệnh shell nhúng (`PreSkillShellCommand` luôn deny).
- **Cắt phiên sau `generate_video` (v8, T-920, `src/stop-after-tool.ts`)**: `AgentMcp.stopAfter = { tool: 'mcp__app__generate_video', isAccepted: () => jobCtx.generation.mediaJobId !== null }`. Hook `PostToolUse` (chỉ cho tool đó) trả `{ continue: false, stopReason }` khi `isAccepted()`; lần gọi bị từ chối (`INVALID_PARAMS`…) → `{}` để agent sửa và gọi lại. Cách chọn: `continue:false` là cơ chế chính thức của SDK (`SyncHookJSONOutput.continue/stopReason`), **đã kiểm chứng bằng CLI thật** (`sdk.stop.test.ts`: CLI thật + server Anthropic giả): sau tool result CLI không gọi model lần nữa (0 request có `tool_result`), phát `result` `subtype: success`, `stop_reason: tool_use`, `num_turns` 1; test đối chứng (không gắn hook) → có lượt thứ 2. Không cần abort controller; nếu sau này SDK đổi hành vi thì fallback là `abortController.abort()` trong hook + coi `AbortError` sau tool accepted là bình thường. `onFailure: 'continue'` (hook lỗi không được chặn tool/phiên). `RunAgentResult.stoppedAfterTool` báo phiên bị cắt bởi hook. Timeout cứng cả phiên `AGENT_QUERY_TIMEOUT_MS` = 10' (không còn gồm thời gian chờ video).
- Tên option phải đối chiếu lại với version SDK cài thực tế (T-020 ghi vào `source/apps/agent-service/SDK_NOTES.md`). Nếu SDK đổi tên → sửa wrapper, **không** đổi hành vi.

## Debug events (v5 T-911, mở rộng v6 T-913)

Khi `ctx.project.debug === true` (lượt chạy thử admin), agent-service phát thêm **debug event** qua `POST /internal/events type: 'debug'`. Mục đích: admin đọc được toàn bộ phiên (agent đọc gì → nghĩ gì → gọi tool gì → viết prompt gì → video ra sao).

| kind | Nguồn | `name` | `input` | `output` |
|---|---|---|---|---|
| `prompt` | SDK wrapper trước `query()` | `system` \| `user` (null = user, event v5) | toàn văn prompt | — |
| `session` (v6) | SDK `system/init` | `init` | — | JSON `DebugSessionInfo`: `model, cwd, tools[], skills[], mcpServers[{name,status}], permissionMode, claudeCodeVersion, stub` |
| `assistant` | SDK stream (block `text`) — **mọi** đoạn, không chỉ đoạn cuối | — | — | text |
| `thinking` (v6) | SDK stream (block `thinking` / `redacted_thinking`) | — | — | text (chỉ khi model/router có phát) |
| `tool_call` | SDK stream (`tool_use` của `Read`/`Glob`/`Grep`/`Skill`/MCP, gồm `mcp__app__run_script` / `mcp__app__write_scratch` từ T-918) | tên tool | args JSON đầy đủ | — |
| `tool_result` | SDK stream (user block `tool_result`) | tên tool (tra theo `tool_use_id`) | — | nội dung đã flatten thành text (block `text` nối bằng `\n`, ảnh → `[image]`) |
| `file` | SDK stream (`Read`/`Glob`/`Grep`/`Skill`) | path / skill | — | `{"tool": ...}` (trùng thông tin `tool_call`, UI v6 bỏ qua) |
| `step` | worker / MCP tools | `run_started`, `query`, `media_job_created`, `media_job_status`, `agent_finished` (v8), `run_finished`, `debug_truncated`… | — | JSON chi tiết |
| `usage` (v6) | SDK `result` (cả thành công lẫn lỗi) | `result` | — | JSON `DebugUsageInfo`: `subtype, isError, numTurns, durationMs, durationApiMs, totalCostUsd, stopReason, tokens{input,output,cacheRead,cacheCreation}, modelUsage{model→{inputTokens,outputTokens,cacheReadInputTokens,cacheCreationInputTokens,costUSD}}` |
| `error` | SDK result lỗi / query ném lỗi / run lỗi | nơi lỗi | — | JSON/text lỗi |

- **Ghép cặp (v6):** payload thêm `toolUseId` (id `tool_use` của SDK). `tool_call` và `tool_result` cùng `toolUseId` → UI gộp thành 1 khối. Payload thêm `isError` (mặc định `false`): `tool_result` lỗi = `is_error` của SDK **hoặc** (tool MCP `mcp__*`) output là JSON có `error` mà không có `ok:true` (tool `app` không bao giờ throw). Event v5 không có 2 field này → đọc là `null`/`false`; UI ghép FIFO theo `name`.
- **Nguồn duy nhất cho tool_call/tool_result (v6):** SDK stream. Handler MCP **không** phát lại `tool_call`/`tool_result` (tránh trùng, không có id); chỉ phát `step`: `media_job_created {jobId, estimatedCost, stub}` + `media_job_status {jobId, status:'queued', stub}` ngay khi api nhận job, `get_project_context_failed`.
- **Phân chia nguồn event sau v8 (T-920):** agent-service phát tới lúc phiên kết thúc: `run_started` … `media_job_created`, `media_job_status queued`, `usage`, rồi **`agent_finished {status:'handoff', generationId, stoppedAfterTool, error}`** (khi đã nhận job) **hoặc** `run_finished {status:'failed', error, generation}` (không có job → agent tự đóng run). Phần còn lại do **worker `media.video` (api)** ghi cùng collection `debug_events`/channel `debug:<runId>`: `media_job_status {jobId, status:'running'|'queued'(retry:true)|'succeeded'|'failed', stub, attempt?, durationSec?, actualCost?, providerCost?, error?}` mỗi lần đổi trạng thái và **`run_finished {status:'completed'|'failed', error, generation:{id,status}, source:'media_worker', closedByWorker}`** là event **cuối cùng** của run (watchdog ghi `source:'watchdog'` khi đóng run treo). Seq chung theo run, nên thứ tự là thứ tự ghi; worker có thể xen trước `agent_finished` khi video xong rất nhanh (stub).
- **Console admin biết dừng (v8):** không đóng stream khi agent xong (`agent_finished` chỉ là "chờ video"). Đóng khi `runStatus` terminal **và** đã thấy step `run_finished`, sau 2,5 s yên lặng (để event cuối của agent kịp tới).
- **Thứ tự:** agent-service gửi event **tuần tự** (hàng đợi trong emitter, mỗi event chờ event trước xong) nên `seq` khớp thứ tự thật.
- **Trần kích thước (v6):** `DEBUG_FIELD_MAX_CHARS = 65 536` ký tự / field (`input`, `output`); `DEBUG_RUN_MAX_CHARS = 2 000 000` tổng ký tự / run; `DEBUG_RUN_MAX_EVENTS = 1 500` event / run. Field vượt trần bị cắt và **kết thúc bằng `…[truncated]`** (`DEBUG_TRUNCATED_MARK`, độ dài sau cắt ≤ trần). Hết ngân sách run: event thường bị bỏ, **một** step `debug_truncated` báo "log dừng có chủ đích"; `usage`, `error`, `session`, `run_started`, `run_finished` vẫn được gửi (field cắt còn ≤ 2 000 ký tự, tối đa +50 event sau trần). Api validate từng field (zod `max(DEBUG_FIELD_MAX_CHARS)`); trần tổng do agent-service giữ. `GET .../events` trả tối đa `DEBUG_RUN_MAX_EVENTS + 100` event.
- **Thinking:** mặc định **không đổi option SDK** — thinking chỉ hiện khi model/router tự phát block `thinking`. Muốn ép hiện (chỉ lượt debug): đặt env agent-service `AGENT_DEBUG_THINKING=on` (adaptive, `display: 'summarized'`) hoặc `=<số token>` (enabled + budget); tắt mặc định vì model/router không hỗ trợ có thể từ chối tham số. Run thật của khách **không bao giờ** nhận option này và không phát event debug.
- Chỉ ghi collection `debug_events` (seq theo run) + publish Redis `debug:<runId>` — **không** đụng `run_events`/`project:<id>`, khách không bao giờ thấy.
- Emit thất bại chỉ log warn, không phá run. Run thường (`debug: false`) không emit gì (emitter là no-op).
- `generate_video` đọc `ctx.project.stub` và truyền `stub` vào `POST /internal/media/jobs` — api chỉ chấp nhận khi project debug.

## User prompt (build từ ctx)

```
Hôm nay: <YYYY-MM-DD> (Asia/Ho_Chi_Minh)                     # v7: agent-service tính (UTC+7), để skill chạy --date
Template: <template.name> (<slug>)
Model video: <provider>/<model>, <durationSec>s, <aspectRatio>
Giới hạn: prompt tối đa <N> ký tự (cả phần Negative prompt); tối đa <M> ảnh tham chiếu (ảnh khách + ảnh cố định)   # v7, chỉ khi ctx.videoLimits != null
Thông tin khách:
- <label>: <value>   (mỗi textField; ô select: "<option.label> (<value>)")
Ghi chú thêm của khách: <note | "(không có)">
Ảnh tham chiếu:
- <imageId> — <slotLabel> (<slot>)
Ảnh cố định của template (luôn dùng được; thứ tự id trong referenceImageIds = Image 1..N gửi cho model):   # v7, chỉ khi có
- fixed:<key> — <role> (<label>)
Hướng dẫn template:
<instructions>
Quy tắc:
<rules...>
```

## MCP tools (server name `app`)

`jobCtx = { projectId, runId }` inject vào closure — **model không truyền** projectId/runId.

### `get_project_context`
- Input: `{}` · Output: `ProjectContextDto` (rút gọn: bỏ field nội bộ không cần).
- Dùng khi agent cần đọc lại context; không bắt buộc gọi.

### `generate_video`
- Input (zod):
  ```ts
  { prompt: z.string().min(1).max(MAX_PROMPT_CHARS),            // v7: trần toàn cục 25 000; api kiểm tiếp theo model (prompt.maxChars ?? 20 000)
    referenceImageIds: z.array(z.string()).min(1).max(REF_IMAGES_HARD_CEILING),   // v16: trần an toàn 50, giới hạn model do api kiểm; v7: id ảnh khách và/hoặc 'fixed:<key>'; thứ tự = Image 1..N gửi model; không trùng
    durationSec: z.number().int().optional(),
    aspectRatio: z.enum(['9:16','16:9']).optional() }
  ```
- Hành vi:
  1. `POST /internal/events` `status {step:'prompt', state:'done'}`.
  2. `POST /internal/media/jobs` → lỗi HTTP → trả ngay `{ error }`.
  3. (v8: bỏ bước poll `GET /internal/media/jobs/:jobId`; xem bước 4.)
  4. (v8) Trả `{ ok: true, accepted: true, jobId }` ngay khi api nhận job (đã kiểm tra, giữ credit, enqueue); `jobCtx.generation = { mediaJobId: jobId, status: 'queued' }`. **Không poll**, không chờ video.
- Output luôn là JSON text; tool **không throw**. `GenerateVideoToolOutput` = `{ ok:true, accepted:true, jobId }` | `{ ok:true, videoUrl, durationSec }` (nhánh cũ pre-v8, **giữ lại** cho fake/test cũ — tool thật không còn trả) | `{ error }`. Video hoàn tất/thất bại → worker `media.video` xử lý và chốt run, agent không biết kết quả.
- Gọi lần 2 trong cùng run → api trả `409 GENERATION_EXISTS` → tool trả lỗi.
- **Ngoại lệ v7:** nếu `POST /internal/media/jobs` trả `INVALID_PARAMS` (vd prompt vượt giới hạn model — message nêu số ký tự hiện tại và giới hạn; id ảnh sai) thì chưa tạo job/chưa trừ credit → tool cho agent sửa và gọi lại, tối đa `MAX_INVALID_PARAMS_ATTEMPTS = 3` lần gọi trong 1 run; lỗi khác (402, 429, provider…) vẫn không gọi lại. `status prompt/done` chỉ phát ở lần đầu.

### `generate_voice` (v10, T-922)
- Input (zod, `@ugc/core` `GenerateVoiceToolInputShape`): `{ segments: { text: string(1–500), pauseAfterSec?: number(0–5) }[] (1–20) }` — giọng/model/thông số lấy từ `template.voice`, **agent không chọn**.
- Hành vi (v11, T-928: **bất đồng bộ như `generate_video`**): `POST /internal/voice` (06) → api kiểm tra đầu vào, tạo clip `pending`, enqueue `voice.generate` → tool trả ngay `{ ok: true, accepted: true, audioId }` hoặc `{ error: ToolError }`. **Không** có `durationSec`/`characters`/`costUsd`: agent không nhận, không chờ, không dùng audio. Output luôn là JSON text; tool **không throw**. Không cắt phiên một mình. (Nhánh output cũ `{ ok, audioId, durationSec, characters, costUsd }` chỉ còn trong schema cho fake/test cũ.)
- Chỉ **1 lần mỗi run**; gọi lần 2 → `409 GENERATION_EXISTS` → tool trả lỗi. Ngoại lệ: `INVALID_PARAMS` (chưa tạo clip, chưa tốn tiền) cho gọi lại, tối đa `VOICE_MAX_INVALID_PARAMS_ATTEMPTS = 3` lần gọi trong 1 run (như `generate_video`).
- Chỉ dành cho template có `voice`. Thứ tự với `generate_video` **tuỳ ý** (khuyến nghị voice trước). Lỗi `generate_voice` cuối cùng **không** cản `generate_video`: agent vẫn gọi nó và hệ thống giao video không VO (`VOICE_FAILED`, admin-only).
- **Hook dừng phiên (T-927, v11):** template có `voice` → chỉ cắt phiên khi `generate_video` đã được **nhận** **và** `generate_voice` đã được **nhận (`accepted`)** hoặc đã **lỗi cuối** (`INVALID_PARAMS` hết lượt / chưa cấu hình / placeholder); thứ tự bất kỳ. Template không `voice` → như v8 (chỉ `generate_video`).
- Debug: `tool_call`/`tool_result` từ SDK stream như mọi tool; agent ghi `step voice_requested`; api ghi `voice_queued` (lúc nhận) rồi `voice_started` / `voice_generated {audioId, voiceId, modelId, durationSec, characters, costMultiplier, costUsd}` / `voice_failed` khi worker chạy (v11). Agent-service **không có** `ELEVENLABS_*`.

### `run_script` (v7, T-918)
- Input (zod, `@ugc/core` `RunScriptInputShape`): `{ script: string, args?: string[] }` — `script = "<skill>/scripts/<name>.py"` (hoặc đường dẫn tuyệt đối tương ứng dưới `<WORK_SPACE_DIR>/.claude/skills`); `args` là **mảng argv** (tối đa 32 phần tử, mỗi phần tử ≤ 2 000 ký tự), **không** quote/escape, không qua shell.
- Output: `{ ok, exitCode, stdout, stderr, truncated, durationMs }` (`ok = exitCode === 0`; exit ≠ 0 vẫn trả stdout/stderr, **không** phải `error`) hoặc `{ error: { code, message } }` (`INVALID_PARAMS` bị từ chối, `TIMEOUT`, `RATE_LIMITED` quá 40 lần/run, `INTERNAL`). Tool không throw.
- Allowlist cứng: `<skill>` khớp `^[a-z0-9][a-z0-9_-]{0,63}$`, đúng thư mục `scripts/`, tên file `^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.py$`, file thật (`realpath`) nằm trong `.claude/skills/<skill>/scripts/` (symlink thoát bị từ chối). Mọi thứ khác (ký tự shell, khoảng trắng, `..`, `.sh`, thư mục con…) bị từ chối **trước khi** chạy tiến trình.
- Cách chạy: `spawn(AGENT_PYTHON_BIN, ['-I','-B','-X','utf8','-c', <bootstrap>, <script>, ...args], { shell: false, cwd: <scratch>, stdio: ['ignore','pipe','pipe'], detached })`. `-I` = isolated (bỏ `PYTHON*`, user site, cwd khỏi `sys.path`). Bootstrap (POSIX) đặt `RLIMIT_AS` 512 MB, `RLIMIT_FSIZE` 8 MB, `RLIMIT_CPU` = timeout + 2 s, `RLIMIT_NOFILE` 64 rồi `runpy.run_path(script, '__main__')`.
- **Env của tiến trình** dựng từ đầu, không thừa hưởng gì: `PATH=/usr/local/bin:/usr/bin:/bin`, `LANG/LC_ALL=C.UTF-8`, `TZ=ICT-7` (script dùng "hôm nay" theo giờ VN), `HOME=TMPDIR=<scratch>`. Không có `ROUTER_*`, `SERVICE_TOKEN`, `MONGO_URL`, `REDIS_URL`, `MINIO_*`, `ANTHROPIC_*`…
- **Args kiểm đường dẫn**: arg (hoặc giá trị sau `--flag=`) chứa `/` hoặc `\`, bắt đầu bằng `~`, hoặc là `.`/`..` coi là **đường dẫn**: resolve (theo cwd = scratch nếu tương đối, theo `realpath`) phải nằm trong scratch **hoặc** thư mục skills; giá trị của cờ ghi (`--out`, `--output`, `-o`, `--file`, `--dest`, `--to`) phải nằm trong **scratch**. Cờ chứa `/` bị từ chối (`-o/etc/x`). Tên file trần (không `/`) = file trong scratch. Text tự do (shop, deal…) đi nguyên văn qua argv nên `& ; $() \`` ` vô hại.
- **Nhớ ngắn hạn theo khách (v13, T-934):** (a) trước khi chạy agent, nếu `ctx.recentScripts` không rỗng, worker ghi `recent.json` vào scratch bằng cùng đường `write_scratch` (JSON `[{ template, chain, claims, lines: [lineId…] }]`, đúng dạng `compose.py --recent` đọc); **không** đưa nội dung vào user prompt/system prompt. Skill dặn agent: có `recent.json` thì thêm `--recent @recent.json` (không đọc file). `compose.py` phân giải `@name` (tên trần) ở cwd (= scratch) trước, rồi thư mục tạm OS (= scratch vì `TMPDIR/TEMP/TMP=<scratch>`). (b) wrapper `run_script` của sandbox, với script tên `compose.py` chạy xong `exitCode 0`, lấy dòng `META: {...}` **cuối** của stdout (nhiều biến thể → biến thể cuối; không có META → xoá ứng viên; chạy lỗi → giữ ứng viên cũ), rút còn id (bỏ `text`) → `ScriptMeta`. Khi `generate_video` được nhận, worker gửi nó kèm `POST /internal/runs/:id/handoff` (`scriptMeta`). Lỗi ở đường nhớ chỉ log, không đổi kết quả run. Project debug không gửi (console admin hiện step `script_memory`: `{ recentUsed, captured, stored:false }`).
- Giới hạn (`@ugc/core`): `SCRIPT_TIMEOUT_MS` 20 s (SIGKILL cả process group), `SCRIPT_OUTPUT_MAX_BYTES` 32 KB mỗi luồng stdout/stderr (cắt, `truncated: true`, đuôi `…[truncated]`; in quá 8× trần thì kill), `SCRIPT_MAX_CALLS_PER_RUN` 40 (chỉ tính lệnh hợp lệ), mỗi run chạy tuần tự từng script.
- **Tốc độ giọng (v15, T-939):** nếu `ctx.voiceTempo` có (template VO), trước khi chạy agent worker ghi `voice.json` = `{"tempo": <số>}` vào scratch (cùng đường `write_scratch`; ghi lỗi chỉ log). Script skill (`compose.py`, `check_script.py`, `vo_segments.py`) tự đọc từ cwd: ngân sách âm tiết (sàn–trần × tempo × độ dài video), trần mỗi nhát × tempo, `pauseAfterSec` × tempo để sau khi tua mỗi câu vẫn rơi đúng nhát. **Không có file = 1.0** (ngân sách tốc độ tự nhiên) — an toàn khi api / video-service còn bản cũ. Test tay: `--voice-tempo`. Lời VO **được giữ chữ số** ("27/12", "20%"): ElevenLabs đọc đúng.
- **Cấu hình shot (v18, T-951):** nếu `ctx.shotConfig` có, worker ghi `shot_config.json` = đúng object đó (`{"minShots","maxShots","minClaimShots","maxClaimShots"}`) vào scratch, cùng cách `voice.json`. Không có file = mặc định của skill.
- Không chặn mạng ở mức OS (container không có `CAP_SYS_ADMIN` để `unshare -n`): an toàn dựa vào việc **chỉ chạy script nằm trong work_space** (admin API không cho upload `.py`: đuôi cho phép chỉ `.json .md .jpg .png .webp .mp4 .webm`), agent không viết được mã thực thi (scratch chỉ nhận `.md .txt .json .csv`), script chạy với env rỗng bí mật, và work_space mount `ro`. Script skill phải chỉ dùng stdlib.

### `write_scratch` (v7, T-918)
- Input (`WriteScratchInputShape`): `{ path: string, content: string }` — `path` tương đối, tối đa 3 đoạn `[A-Za-z0-9][A-Za-z0-9._-]{0,63}`, tối đa 120 ký tự, đuôi ∈ `SCRATCH_ALLOWED_EXTENSIONS` (`.md .txt .json .csv`); `content` ≤ `SCRATCH_MAX_FILE_CHARS` (100 000).
- Output: `{ ok: true, path /* tuyệt đối */, bytes }` hoặc `{ error: { code: 'INVALID_PARAMS' | 'INTERNAL', message } }`. Ghi đè file cũ được.
- Đây là nơi **duy nhất** agent ghi được. Scratch = `<AGENT_SCRATCH_ROOT>/run-<runId>/` (mode 0700), tạo khi run bắt đầu, xoá ở `finally` (và dọn thư mục mồ côi > 6 h khi service khởi động). Hạn mức: `SCRATCH_MAX_FILES` 40 file, `SCRATCH_MAX_TOTAL_BYTES` 2 MB/run. Không ghi qua symlink; mọi đoạn đường dẫn phải là thư mục thật; kiểm `realpath` sau khi ghi.
- Run không tạo được scratch (vd `/tmp` chỉ đọc) → 2 tool này **không** được đăng ký, run vẫn chạy (đọc skill + `generate_video`).

## Luật SYSTEM_PROMPT (nội dung tối thiểu, viết trong `src/prompts.ts`)

1. Bạn là engine viết **master prompt** cho model video theo đúng template. Không trò chuyện lan man.
2. Đọc kỹ hướng dẫn template + quy tắc. Không tự thêm format ngoài template.
3. Viết **đúng 1** master prompt theo ngôn ngữ/cấu trúc template yêu cầu; không vượt giới hạn "Giới hạn" trong user prompt (trần `MAX_PROMPT_CHARS`). Prompt là **một chuỗi**: phần "Negative prompt:" (nếu template yêu cầu) nối vào cùng chuỗi, không có tham số phủ định riêng.
4. Chọn ảnh tham chiếu phù hợp từ danh sách ảnh khách **và ảnh cố định `fixed:<key>`** (theo role), dùng đúng id, mỗi id một lần, đúng thứ tự "Image N" trong prompt.
5. Gọi `generate_video` **đúng 1 lần**. Không bịa kết quả.
6. (v8) Khi tool trả `{ ok: true, accepted: true, jobId }`: **không viết thêm gì** (phiên bị cắt ngay sau đó; tin nhắn cho khách do worker video lưu). Quy tắc này **ghi đè** mọi chỉ dẫn template/skill kiểu "sau generate_video hãy trả lời khách 1–2 câu". Không lộ prompt, tên model, đường dẫn file.
7. Nếu tool trả lỗi: thông báo ngắn gọn bằng tiếng Việt theo `error.message` rồi dừng (run `failed`, agent gọi `finish`). Ngoại lệ: lỗi "prompt quá dài" → rút gọn prompt dưới giới hạn và gọi lại.
8. Trước khi viết prompt, gọi `POST /internal/events status {step:'prompt', state:'running'}` — **do code wrapper làm** khi bắt đầu query, không phải model.
9. (v7, T-918) Skill có thể bảo chạy `python3 scripts/<tên>.py ...` hoặc lưu file nháp: agent **không có shell** — dùng `run_script` (script `"<skill>/scripts/<tên>.py"`, args là mảng argv không quote) và `write_scratch` (tên file trần, vd `script_v1.md`). Lệnh/đường dẫn/ghi file khác bị từ chối. Quy tắc 4–6 (generate_video, báo lỗi, không retry) chỉ áp dụng cho `generate_video`; không bao giờ lộ output script/tên file/đường dẫn cho khách.
10. (v10, T-922) Template có `voice` (VO): prompt video **không có thoại** (chỉ nhạc nền, không ai mở miệng); lời VO đi vào `generate_voice` (`segments`, mỗi câu một segment, `pauseAfterSec` theo nhịp kịch bản). Gọi `generate_voice` **đúng 1 lần** và `generate_video` **đúng 1 lần** (thứ tự tuỳ ý, khuyến nghị voice trước); `generate_voice` lỗi → vẫn gọi `generate_video`. Sau khi cả hai tool đã nhận thì không viết thêm. `generate_voice` **không trả độ dài/chi phí** (bất đồng bộ, v11): agent không chờ và không dùng kết quả của nó. Không lộ lời VO/audioId/chi phí cho khách.
