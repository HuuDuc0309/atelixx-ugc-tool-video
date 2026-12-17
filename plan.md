# M1 — Technical Design: Tool UGC Abbott Grow (Template-first + Agent sinh prompt + Đa model video)

**Thời gian:** sáng 17/12 → chiều 18/12 (dự phòng tới chiều Thứ 2 21/12) · **Người làm:** Đức
**Mục tiêu:** `docker compose up -d` lên đủ service (kể cả **MongoDB** và **9router**), full core + full luồng:
- Khách: chọn **template** → điền đúng những gì template yêu cầu (ảnh tham chiếu + vài thông tin) → có thể gõ thêm vài dòng hoặc bấm gửi luôn → **Agent SDK tự viết master prompt** + gửi kèm ảnh tham chiếu theo chuẩn template → gọi **1 lần** model video → trả video.
- Admin: anh Thiện cấu hình template, prompt/skill/rule cho agent, chọn **model LLM (qua 9router)** và **model video** để test; xem log prompt + model của từng lần gen.

**Đã bỏ so với bản trước:** chat để làm kịch bản, chốt kịch bản / 3 phương án kịch bản, gen ảnh trung gian, giọng đọc TTS, phụ đề, ghép nhiều clip bằng FFmpeg, sửa video trong luồng cũ, kho ảnh dùng chung.
**Ngoài M1:** auth/phân quyền, deploy production, mobile, tối ưu UI/UX.

---

## 1. Concept

- **Template là core và bắt buộc.** Template là thứ khách nhìn thấy trên web để chọn; còn **cấu hình bên trong template** (input cần điền, hướng dẫn/prompt cho agent, model video…) là phần của agent/Admin.
- **Agent SDK (Claude Agent SDK) là engine sinh prompt.** Đọc template + input của khách + vài dòng mô tả (nếu có) → viết **master prompt tốt nhất** cho model video, chọn đúng ảnh tham chiếu → gọi tool sinh video.
- **Model video** nhận `(master prompt + ảnh tham chiếu)` → trả về **1 video** trong 1 lần gọi. Không có bước trung gian nào khác.
- **Nhiều model video** qua adapter để test model nào hợp loại template nào; **9router** là gateway LLM cho Agent SDK để đổi model viết prompt nhanh khi test.
- **Luồng khách dừng sau khi ra video:** không sửa/làm lại trong luồng cũ; muốn video khác thì tạo luồng mới.

---

## 2. Services (docker compose)

| Service | Vai trò | State |
|---|---|---|
| **web** (Next.js) | Màn khách (chọn template → nhập liệu/chat → xem video) + màn Admin | — |
| **api** (Node) | REST cho web, SSE gateway, Admin API (template files, cấu hình model, log), **internal media API**, media worker gọi model video, credit, rate limit, lưu MinIO | stateless |
| **agent-service** (Node) | Consume queue `agent.run`, chạy Claude Agent SDK (LLM qua 9router), MCP tools, ghi Mongo + phát event | stateless |
| **mongo** | MongoDB 7 — toàn bộ dữ liệu nghiệp vụ | volume |
| **redis** | BullMQ queue (`agent.run`, `media.video`) + Pub/Sub event + rate limit counters | — |
| **minio** + **minio-init** | Lưu ảnh tham chiếu khách upload + video output | volume |
| **llm-router** (9router) | LLM gateway cho Agent SDK — đổi model viết prompt để test; dashboard quản lý provider/model/combo/API key | volume |

```
Browser ──▶ web ──▶ api ──▶ mongo / redis / minio
                    │  ▲
                    │  └── agent-service ──▶ Claude Agent SDK ──▶ llm-router (9router) ──▶ LLM providers
                    │        │ MCP tool generate_video → HTTP nội bộ
                    │        ▼
                    └──▶ media worker (api): gọi 1 model video ──▶ MinIO
                    └── SSE (Redis Pub/Sub) ──▶ Browser
```

- **Agent không giữ key model video**, không gọi model video trực tiếp; chỉ gọi `api` qua `/internal/media/jobs` (header `X-Service-Token`).
- **9router chỉ phục vụ LLM cho agent** (không dùng cho model video). Agent SDK nói chuẩn Anthropic `/v1/messages`; 9router expose endpoint này và tự dịch sang provider phía sau.
- Volume: `mongo_data`, `minio_data`, `router_data` (cấu hình 9router: provider, API key, combo), `claude_config` (transcript SDK); `./source/apps/agent-service/work_space` mount **ro** vào agent-service, **rw** vào api.

---

## 3. Cấu trúc repo

