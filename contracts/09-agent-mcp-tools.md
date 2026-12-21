# 09 — Agent service: SDK options, MCP tools, luật system prompt

## Vòng đời 1 job `agent.run`

1. `GET /internal/projects/:projectId/context` → `ctx`.
2. `POST /internal/runs/:runId/start { agentModel: ctx.agentModel }`.
3. Gọi Claude Agent SDK `query()` (options bên dưới) với user prompt build từ `ctx`.
4. Stream message: text của assistant gom lại làm `assistantMessage` (bản cuối). Không đẩy từng token.
5. `finally`: `POST /internal/runs/:runId/finish` — `completed` nếu đã có generation `succeeded`, ngược lại `failed` + error.

## SDK options (bắt buộc)

```ts
query({
  prompt: buildUserPrompt(ctx),
  options: {
    cwd: env.WORK_SPACE_DIR,                       // /workspace (read-only mount)
    settingSources: ['project'],                   // nạp .claude/skills từ work_space
    systemPrompt: SYSTEM_PROMPT + '\n' + ctx.agentConfig.extraSystemPrompt,
    allowedTools: ['Read', 'Glob', 'Grep', 'mcp__app__get_project_context', 'mcp__app__generate_video'],
    disallowedTools: ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'],
    mcpServers: { app: createAppMcpServer(jobCtx) },  // in-process: createSdkMcpServer + tool()
    model: ctx.agentModel,
    maxTurns: ctx.agentConfig.maxTurns,
    env: {
      ...process.env,
      ANTHROPIC_BASE_URL: env.ROUTER_BASE_URL,     // http://llm-router:20128 — KHÔNG có /v1
      ANTHROPIC_AUTH_TOKEN: env.ROUTER_API_KEY,    // Bearer key từ dashboard 9router
      CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR,    // /claude-config (volume)
    },
  },
});
```
- Không dùng `resume` (mỗi project 1 lượt).
- Tên option phải đối chiếu lại với version SDK cài thực tế (T-020 ghi vào `source/apps/agent-service/SDK_NOTES.md`). Nếu SDK đổi tên → sửa wrapper, **không** đổi hành vi.

## Debug events (v5 T-911, mở rộng v6 T-913)

Khi `ctx.project.debug === true` (lượt chạy thử admin), agent-service phát thêm **debug event** qua `POST /internal/events type: 'debug'`. Mục đích: admin đọc được toàn bộ phiên (agent đọc gì → nghĩ gì → gọi tool gì → viết prompt gì → video ra sao).

| kind | Nguồn | `name` | `input` | `output` |
|---|---|---|---|---|
| `prompt` | SDK wrapper trước `query()` | `system` \| `user` (null = user, event v5) | toàn văn prompt | — |
| `session` (v6) | SDK `system/init` | `init` | — | JSON `DebugSessionInfo`: `model, cwd, tools[], skills[], mcpServers[{name,status}], permissionMode, claudeCodeVersion, stub` |
| `assistant` | SDK stream (block `text`) — **mọi** đoạn, không chỉ đoạn cuối | — | — | text |
| `thinking` (v6) | SDK stream (block `thinking` / `redacted_thinking`) | — | — | text (chỉ khi model/router có phát) |
| `tool_call` | SDK stream (`tool_use` của `Read`/`Glob`/`Grep`/`Skill`/MCP) | tên tool | args JSON đầy đủ | — |
| `tool_result` | SDK stream (user block `tool_result`) | tên tool (tra theo `tool_use_id`) | — | nội dung đã flatten thành text (block `text` nối bằng `\n`, ảnh → `[image]`) |
| `file` | SDK stream (`Read`/`Glob`/`Grep`/`Skill`) | path / skill | — | `{"tool": ...}` (trùng thông tin `tool_call`, UI v6 bỏ qua) |
| `step` | worker / MCP tools | `run_started`, `query`, `media_job_created`, `media_job_status`, `run_finished`, `debug_truncated`… | — | JSON chi tiết |
| `usage` (v6) | SDK `result` (cả thành công lẫn lỗi) | `result` | — | JSON `DebugUsageInfo`: `subtype, isError, numTurns, durationMs, durationApiMs, totalCostUsd, stopReason, tokens{input,output,cacheRead,cacheCreation}, modelUsage{model→{inputTokens,outputTokens,cacheReadInputTokens,cacheCreationInputTokens,costUSD}}` |
| `error` | SDK result lỗi / query ném lỗi / run lỗi | nơi lỗi | — | JSON/text lỗi |

