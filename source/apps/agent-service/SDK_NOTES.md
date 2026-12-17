# SDK_NOTES — Claude Agent SDK qua 9router (T-004 spike)

Kết quả spike `spike/sdk-spike.ts`, dùng cho T-020 (wrapper agent). Đã chạy thật qua 9router remote, combo `chang-chanh`.

## Kết luận

- **Chạy được.** `query()` qua 9router → model gọi Skill + MCP tool in-process → `result.subtype = success`.
- 9router **hỗ trợ tool use** (Anthropic Messages API, stream SSE). Không cần fallback trỏ thẳng Anthropic.
- Đã chạy 5 lần, lần nào cũng pass ngay attempt 1 (4 turn, khoảng 30–60s). Chưa gặp 503.

## Version

- `@anthropic-ai/claude-agent-sdk` **0.3.351** (đi kèm Claude Code CLI `2.1.351`, binary native theo platform qua optionalDependencies, vd `claude-agent-sdk-win32-x64` / `-linux-x64`).
- Peer deps: `zod ^4`, `@anthropic-ai/sdk >=0.93`, `@modelcontextprotocol/sdk ^1.29`.
- **Đã thêm `zod@^4.6.7` làm dependency trực tiếp** của `@ugc/agent-service` (pnpm không cho app resolve peer dep của SDK → `import { z } from 'zod'` fail). `tool()` chỉ nhận zod raw shape, không có đường JSON Schema thuần.

## Option đã dùng (tên chính xác, SDK 0.3.351)

| Option | Giá trị spike | Ghi chú cho T-020 |
|---|---|---|
| `cwd` | thư mục work_space | SDK đọc `<cwd>/.claude/skills` |
| `settingSources` | `['project']` | Bắt buộc để nạp skill project |
| `skills` | `'all'` | Xem mục Skill bên dưới |
| `systemPrompt` | `string` | String = custom prompt (thay hẳn preset Claude Code) |
| `tools` | `['Skill','Read','Glob','Grep']` | **Base set built-in** model nhìn thấy. Không set → lộ ~18 tool (Task, Cron*, Workflow, SendMessage…) |
| `allowedTools` | `['Skill','Read','Glob','Grep','mcp__app__echo']` | Tự duyệt (không hỏi quyền) |
| `disallowedTools` | `['Write','Edit','Bash','WebFetch','WebSearch']` | Chặn cứng |
| `mcpServers` | `{ app: createSdkMcpServer(...) }` | Tên tool = `mcp__<server>__<tool>` |
| `permissionMode` | `'dontAsk'` | Tool ngoài `allowedTools` bị từ chối luôn, không treo chờ duyệt |
| `model` | `'chang-chanh'` | Tên combo 9router, truyền nguyên |
| `maxTurns` | `8` | |
| `abortController` | `new AbortController()` | Dùng làm timeout cứng cho cả query |
| `stderr` | `(data) => log(data)` | Bắt log CLI con |
| `env` | xem dưới | |

`env` truyền cho tiến trình CLI con:

```ts
env: {
  ...cleanEnv,                              // process.env đã lọc bỏ ANTHROPIC_* / CLAUDE_* / CLAUDECODE
  ANTHROPIC_BASE_URL: 'http://<router>:20128', // KHÔNG có /v1
  ANTHROPIC_AUTH_TOKEN: ROUTER_API_KEY,     // gửi dạng Bearer; init báo apiKeySource=none là bình thường
  CLAUDE_CONFIG_DIR: '/claude-config',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
}
```

## Lấy text cuối

- Lặp `for await (const msg of query(...))`.
- **Cách chính:** message `type === 'result'` + `subtype === 'success'` → `msg.result` (string) = text cuối của agent.
- Lỗi: `subtype` ∈ `error_during_execution | error_max_turns | error_max_budget_usd | error_max_structured_output_retries`, chi tiết trong `msg.errors: string[]`.
- Dự phòng: gom block `text` của `msg.type === 'assistant'` (`msg.message.content[]`), lấy block text cuối cùng khác rỗng.
- Tool call: block `tool_use` trong assistant message (`name`, `input`). Tool result: block `tool_result` trong message `type === 'user'`.
- `msg.type === 'system' && subtype === 'init'` có: `tools`, `skills`, `mcp_servers[{name,status}]`, `model`, `claude_code_version` → log 1 dòng lúc start để debug.
- Có nhiều message `system` subtype `thinking_tokens` (model reasoning qua router) → bỏ qua.