```
source/
├─ apps/
│  ├─ web/                          # Next.js: / (template + lịch sử), /project/[id], /admin
│  ├─ api/                          # REST + SSE + admin + internal media API + media worker
│  └─ agent-service/
│     ├─ src/
│     └─ work_space/                # Admin sửa qua API
│        ├─ config/agent.json       # cấu hình agent dùng chung (model LLM qua 9router…)
│        ├─ templates/<slug>/
│        │  ├─ template.json        # phần hiển thị + inputSchema + cấu hình video
│        │  ├─ instructions.md      # hướng dẫn/prompt để agent viết master prompt
│        │  └─ cover.(png|jpg)      # ảnh đại diện template (tuỳ chọn)
│        ├─ skills/<name>/SKILL.md
│        ├─ rules/*.md
│        └─ .versions/<ts>/...      # backup khi Admin lưu
├─ packages/
│  ├─ core/                         # zod schema, contract job/event/DTO, interfaces, hằng số
│  ├─ db/                           # MongoDB client, collections typed, repositories, ensureIndexes()
│  ├─ providers/                    # adapter model video (chỉ api dùng)
│  └─ shared/                       # redis, minio client, event helper
├─ docker/                          # docker-compose.yml, Dockerfile.{web,api,agent}, minio-init.sh
└─ pnpm-workspace.yaml
```

---

## 4. Template

### 4.1 Cấu trúc `template.json`

```json
{
  "slug": "counter-promo",
  "name": "Video tại quầy thu ngân",
  "description": "Video nhân viên giới thiệu sản phẩm và ưu đãi tại cửa hàng",
  "cover": "cover.jpg",
  "inputSchema": {
    "textFields": [
      { "key": "storeName", "label": "Tên cửa hàng", "required": true, "maxLength": 60 },
      { "key": "deal", "label": "Ưu đãi / khuyến mãi", "required": false, "maxLength": 120 }
    ],
    "imageSlots": [
      { "key": "product",   "label": "Ảnh sản phẩm",  "min": 1, "max": 3 },
      { "key": "character", "label": "Ảnh nhân viên", "min": 1, "max": 2 },
      { "key": "store",     "label": "Ảnh cửa hàng",  "min": 0, "max": 2 }
    ]
  },
  "video": {
    "provider": "gemini",
    "model": "gemini-omni-1.1-flash-preview",
    "params": { "durationSec": 8, "aspectRatio": "9:16" }
  },
  "agent": { "model": null },
  "instructionsFile": "instructions.md",
  "skills": ["counter-promo"]
}
```

- **Phần khách thấy:** `name`, `description`, `cover`, `inputSchema` (các ô cần điền/upload).
- **Phần agent/Admin:** `video` (model + tham số), `agent.model` (tên model/combo trên 9router; null → dùng `config/agent.json`), `instructions.md`, `skills`, `rules`.
- Ngôn ngữ / cấu trúc master prompt cho từng model video do `instructions.md` + skill quyết định — anh Thiện tự sửa trên Admin.

### 4.2 Quy tắc

- Template **bắt buộc** chọn trước khi vào luồng; không có template → không tạo được project.
- Mỗi lần chạy lưu `templateSlug` + `templateVersion` (timestamp backup gần nhất) vào `generations` để biết lần gen dùng cấu hình nào.
- `params.durationSec`/`aspectRatio` phải nằm trong khả năng của model (validate khi lưu template).

---

## 5. Dữ liệu (MongoDB)

### 5.1 Nguyên tắc

- Driver: **`mongodb` (official Node driver)** + **zod** validate trước khi ghi (không dùng Mongoose cho gọn). `packages/db` export client, collection có type, repository và `ensureIndexes()` (api gọi khi khởi động — thay cho migration).
- `_id` là **string** (`crypto.randomUUID()`) để dễ đọc/log và dùng thẳng trong URL, MinIO key.
- Dữ liệu gắn chặt với project (input, ảnh tham chiếu) được **embed** vào document project; dữ liệu tăng dần/được truy vấn riêng (messages, events, generations, ledger) để **collection riêng**.
- **Không cần transaction đa document ở M1**: các thao tác nhạy cảm dùng **update atomic trên 1 document** (xem 6.5). Mongo chạy standalone; khi cần transaction sau này thì bật replica set 1 node (`--replSet rs0`) mà không đổi schema.

### 5.2 Collections

