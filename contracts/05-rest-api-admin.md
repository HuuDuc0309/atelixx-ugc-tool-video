# 05 — REST API cho Admin

- Prefix `/api/admin`. M1 chưa auth (chạy nội bộ); để sẵn middleware `requireAdmin` no-op để M3+ thêm auth.
- Mọi thao tác ghi file trong `work_space/` đều: kiểm tra path an toàn → backup bản cũ vào `.versions/<ISO-ts>/<path>` → ghi `workspace_versions` → ghi file mới.

## Template

### `GET /api/admin/templates`
- 200: `{ templates: (Template & { version: string; valid: boolean; errors: string[] })[] }` — đọc mọi thư mục trong `templates/`, kể cả template lỗi (valid=false) để Admin sửa.

### `POST /api/admin/templates`
- Body: `{ slug: string; name: string; copyFrom?: string }` → tạo thư mục mới từ template mẫu (hoặc copy từ `copyFrom`).
- 201: `{ template: Template }` · 409 nếu slug đã có.

### `GET /api/admin/templates/:slug/files`
- 200: `{ files: { path: string; size: number; updatedAt: string }[] }` (path tương đối trong thư mục template).

### `GET /api/admin/files?path=<relative>`
- Đọc 1 file bất kỳ trong `work_space/` (template, skill, rule, config).
- 200: `{ path, content: string, updatedAt }` (text) · ảnh/video trả binary (v4: video hỗ trợ `Range`).

### `PUT /api/admin/files?path=<relative>`
- Body: `{ content: string }` (text) — hoặc multipart `file` cho ảnh cover **và video preview** (v4: `templates/<slug>/preview.mp4|webm`, mime `video/mp4` | `video/webm` phải khớp đuôi, ≤ 50 MB; ảnh vẫn ≤ 10 MB). Sau khi tải lên, Admin lưu `template.json` với `preview: "preview.mp4"`.
- Nếu path là `templates/*/template.json` → validate `TemplateSchema` + refine → lỗi `422 TEMPLATE_INVALID` với `errors[]`, **không ghi**.
- Nếu path là `config/agent.json` → validate `AgentConfigSchema`.
- 200: `{ path, updatedAt, backupPath }`.

### `DELETE /api/admin/files?path=<relative>`
- Tệp: chỉ cho skill/rule/cover/preview; có backup trước khi xoá. Không cho xoá `template.json`, `instructions.md`, `config/agent.json`.
- Thư mục (T-905): chỉ thư mục **rỗng**, nằm dưới root được phép; không xoá `templates/`, `rules/`, `config/`, `.claude/`, `templates/<slug>`, `.claude/skills/<name>`. 200 `{ path, backupPath: '' }`.

### `POST /api/admin/files/mkdir` (T-905)
- Body: `{ path: string }` → tạo thư mục (kể cả thư mục cha) dưới `templates/ rules/ config/ .claude/`.
- 201 `{ path }` · 400 nếu path không an toàn / đã tồn tại.

### `POST /api/admin/files/rename` (T-905)
- Body: `{ path: string; newPath: string }` → đổi tên tệp **hoặc** thư mục (cùng hoặc khác thư mục cha).
- Tệp được backup trước khi đổi tên. Không đổi tên `template.json`, `instructions.md`, `config/agent.json`, hay thư mục `templates/<slug>`.
- 200 `{ path, newPath }` · 400 path không an toàn/đích đã tồn tại/tệp bắt buộc · 404 không có nguồn.

### `GET /api/admin/files/tree`
- 200: `{ tree: { path: string; type: 'file' | 'dir' }[] }` (bỏ `.versions/`).

### `GET /api/admin/files/history?path=<relative>`
- 200: `{ versions: { backupPath: string; createdAt: string }[] }`.

### `POST /api/admin/files/restore`
- Body: `{ path: string; backupPath: string }` → khôi phục (cũng backup bản hiện tại trước).

## Model

