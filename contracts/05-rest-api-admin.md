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
- 200: `{ path, content: string, updatedAt }` (text) · ảnh trả binary.

### `PUT /api/admin/files?path=<relative>`
- Body: `{ content: string }` (text) — hoặc multipart `file` cho ảnh cover.
- Nếu path là `templates/*/template.json` → validate `TemplateSchema` + refine → lỗi `422 TEMPLATE_INVALID` với `errors[]`, **không ghi**.
- Nếu path là `config/agent.json` → validate `AgentConfigSchema`.
- 200: `{ path, updatedAt, backupPath }`.

### `DELETE /api/admin/files?path=<relative>`
- Chỉ cho skill/rule/cover; có backup trước khi xoá. Không cho xoá `template.json`, `instructions.md`, `config/agent.json`.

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
  params: { durationSec: number; aspectRatio: string };
  status: string; error: { code: string; message: string } | null;
  estimatedCost: number; actualCost: number | null;
  videoUrl: string | null; createdAt: string; durationMs: number | null;
};
```

### `GET /api/admin/generations/:id`
- 200: `GenerationLogDto` + `inputValues`, `note`, `messages`.

## Credit (M1 tối giản)

### `POST /api/admin/credit/adjust`
- Body: `{ accountId: 'default'; amount: number; note: string }` → `$inc` + ledger (type `refund` nếu dương, `deduct` nếu âm).
- 200: `{ balance }`.