| Collection | Field chính | Index |
|---|---|---|
| `projects` | `_id`, `title`, `templateSlug`, `templateVersion`, `status` (`draft\|running\|completed\|failed`), `inputValues` (object), `note`, `referenceImages: [{ id, slot, mime, size, key }]`, `creditAccountId`, `createdAt`, `completedAt` | `{ createdAt: -1 }`, `{ status: 1 }` |
| `messages` | `_id`, `projectId`, `role` (`user\|assistant\|system`), `text`, `runId?`, `createdAt` | `{ projectId: 1, createdAt: 1 }` |
| `runs` | `_id`, `projectId`, `trigger` (`create`), `status` (`queued\|running\|completed\|failed`), `error?`, `createdAt`, `startedAt`, `finishedAt` | `{ projectId: 1, createdAt: -1 }`, `{ status: 1 }` |
| `generations` | `_id`, `projectId`, `runId`, `templateSlug`, `templateVersion`, `provider`, `model`, `agentModel`, `masterPrompt`, `referenceImageIds[]`, `params`, `status` (`queued\|running\|succeeded\|failed`), `error?`, `estimatedCost`, `actualCost?`, `output?: { key, mime, durationSec, sizeBytes }`, `createdAt`, `startedAt`, `finishedAt` | `{ projectId: 1 }`, `{ runId: 1 }` (unique — mỗi run 1 generation), `{ templateSlug: 1, model: 1, createdAt: -1 }`, `{ status: 1 }` |
| `run_events` | `_id`, `projectId`, `runId`, `seq`, `type`, `payload`, `createdAt` | `{ projectId: 1, seq: 1 }` (unique) |
| `counters` | `_id` (vd `events:<projectId>`), `seq` | — |
| `settings` | `_id` (key, vd `agent`), `value` | — |
| `credit_accounts` | `_id`, `name`, `balance`, `updatedAt` | — |
| `credit_ledger` | `_id`, `accountId`, `runId?`, `generationId?`, `type` (`reserve\|deduct\|refund`), `amount`, `note`, `createdAt` | `{ accountId: 1, createdAt: -1 }`, `{ generationId: 1 }` |
| `workspace_versions` | `_id`, `path`, `snapshotKey`, `createdAt` | `{ path: 1, createdAt: -1 }` |

- **`seq` của event**: lấy bằng `counters.findOneAndUpdate({ _id: 'events:<projectId>' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })` — atomic, không trùng.
- **Lock 1 run/project**: `projects.updateOne({ _id, status: 'draft' }, { $set: { status: 'running' } })` — `modifiedCount = 0` nghĩa là đã chạy/đã xong → từ chối.
- **Mỗi run chỉ 1 generation**: unique index `generations.runId` chặn agent gọi `generate_video` 2 lần.
- Seed khi khởi động api: `credit_accounts` `{ _id: 'default', balance: DEFAULT_CREDIT_BALANCE }` nếu chưa có.

### 5.3 MinIO bucket `media`

- Ảnh tham chiếu khách upload: `projects/<projectId>/inputs/<imageId>.<ext>`
- Video output: `projects/<projectId>/generations/<generationId>/video.mp4`

API trả URL xem file bằng presigned GET (hết hạn ~1h) hoặc proxy `GET /api/projects/:id/video` (có Range để `<video>` seek).

---

## 6. Main Backend (api)

### 6.1 REST cho khách

| Endpoint | Method | Việc |
|---|---|---|
| `/api/templates` | GET | Danh sách template hiển thị: slug, name, description, cover, inputSchema |
| `/api/projects` | GET / POST | Lịch sử video đã tạo / tạo project `{templateSlug}` (validate template tồn tại) |
| `/api/projects/:id` | GET | project + template hiển thị + messages + generation (nếu có) + activeRun |
| `/api/projects/:id/submit` | POST (multipart) | `{inputValues JSON, note?, images: [{slot, file}]}` → validate theo inputSchema (trường bắt buộc, min/max ảnh, dung lượng/định dạng) → lưu ảnh lên MinIO + push `referenceImages` → lưu note thành message user → lock project (`draft → running`) → tạo run → enqueue `agent.run` → `202 {runId}` |
| `/api/projects/:id/events` | GET (SSE) | Stream event của project (`id: seq`, replay theo `Last-Event-ID`, heartbeat 15s) |
| `/api/projects/:id/video` | GET | Serve video (Range) / hoặc redirect presigned URL |

### 6.2 REST cho Admin

| Endpoint | Method | Việc |
|---|---|---|
| `/api/admin/templates` | GET / POST | List template (cả cấu hình) / tạo template mới từ mẫu |
| `/api/admin/templates/:slug/files` | GET / PUT | Đọc/ghi `template.json`, `instructions.md`, skill, rule; **backup `.versions/<ts>/`** + `workspace_versions` trước khi ghi; validate `template.json` |
| `/api/admin/agent-config` | GET / PUT | Đọc/ghi `config/agent.json` (model LLM mặc định, tham số agent) |
| `/api/admin/llm-models` | GET | Proxy `GET http://llm-router:20128/v1/models` → danh sách model + combo của 9router cho dropdown |
| `/api/admin/video-models` | GET | Danh sách provider/model video có adapter + giới hạn (duration, aspect, số ảnh) |
| `/api/admin/generations` | GET | Log từng lần gen: filter theo template/model/status; trả prompt, ảnh tham chiếu, provider/model, agentModel, thời gian, chi phí, video |

### 6.3 Internal API cho agent-service (`X-Service-Token`)

