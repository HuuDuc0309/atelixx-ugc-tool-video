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

## Debug events (v5, T-911)

Khi `ctx.project.debug === true` (lượt chạy thử admin), agent-service phát thêm **debug event** qua `POST /internal/events type: 'debug'`:

| kind | Nguồn | Nội dung |
|---|---|---|
| `prompt` | worker trước `query()` | user prompt đã build từ ctx |
| `step` | worker / MCP tools | `run_started`, `init` (tools/skills/model), `result`, `media_job_created`, `media_job_status`, `run_finished` |
| `assistant` | SDK stream (block `text` của assistant) | tin nhắn của agent |
| `tool_call` | SDK stream (`tool_use`: `Read`, `Glob`, `Grep`, `Skill`, MCP tools) + wrap handler MCP | tên tool + args |
| `tool_result` | SDK stream (user block `tool_result`) / wrap handler MCP | kết quả tool |
| `file` | SDK stream (`tool_use` đọc file/skill) | path file hoặc tên skill |
| `error` | MCP tool lỗi / SDK result lỗi / run lỗi | output lỗi |

- `input`/`output` là JSON string đã cắt ≤ `DEBUG_FIELD_MAX_CHARS` (4096). `name` là tên tool/skill/file/step.
- Chỉ ghi collection `debug_events` (seq theo run) + publish Redis `debug:<runId>` — **không** đụng `run_events`/`project:<id>`, khách không bao giờ thấy.
- Emit thất bại chỉ log warn, không phá run. Run thường (`debug: false`) không emit gì (emitter là no-op).
- `generate_video` đọc `ctx.project.stub` và truyền `stub` vào `POST /internal/media/jobs` — api chỉ chấp nhận khi project debug.

## User prompt (build từ ctx)

```
Template: <template.name> (<slug>)
Model video: <provider>/<model>, <durationSec>s, <aspectRatio>
Thông tin khách:
- <label>: <value>   (mỗi textField)
Ghi chú thêm của khách: <note | "(không có)">
Ảnh tham chiếu:
- <imageId> — <slotLabel> (<slot>)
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
  { prompt: z.string().min(1).max(MAX_PROMPT_CHARS),
    referenceImageIds: z.array(z.string()).min(1).max(MAX_REF_IMAGES),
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

## Luật SYSTEM_PROMPT (nội dung tối thiểu, viết trong `src/prompts.ts`)

1. Bạn là engine viết **master prompt** cho model video theo đúng template. Không trò chuyện lan man.
2. Đọc kỹ hướng dẫn template + quy tắc. Không tự thêm format ngoài template.
3. Viết **đúng 1** master prompt theo ngôn ngữ/cấu trúc template yêu cầu; không vượt `MAX_PROMPT_CHARS`.
4. Chọn ảnh tham chiếu phù hợp từ danh sách (theo slot), dùng đúng id.
5. Gọi `generate_video` **đúng 1 lần**. Không bịa kết quả.
6. Kết thúc bằng 1–2 câu tiếng Việt cho khách (vd "Video của bạn đã sẵn sàng."). Không lộ prompt, tên model, đường dẫn file.
7. Nếu tool trả lỗi: thông báo ngắn gọn bằng tiếng Việt theo `error.message` rồi dừng.
8. Trước khi viết prompt, gọi `POST /internal/events status {step:'prompt', state:'running'}` — **do code wrapper làm** khi bắt đầu query, không phải model.