### `GET /api/admin/llm-models`
- Proxy `GET ${ROUTER_INTERNAL_URL}/v1/models` (Bearer `ROUTER_API_KEY`).
- 200: `{ models: { id: string; ownedBy?: string }[] }` · 502 `PROVIDER_ERROR` nếu router lỗi.

### `GET /api/admin/video-models`
- 200: `{ models: { provider: 'gemini' | 'higgsfield'; model: string; label: string; durations: number[] | { min: number; max: number }; aspectRatios: string[]; maxRefImages: number; configured: boolean }[] }` — `configured` = đã có key.

## Log

### `GET /api/admin/generations?templateSlug=&model=&agentModel=&status=&limit=50&cursor=`
- 200: `{ items: GenerationLogDto[], nextCursor }`
```ts
type GenerationLogDto = {
  id: string; projectId: string; templateSlug: string; templateVersion: string | null;
  provider: string; model: string; agentModel: string | null;
  masterPrompt: string; referenceImages: { id: string; slot: string; url: string }[];
  params: { durationSec: number; aspectRatio: string; resolution?: string };
  status: string; error: { code: string; message: string } | null;
  estimatedCost: number; actualCost: number | null;
  providerCost?: { amount: number; currency: 'USD' } | null;   // v3, USD, để đối soát
  videoUrl: string | null; createdAt: string; durationMs: number | null;
};
```
- **v5 (T-911):** generation của lượt chạy thử có `stub: true`, `estimatedCost = 0`, `actualCost = 0`, không có ledger credit. (`GenerationLogDto` giữ nguyên shape; `stub` nằm trong `DebugRunStatusDto` và document Mongo.)

### `GET /api/admin/generations/:id`
- 200: `GenerationLogDto` + `inputValues`, `note`, `messages`.

## Debug E2E (v5, T-911)

Màn `/debug` của admin chạy **đúng luồng khách** (project → submit → `agent.run` → tool → `media.video` → video) và xem được agent đang làm gì. Chỉ admin; route công khai không có gì tương ứng.

### `POST /api/admin/debug/runs`
- Body: `{ templateSlug, inputValues, note?, stub }` (`stub` mặc định `true`).
- Tạo project `debug: true` (note có tiền tố `[debug-run]`), **copy ảnh mẫu** từ thư mục template (mỗi `imageSlot` có `min > 0` lấy file `<key>.(jpg|png|webp)` đầu tiên; thiếu → `400`), rồi submit như khách. `stub: true` → `projects.stub = true`, generation dùng fake provider, **không trừ credit**.
- 201: `{ projectId, runId }` · 400 `INVALID_PARAMS` (thiếu ảnh mẫu/input sai).

### `GET /api/admin/debug/runs/:runId`
- 200 `DebugRunStatusDto`:
```ts
{
  projectId; runId; projectStatus; runStatus; error;
  videoUrl;   // /api/admin/debug/runs/:id/video khi succeeded (route công khai 404 project debug)
  generation: { id; status; stub; provider; model; estimatedCost; actualCost;
                providerCost; videoUrl; error } | null;
}
```
- 404 nếu run/project không phải debug.

### `GET /api/admin/debug/runs/:runId/video`
- 200/206 video/mp4 (HTTP `Range`) — stream object video của lượt debug từ MinIO. 404 khi chưa succeeded.

### `GET /api/admin/debug/runs/:runId/events`
- 200 `{ events: DebugEventDto[] }` (theo `seq`). `DebugEventDto = { id, projectId, runId, seq, kind, name, input, output, createdAt }`, `kind ∈ prompt|assistant|tool_call|tool_result|file|step|error`; `input`/`output` là JSON string đã cắt ≤ 4 KB.

### `GET /api/admin/debug/runs/:runId/stream` — SSE
- Replay timeline đã lưu rồi stream realtime (`debug:<runId>`). Mỗi frame: `event: debug`, `id: <seq>`.

## Credit (M1 tối giản)

### `POST /api/admin/credit/adjust`
- Body: `{ accountId: 'default'; amount: number; note: string }` → `$inc` + ledger (type `refund` nếu dương, `deduct` nếu âm).
- 200: `{ balance }`.