| Endpoint | Method | Việc |
|---|---|---|
| `GET /internal/projects/:id/context` | GET | Template (config + instructions + skills/rules) theo `templateSlug`, `inputValues`, `note`, danh sách `referenceImages` (id, slot) |
| `POST /internal/media/jobs` | POST | Body `{runId, projectId, kind:'video', params:{prompt, referenceImageIds[], durationSec?, aspectRatio?}}`. Kiểm tra: run đang chạy, project khớp, `referenceImageIds` thuộc project, độ dài prompt, giới hạn model; **credit reserve**; **rate limit**; insert `generations` (provider/model resolve từ template, `agentModel` từ run) + enqueue BullMQ `media.video` → `202 {jobId, estimatedCost}` |
| `GET /internal/media/jobs/:jobId` | GET | `{jobId, status, result?:{video:{url, durationSec}}, error?}` |

### 6.4 Media worker (trong api) — 1 lần gọi model video

- BullMQ queue `media.video`; concurrency/limiter theo env (`RATE_VIDEO_CONCURRENCY`, `RATE_VIDEO_PER_MIN`).
- Xử lý 1 generation:
  1. Load generation + template video config + ảnh tham chiếu từ MinIO.
  2. Gọi **đúng 1 lần** `VideoProvider.generateClip({ model, prompt, referenceImages, durationSec, aspectRatio })`.
  3. Lưu video vào MinIO → `generations.output`, `status = succeeded` → event `artifact.created`.
  4. Lỗi/timeout → retry 1 lần với lỗi tạm thời → vẫn lỗi thì `status = failed` + error code → hoàn credit → tool nhận lỗi.
- Không FFmpeg/TTS/phụ đề/ghép clip ở M1; chỉ kiểm tra file hợp lệ (có video stream — `ffprobe`).

### 6.5 Credit & rate limit

- **Credit:** 1 account mặc định (`default`), giá theo model + thời lượng trong `VIDEO_PRICING`.
  - **Reserve (atomic, không cần transaction):**
    `credit_accounts.findOneAndUpdate({ _id, balance: { $gte: cost } }, { $inc: { balance: -cost } })` → không khớp = `402 INSUFFICIENT_CREDIT` → khớp thì insert `credit_ledger {type:'reserve'}` + insert `generations`. Insert lỗi → `$inc` hoàn lại (compensate) + ledger `refund`.
  - Xong → ledger `deduct` (hoàn chênh nếu thực < tạm tính); lỗi → `$inc` hoàn + ledger `refund`.
- **Rate limit:**
  - Theo project: 1 generation/run (unique `runId`), 1 run/project (lock status).
  - Toàn cục/provider: BullMQ concurrency + limiter + Redis counter (`INCR` + `EXPIRE`); vượt → job chờ `queued` hoặc `429 RATE_LIMITED {retryAfterSec}`.
  - Validate params: prompt ≤ `MAX_PROMPT_CHARS`, `referenceImageIds` 1..`MAX_REF_IMAGES`, `durationSec` trong giới hạn model.
- Agent không lách được: không có key model video, chỉ gọi internal API.

### 6.6 Generation log

- Mỗi lần gọi model video = 1 document `generations`: `masterPrompt`, `provider`, `model`, `agentModel`, `referenceImageIds`, `params`, `templateSlug` + `templateVersion`, chi phí, thời gian, `output`, trạng thái.
- Admin so sánh trên `/admin`: cùng template — model video nào tốt hơn; cùng template — model LLM nào viết prompt tốt hơn; trước/sau khi sửa `instructions.md`.

### 6.7 Event & SSE

- Ghi `run_events` (seq từ `counters`) + `PUBLISH project:<id>` lên Redis → SSE gateway đẩy xuống browser; reconnect replay theo `Last-Event-ID`.
- Loại event:

```ts
type RunEventType =
  | 'run.started' | 'run.completed' | 'run.error'
  | 'status'            // {step:'agent'|'prompt'|'video', state:'running'|'done'|'error', message}
  | 'assistant.message' // {text}
  | 'artifact.created'  // {video:{url, durationSec}}
  | 'run.locked';       // project đã xong, không nhận sửa nữa
```

---

## 7. Agent Service

### 7.1 Chạy

- Consume BullMQ `agent.run` (`{runId, projectId, trigger:'create'}`), concurrency `WORKER_CONCURRENCY` (M1 = 1–2).
- Gọi Claude Agent SDK, **LLM đi qua 9router**:

```ts
query({
  prompt: buildUserPrompt(project),          // template slug + inputValues + note + danh sách ảnh tham chiếu (id, slot)
  options: {
    cwd: WORK_SPACE_DIR,                     // /workspace (ro)
    settingSources: ['project'],             // nạp .claude/skills/*
    systemPrompt: SYSTEM_PROMPT,
    allowedTools: ['Read', 'Glob', 'Grep', ...MCP_TOOL_NAMES],
    mcpServers: { app: appMcpServer },
    model: agentModel,                       // template.agent.model || config/agent.json || env AGENT_MODEL (tên model/combo trên 9router)
    env: {
      ...process.env,
      ANTHROPIC_BASE_URL: ROUTER_BASE_URL,   // http://llm-router:20128  (KHÔNG có /v1 — SDK tự nối /v1/messages)
      ANTHROPIC_AUTH_TOKEN: ROUTER_API_KEY,  // API key tạo trên dashboard 9router (gửi dạng Bearer)
      CLAUDE_CONFIG_DIR: CLAUDE_CONFIG_DIR,  // /claude-config (volume)
    },
    maxTurns: 20,
    // không cần resume: mỗi project chạy 1 lượt duy nhất
  },
});
```