- **Ghép cặp (v6):** payload thêm `toolUseId` (id `tool_use` của SDK). `tool_call` và `tool_result` cùng `toolUseId` → UI gộp thành 1 khối. Payload thêm `isError` (mặc định `false`): `tool_result` lỗi = `is_error` của SDK **hoặc** (tool MCP `mcp__*`) output là JSON có `error` mà không có `ok:true` (tool `app` không bao giờ throw). Event v5 không có 2 field này → đọc là `null`/`false`; UI ghép FIFO theo `name`.
- **Nguồn duy nhất cho tool_call/tool_result (v6):** SDK stream. Handler MCP **không** phát lại `tool_call`/`tool_result` (tránh trùng, không có id); chỉ phát `step`: `media_job_created {jobId, estimatedCost, stub}`, `media_job_status {jobId, status, stub, error?, durationSec?}` (**mỗi lần đổi trạng thái**, không phải mỗi lần poll), `get_project_context_failed`.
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
    referenceImageIds: z.array(z.string()).min(1).max(MAX_REF_IMAGES),   // v7: id ảnh khách và/hoặc 'fixed:<key>'; thứ tự = Image 1..N gửi model; không trùng
    durationSec: z.number().int().optional(),
    aspectRatio: z.enum(['9:16','16:9']).optional() }
  ```
- Hành vi:
  1. `POST /internal/events` `status {step:'prompt', state:'done'}`.
  2. `POST /internal/media/jobs` → lỗi HTTP → trả ngay `{ error }`.
  3. Poll `GET /internal/media/jobs/:jobId` mỗi `MEDIA_POLL_INTERVAL_MS`, tối đa `MEDIA_JOB_TIMEOUT_MS`.
  4. `succeeded` → trả `{ ok: true, videoUrl, durationSec }`; `failed` → `{ error }`; quá thời gian → `{ error: { code: 'TIMEOUT' } }`.
- Output luôn là JSON text; tool **không throw**.
- Gọi lần 2 trong cùng run → api trả `409 GENERATION_EXISTS` → tool trả lỗi.
- **Ngoại lệ v7:** nếu `POST /internal/media/jobs` trả `INVALID_PARAMS` (vd prompt vượt giới hạn model — message nêu số ký tự hiện tại và giới hạn; id ảnh sai) thì chưa tạo job/chưa trừ credit → tool cho agent sửa và gọi lại, tối đa `MAX_INVALID_PARAMS_ATTEMPTS = 3` lần gọi trong 1 run; lỗi khác (402, 429, provider…) vẫn không gọi lại. `status prompt/done` chỉ phát ở lần đầu.

## Luật SYSTEM_PROMPT (nội dung tối thiểu, viết trong `src/prompts.ts`)

1. Bạn là engine viết **master prompt** cho model video theo đúng template. Không trò chuyện lan man.
2. Đọc kỹ hướng dẫn template + quy tắc. Không tự thêm format ngoài template.
3. Viết **đúng 1** master prompt theo ngôn ngữ/cấu trúc template yêu cầu; không vượt giới hạn "Giới hạn" trong user prompt (trần `MAX_PROMPT_CHARS`). Prompt là **một chuỗi**: phần "Negative prompt:" (nếu template yêu cầu) nối vào cùng chuỗi, không có tham số phủ định riêng.
4. Chọn ảnh tham chiếu phù hợp từ danh sách ảnh khách **và ảnh cố định `fixed:<key>`** (theo role), dùng đúng id, mỗi id một lần, đúng thứ tự "Image N" trong prompt.
5. Gọi `generate_video` **đúng 1 lần**. Không bịa kết quả.
6. Kết thúc bằng 1–2 câu tiếng Việt cho khách (vd "Video của bạn đã sẵn sàng."). Không lộ prompt, tên model, đường dẫn file.
7. Nếu tool trả lỗi: thông báo ngắn gọn bằng tiếng Việt theo `error.message` rồi dừng. Ngoại lệ: lỗi "prompt quá dài" → rút gọn prompt dưới giới hạn và gọi lại.
8. Trước khi viết prompt, gọi `POST /internal/events status {step:'prompt', state:'running'}` — **do code wrapper làm** khi bắt đầu query, không phải model.