## Tool trả kết quả thế nào

- `tool(name, description, rawShape, handler, extras?)`.
- **`rawShape` là object `{ field: z.string() }`, KHÔNG phải `z.object({...})`** (sai → lỗi type `AnyZodRawShape`, runtime tool bị loại kèm warning `CLAUDE_SDK_MCP_TOOL_SCHEMA_UNCONVERTIBLE`).
- `handler(args)` nhận args đã parse đúng type, trả `Promise<CallToolResult>`:
  `{ content: [{ type: 'text', text: '...' }] }` (lỗi: thêm `isError: true`).
- Contract 09: tool trả JSON text, **không throw** → `text: JSON.stringify({ ok: true, ... })`.
- Handler chạy **in-process** trong agent-service → closure giữ được `jobCtx` (`projectId`, `runId`).
- `createSdkMcpServer({ name: 'app', version, tools, alwaysLoad: true, timeout? })`:
  - **`alwaysLoad: true` bắt buộc** khi đã giới hạn `tools`: không có thì MCP tool bị "deferred", model phải gọi `ToolSearch` trước (thêm 1 turn, và hỏng hẳn nếu `ToolSearch` không nằm trong `tools`).
  - `timeout` (ms) = giới hạn mỗi lần gọi tool. Mặc định gần như vô hạn. Với `generate_video` (poll lâu) đặt `timeout` ≥ `MEDIA_JOB_TIMEOUT_MS` + biên.

## Skill được nạp thế nào

- `settingSources: ['project']` + file `<cwd>/.claude/skills/<name>/SKILL.md` có frontmatter `name`, `description`.
- Kiểm chứng: init `skills=` có `spike-skill`; model gọi `Skill {"skill":"spike-skill"}` → tool_result `Launching skill: spike-skill` → nội dung skill được chèn vào context (model trích đúng token `SPIKE-SKILL-LOADED-7Q2` chỉ có trong skill).
- Chạy với `cwd` = `work_space/` thật: init `skills=video-prompt-writing,...` → skill thật nạp được.
- Cần có `Skill` trong `tools` + `allowedTools`.
- Lưu ý:
  - Init luôn kèm ~15 skill bundled của CLI (`dataviz`, `claude-api`, `loop`…), kể cả khi set `skills: ['video-prompt-writing']` (init vẫn liệt kê đủ; chưa xác nhận filter có ẩn chúng khỏi model không). Hướng T-020: `skills: [<skill trong template>]` + system prompt nói rõ dùng skill nào.
  - `settingSources: ['project']` **đi ngược lên thư mục cha** của `cwd`: chạy local trong repo, model thấy cả `.claude/` ở root repo (`next-task`, `start-task`…), có thể cả `CLAUDE.md` root. Trong Docker (`/workspace`) không bị. Chạy local thì copy work_space ra ngoài repo nếu cần sạch.

## Lỗi gặp + cách xử lý