- Agent chạy 1 lượt duy nhất cho mỗi project; hết lượt → lưu message assistant + `run.completed`; project `completed` (hoặc `failed`).
- Ghi lại `agentModel` thực tế đã dùng vào run → chuyển sang `generations` khi tạo job.

### 7.2 System prompt (luật chung, code)

- Là engine viết prompt: đọc kỹ template (`template.json` + `instructions.md` + skill/rule), không tự đặt ra format ngoài template.
- Viết **1 master prompt** đúng chuẩn model video trong `template.video`.
- Chọn đúng ảnh tham chiếu từ danh sách ảnh khách đã upload (id + slot) theo template.
- Gọi `generate_video` **đúng 1 lần**; không tự bịa kết quả; lỗi thì nêu ngắn gọn cho khách (tiếng Việt) và kết thúc.
- Trả lời khách ngắn gọn, không lộ prompt/nội dung nội bộ, không lộ đường dẫn file.

### 7.3 MCP tools

| Tool | Input | Việc |
|---|---|---|
| `get_project_context` | – | `GET /internal/projects/:id/context` → template config, instructions, skills/rules, inputValues, note, reference images |
| `generate_video` | `{ prompt, referenceImageIds, durationSec?, aspectRatio? }` | `POST /internal/media/jobs` → poll `GET /internal/media/jobs/:jobId` (2s/lần) → phát `status` → trả `{ video }` hoặc `{ error:{code,message} }` |

- Tool **không throw**; lỗi trả object để agent xử lý.
- `projectId`/`runId` inject từ job context vào closure, không lấy từ text model.

---

## 8. 9router (llm-router)

### 8.1 Trong compose

```yaml
  llm-router:
    image: decolua/9router:latest        # pin tag cụ thể sau khi test ổn
    restart: unless-stopped
    ports: ["20128:20128"]               # dashboard: http://localhost:20128/dashboard
    volumes: [ "router_data:/app/data" ]
    environment:
      DATA_DIR: /app/data
      PORT: "20128"
      HOSTNAME: 0.0.0.0
      JWT_SECRET: ${ROUTER_JWT_SECRET}
      INITIAL_PASSWORD: ${ROUTER_INITIAL_PASSWORD}
      API_KEY_SECRET: ${ROUTER_API_KEY_SECRET}
      MACHINE_ID_SALT: ${ROUTER_MACHINE_ID_SALT}
      REQUIRE_API_KEY: "true"
      # ENABLE_REQUEST_LOGS: "true"      # bật khi cần debug prompt
```

- Đặt tên service `llm-router` (tránh hostname bắt đầu bằng số); agent gọi `http://llm-router:20128` trong mạng compose.
- Dữ liệu 9router (provider đã kết nối, API key, combo) lưu ở volume `router_data` → không mất khi restart.

### 8.2 Setup lần đầu (1 lần)

1. `docker compose up -d llm-router` → mở `http://localhost:20128/dashboard`, đăng nhập bằng `ROUTER_INITIAL_PASSWORD`.
2. Kết nối provider LLM (Claude / provider khác muốn test).
3. (Tuỳ chọn) Tạo **combo** (vd `prompt-writer`: model chính → model dự phòng).
4. Tạo **API key** → điền `ROUTER_API_KEY` trong `.env` → `docker compose up -d agent-service`.
5. Kiểm tra: `curl -X POST http://localhost:20128/v1/messages -H "Authorization: Bearer $ROUTER_API_KEY" -H "anthropic-version: 2023-06-01" -H "content-type: application/json" -d '{"model":"<model>","max_tokens":50,"messages":[{"role":"user","content":"ping"}]}'`.

### 8.3 Đổi model khi test

- Model đặt theo tên 9router: `provider/model` (vd `cc/claude-...`) hoặc tên combo.
- Admin chọn model mặc định (`config/agent.json`) hoặc theo từng template (`template.agent.model`); dropdown lấy từ `/api/admin/llm-models` (proxy `/v1/models` của 9router).
- Mỗi generation ghi `agentModel` để so sánh.

---

## 9. Đa model video

- Interface chung `VideoProvider` trong `packages/providers`:

```ts
export interface VideoProvider {
  generateClip(input: {
    model: string;
    prompt: string;                                     // master prompt từ agent
    referenceImages: { id: string; mime: string; data: Buffer }[];
    durationSec: number;
    aspectRatio: '9:16' | '16:9';
  }): Promise<{ data: Buffer; mime: string; durationSec: number }>;
}
```

- Adapter dự kiến:
  - **Gemini Omni** — `gemini-omni-1.1-flash-preview` (Vertex AI / Gemini API, reference-to-video, 3–10s nguyên giây, 9:16). Tham khảo `Atelixx-UGC-Video-Tool/apps/worker/src/providers/vertex-agent-video.ts`.
  - **Higgsfield Wan 3** — reference-to-video (`…/reference-to-video`), 2–30s nguyên giây, ảnh tham chiếu qua `image_urls`. Tham khảo `higgsfield-video.ts`.
- Chọn model: `template.video.provider/model/params`; Admin đổi trong `template.json` để test. Mỗi generation log provider + model.

---

## 10. Web

| Màn | Nội dung |
|---|---|
| `/` | Danh sách **template** (card: cover, tên, mô tả) để chọn; danh sách video đã tạo (project) mở xem lại |
| `/project/[id]` | Dạng chat: form theo `inputSchema` (ô text + upload ảnh theo slot, xem trước ảnh); ô chat gõ thêm vài dòng (không bắt buộc); nút "Gửi". Sau khi gửi: bubble input → dòng trạng thái (đang viết prompt / đang tạo video) → thẻ video (player 9:16 + Tải). Xong → khoá ô chat, hiện "Đã tạo xong — tạo video mới để tiếp tục" |
| `/admin` | **Template**: list + tạo mới + form sửa (thông tin hiển thị, inputSchema, video provider/model/params) + editor `instructions.md`/skill/rule (có backup). **Agent**: chọn model LLM (dropdown từ 9router) + link mở dashboard 9router. **Log**: bảng `generations` (prompt, model video, model LLM, ảnh tham chiếu, thời gian, chi phí, video) có filter |

- M1 chưa có đăng nhập; `/admin` mở nội bộ.
- SSE cho tiến trình; tải lại trang: `GET /api/projects/:id` + SSE `Last-Event-ID`.

---

## 11. Env & docker compose

### 11.1 `.env.example`

```
# chung
MONGO_URL=mongodb://ugc:ugc@mongo:27017/ugc?authSource=admin
MONGO_ROOT_USER=ugc
MONGO_ROOT_PASSWORD=ugc
REDIS_URL=redis://redis:6379
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_ROOT_USER=
MINIO_ROOT_PASSWORD=
MINIO_BUCKET=media

# api
API_PORT=4000
SERVICE_TOKEN=
DEFAULT_CREDIT_BALANCE=100000
VIDEO_PRICING={"gemini:gemini-omni-1.1-flash-preview":{"perSec":100}}
RATE_VIDEO_CONCURRENCY=1
RATE_VIDEO_PER_MIN=10
MAX_PROMPT_CHARS=4000
MAX_REF_IMAGES=6
GEMINI_API_KEY=                 # hoặc Vertex credentials
HIGGSFIELD_API_KEY=
HIGGSFIELD_SECRET=
ROUTER_INTERNAL_URL=http://llm-router:20128

# agent-service
WORKER_CONCURRENCY=1
ROUTER_BASE_URL=http://llm-router:20128
ROUTER_API_KEY=                 # tạo trên dashboard 9router
AGENT_MODEL=                    # fallback, tên model/combo trên 9router
API_INTERNAL_URL=http://api:4000
CLAUDE_CONFIG_DIR=/claude-config
WORK_SPACE_DIR=/workspace

# llm-router (9router)
ROUTER_JWT_SECRET=
ROUTER_INITIAL_PASSWORD=
ROUTER_API_KEY_SECRET=
ROUTER_MACHINE_ID_SALT=
```

- **Key model video chỉ ở `api`**; agent-service chỉ có `ROUTER_*`, `API_INTERNAL_URL`, `SERVICE_TOKEN`, `REDIS_URL`, `MONGO_URL`.
- Nên tách env theo service (`env/api.env`, `env/agent.env`, …) hoặc khai báo `environment:` riêng để agent không nhận key model video.

### 11.2 `docker/docker-compose.yml` (rút gọn)