- **zod không resolve** (peer dep) → `pnpm --filter @ugc/agent-service add zod`.
- **`z.object()` truyền vào `tool()`** → lỗi type → dùng raw shape.
- **MCP tool bị deferred** (model gọi `ToolSearch` trước) → `alwaysLoad: true`.
- **Biến env kế thừa**: chạy từ trong Claude Code / máy dev có `ANTHROPIC_BASE_URL=.../v1`, `ANTHROPIC_MODEL`, `ANTHROPIC_API_KEY`… → CLI con dùng nhầm. **Lọc bỏ `ANTHROPIC_*`, `CLAUDE_*`, `CLAUDECODE`** khỏi `process.env` trước khi spread vào `env`.
- **`/v1` ở base URL** → bỏ (`url.replace(/\/v1$/, '')`). Contract 11 đã ghi.
- **stderr `[claude-code:unrecognized_model] {"model":"chang-chanh"}`** → chỉ là cảnh báo (tên combo không phải model Claude), không ảnh hưởng.
- **Streaming**: router trả SSE chuẩn (`message_start`, `content_block_delta`, `thinking_delta`…), SDK xử lý ổn. Combo hiện tại route sang model có thinking → nhiều `thinking_tokens`, không ảnh hưởng.
- **Rate limit 503** `model tpm limit exceeded ... resets in Ns`: chưa gặp trong spike. Spike có retry: regex `/resets in (\d+)\s*s/` → đợi N+2 giây, tối đa 3 lần. T-020 nên làm tương tự (hoặc retry ở BullMQ). SDK cũng tự retry API, phát message `api_retry`.
- **Timeout**: bọc bằng `abortController` + `setTimeout` → abort ném `AbortError`. Spike để 240s (không bị chạm).
- `CLAUDE_CONFIG_DIR` tuỳ chỉnh hoạt động: CLI ghi `.claude.json`, `projects/<cwd-slug>/<session>.jsonl`, `sessions/`, `plugins/` vào đó → cần volume ghi được (`/claude-config`); `work_space` mount `ro` không sao.

## Code mẫu tối thiểu (cho T-020)

```ts
import { z } from 'zod';
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';

function cleanEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && !/^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/.test(k)) out[k] = v;
  }
  return out;
}

const app = createSdkMcpServer({
  name: 'app',
  version: '1.0.0',
  alwaysLoad: true,
  timeout: 15 * 60_000,
  tools: [
    tool('echo', 'Echo a message back.', { message: z.string() }, async ({ message }) => ({
      content: [{ type: 'text', text: JSON.stringify({ ok: true, echo: message }) }],
    })),
  ],
});

const abort = new AbortController();
const timer = setTimeout(() => abort.abort(), 10 * 60_000);
let finalText = '';
try {
  for await (const msg of query({
    prompt: userPrompt,
    options: {
      cwd: env.WORK_SPACE_DIR,
      settingSources: ['project'],
      skills: ['video-prompt-writing'],
      systemPrompt: SYSTEM_PROMPT,
      model: env.AGENT_MODEL,
      maxTurns: 8,
      permissionMode: 'dontAsk',
      tools: ['Skill', 'Read', 'Glob', 'Grep'],
      allowedTools: ['Skill', 'Read', 'Glob', 'Grep', 'mcp__app__echo'],
      disallowedTools: ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'],
      mcpServers: { app },
      abortController: abort,
      stderr: (d) => logger.debug(d.trimEnd()),
      env: {
        ...cleanEnv(),
        ANTHROPIC_BASE_URL: env.ROUTER_BASE_URL.replace(/\/v1$/, ''),
        ANTHROPIC_AUTH_TOKEN: env.ROUTER_API_KEY,
        CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    },
  })) {
    if (msg.type === 'system' && msg.subtype === 'init') logger.info({ tools: msg.tools, skills: msg.skills }, 'sdk init');
    if (msg.type === 'result') {
      if (msg.subtype === 'success') finalText = msg.result;
      else throw new Error(`agent ${msg.subtype}: ${msg.errors.join('; ')}`);
    }
  }
} finally {
  clearTimeout(timer);
}
```

## Chạy lại spike

```
pnpm --filter @ugc/agent-service exec tsx spike/sdk-spike.ts
```

- Đọc `ROUTER_BASE_URL`, `ROUTER_API_KEY`, `AGENT_MODEL` từ `env/agent.env` (biến môi trường thật được ưu tiên).
- Workspace + `CLAUDE_CONFIG_DIR` tạm ở `spike/.tmp-run/` (gitignore), log đầy đủ ở `spike/.tmp-run/spike.log`. Exit 0 = pass.
- Tuỳ chọn: `SPIKE_CWD=<path>` (chạy với workspace khác, vd work_space thật), `SPIKE_SKILLS=a,b` (list skill), `SPIKE_MCP_ALWAYS_LOAD=0` (xem đường deferred/ToolSearch).