```yaml
services:
  mongo:
    image: mongo:7
    restart: unless-stopped
    environment:
      MONGO_INITDB_ROOT_USERNAME: ${MONGO_ROOT_USER}
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_ROOT_PASSWORD}
    ports: ["27017:27017"]                 # chỉ mở khi dev cần xem bằng Compass
    volumes: [ "mongo_data:/data/db" ]
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping').ok"]
      interval: 10s
      retries: 10

  redis:
    image: redis:7
    healthcheck: { test: ["CMD", "redis-cli", "ping"], interval: 10s, retries: 10 }

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment: { MINIO_ROOT_USER: ${MINIO_ROOT_USER}, MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD} }
    ports: ["9000:9000", "9001:9001"]
    volumes: [ "minio_data:/data" ]
    healthcheck: { test: ["CMD", "mc", "ready", "local"], interval: 10s, retries: 10 }

  minio-init:
    image: minio/mc
    depends_on: { minio: { condition: service_healthy } }
    entrypoint: /bin/sh -c "mc alias set local http://minio:9000 $$MINIO_ROOT_USER $$MINIO_ROOT_PASSWORD && mc mb -p local/media || true"
    environment: { MINIO_ROOT_USER: ${MINIO_ROOT_USER}, MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD} }

  llm-router:
    image: decolua/9router:latest
    restart: unless-stopped
    ports: ["20128:20128"]
    volumes: [ "router_data:/app/data" ]
    environment:
      DATA_DIR: /app/data
      PORT: "20128"
      HOSTNAME: 0.0.0.0
      JWT_SECRET: ${ROUTER_JWT_SECRET}
      INITIAL_PASSWORD: ${ROUTER_INITIAL_PASSWORD}
      API_KEY_SECRET: ${ROUTER_API_KEY_SECRET}
      MACHINE_ID_SALT: ${ROUTER_MACHINE_ID_SALT}
      REQUIRE_API_KEY: "true"

  api:
    build: { context: .., dockerfile: docker/Dockerfile.api }
    env_file: ../env/api.env
    ports: ["4000:4000"]
    volumes: [ "../source/apps/agent-service/work_space:/workspace:rw" ]
    depends_on:
      mongo: { condition: service_healthy }
      redis: { condition: service_healthy }
      minio-init: { condition: service_completed_successfully }

  agent-service:
    build: { context: .., dockerfile: docker/Dockerfile.agent }
    env_file: ../env/agent.env
    volumes:
      - "../source/apps/agent-service/work_space:/workspace:ro"
      - "claude_config:/claude-config"
    depends_on:
      api: { condition: service_started }
      llm-router: { condition: service_started }
      redis: { condition: service_healthy }
      mongo: { condition: service_healthy }

  web:
    build: { context: .., dockerfile: docker/Dockerfile.web }
    environment: [ "API_URL=http://api:4000", "NEXT_PUBLIC_API_URL=http://localhost:4000" ]
    ports: ["3000:3000"]
    depends_on: [api]

volumes: { mongo_data: {}, minio_data: {}, router_data: {}, claude_config: {} }
```

- Chạy: `docker compose -f docker/docker-compose.yml up -d --build` → setup 9router lần đầu (mục 8.2) → `docker compose ps` thấy đủ service.
- `api` gọi `ensureIndexes()` + seed credit account khi khởi động.

---

## 12. Công việc cần làm (work breakdown)

| ID | Công việc | Đầu ra | Ước lượng | Ưu tiên |
|---|---|---|---|---|
| **T0** | Nhận từ anh Thiện: template #1 (`template.json`, `instructions.md`, skill/rule, ảnh tham chiếu mẫu, video mẫu đạt/lỗi); key model video (Gemini/Higgsfield); tài khoản provider LLM để gắn vào 9router. Khởi tạo monorepo + `packages/core` (schema, contract job/event/DTO) | Repo + contract + `.env` + đầu vào template | 2h (16/12 tối) | P0 |
| **T1** | Hạ tầng: compose (mongo, redis, minio, minio-init, **llm-router**, api, agent-service, web); `packages/db` (Mongo client, collections, repositories, `ensureIndexes`, seed); MinIO/Redis clients, event helper; Dockerfile 3 app; setup 9router + test `/v1/messages` | `docker compose up -d --build` lên đủ nền; curl 9router trả lời | 3h (17/12 sáng) | P0 |
| **T2** | `api` cho khách: `GET /api/templates`, projects, `POST submit` (multipart → MinIO), lock project, enqueue `agent.run`, `run_events` + SSE gateway, video endpoint | curl tạo project + submit → job vào queue; SSE nhận event | 3h (17/12 sáng–trưa) | P0 |
| **T3** | `agent-service`: consume queue, SDK wrapper qua 9router (`ANTHROPIC_BASE_URL` không `/v1`, `ANTHROPIC_AUTH_TOKEN`, model từ template/config), MCP tool `get_project_context`, system prompt, lưu message + event; `work_space` mẫu (template #1, skill, rule, `config/agent.json`) | Agent chạy hết 1 lượt qua 9router, gọi được tool context | 3h (17/12 trưa) | P0 |
| **T4** | `api` internal + media: context API, `POST/GET /internal/media/jobs`; credit atomic (reserve/deduct/refund + ledger); rate limit; media worker gọi **1 model video** (adapter Omni + Higgsfield) → MinIO → `generations.output`; Admin API (template files + backup, agent-config, llm-models proxy, video-models, generations) | Gọi internal API với prompt test → ra video trong MinIO, log + credit đúng | 4h (17/12 chiều) | P0 |
| **T5** | Agent tool `generate_video` (POST + poll + phát status/artifact + lỗi 402/429/provider); nối luồng submit → agent → video → `run.completed` | Video đầu tiên trọn luồng qua HTTP | 2h (17/12 tối) | P0 |
| **T6** | `web`: `/` template + lịch sử; `/project/[id]` form inputSchema + upload + ô chat + trạng thái + thẻ video + tải + khoá; `/admin` template editor, agent model (dropdown 9router), video model, log generations | UI chạy được toàn luồng | 4h (18/12 sáng–trưa) | P0 |
| **T7** | Hoàn thiện: test 2 model video trên cùng template + 2 model LLM qua 9router → so sánh log; lỗi provider/hết credit/rate limit hiển thị trong chat; restart service; `docker compose down -v && up -d --build` từ máy sạch (kèm hướng dẫn setup 9router); demo | POC ổn định để demo | 3h (18/12 chiều) | P0/P1 |

**Thứ tự:** T0 → T1 → T2 → T3 → T4 → T5 → T6 → T7. Nếu trễ, cắt P1: model video thứ 2, dropdown model 9router (dùng ô nhập tay tên model).

---

## 13. Checklist nghiệm thu M1

- [ ] `docker compose up -d` lên đủ: mongo, redis, minio, minio-init, llm-router, api, agent-service, web.
- [ ] 9router: đăng nhập dashboard, có API key, agent-service gọi LLM qua `http://llm-router:20128` thành công.
- [ ] Trang chủ hiện danh sách **template bắt buộc** phải chọn; không có luồng nào không qua template.
- [ ] Chọn template → điền text + upload ảnh theo `inputSchema` → gõ thêm vài dòng hoặc gửi luôn → thấy trạng thái → **video xuất hiện trong chat**, xem/tải được (1 lần gọi model video).
- [ ] Sau khi có video, ô chat khoá — không sửa trong luồng cũ; tạo project mới thì làm video mới.
- [ ] Mỗi lần gen có document `generations`: master prompt, provider + model video, model LLM, ảnh tham chiếu, template + version, chi phí, thời gian, video; Admin xem được.
- [ ] Admin sửa `instructions.md` / `template.json` → lưu có backup → lần gen sau áp dụng; `template.json` sai thì không cho lưu.
- [ ] Admin đổi model LLM (9router) / model video → lần gen sau dùng model mới, log ghi đúng.
- [ ] Hỗ trợ ít nhất 2 model video qua adapter (Gemini Omni + Higgsfield Wan 3).
- [ ] **Credit**: mỗi lần gen có `reserve` + `deduct` trong `credit_ledger`; số dư thấp → báo hết credit, không gọi model video; lỗi model → `refund`.
- [ ] **Rate limit**: vượt hạn mức/đồng thời → xếp hàng hoặc `429` rõ ràng; agent gọi `generate_video` lần 2 trong cùng run bị chặn.
- [ ] Agent container không chứa key model video; agent chỉ gọi `api` qua internal API.

---

## 14. Rủi ro kỹ thuật & xử lý

| Rủi ro | Cách xử lý |
|---|---|
| 9router dịch `/v1/messages` chưa hoàn hảo với Agent SDK (tool use, streaming) | T1 test sớm 1 lượt có gọi MCP tool qua 9router; nếu lỗi → tạm trỏ `ANTHROPIC_BASE_URL` thẳng Anthropic cho M1, giữ nguyên code |
| 9router không gửi SSE ping khi upstream im lâu (issue #3409) → SDK/Claude Code có thể báo chờ lâu/timeout | Prompt gọn, `maxTurns` thấp; theo dõi log; nếu timeout thì tăng timeout phía SDK hoặc đổi model nhanh hơn |
| Sai `ANTHROPIC_BASE_URL` (thêm `/v1` → `/v1/v1/messages` 404) | Cố định `http://llm-router:20128` không có `/v1`; dùng `ANTHROPIC_AUTH_TOKEN` (Bearer) |
| `decolua/9router:latest` thay đổi gây lỗi | Pin tag cụ thể sau khi test ổn; volume `router_data` giữ cấu hình |
| Mongo không có transaction ở standalone | Dùng update atomic 1 document + compensate; unique index chặn trùng; cần transaction thì bật replica set 1 node |
| Model video giới hạn thời lượng/tỷ lệ/ảnh tham chiếu khác nhau | Validate `template.video.params` theo năng lực adapter (`/api/admin/video-models`) |
| Agent không gọi `generate_video` hoặc gọi nhiều lần | System prompt + unique index `generations.runId` + `maxTurns` |
| Chất lượng video kém | Sửa ở template/instructions trên Admin (không sửa code); log prompt + model để so sánh |
| Provider video chậm/fail/timeout | Timeout + retry 1 lần + hoàn credit; event lỗi trong chat |
| Ảnh tham chiếu quá lớn/sai định dạng | Validate khi submit; resize/convert theo provider (tham khảo `modelCopy` repo cũ) |
| Agent SDK đổi field/API theo version | Gói trong `agent-service/src/sdk.ts`; ghi lại option đã kiểm chứng |
| Hết thời gian | Bám P0; cắt P1 theo mục 12 |
