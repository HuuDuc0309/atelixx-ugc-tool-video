# 04 — REST API cho màn khách

- Base: `http://localhost:4000` (env `NEXT_PUBLIC_API_URL` ở web). Prefix `/api`.
- JSON, UTF-8. Lỗi theo body chuẩn ở `00-glossary.md`. M1 chưa có auth.
- CORS: cho phép origin `WEB_ORIGIN` (mặc định `http://localhost:3000`).

## DTO

```ts
type ProjectDto = {
  id: string; title: string; templateSlug: string;
  status: 'draft' | 'running' | 'completed' | 'failed';
  inputValues: Record<string, string>; note: string;
  referenceImages: { id: string; slot: string; url: string }[];   // url = /api/projects/:id/images/:imageId
  createdAt: string; updatedAt: string; completedAt: string | null;
};

type MessageDto = { id: string; role: 'user' | 'assistant' | 'system'; text: string; createdAt: string };

type RunDto = {
  id: string; status: 'queued' | 'running' | 'completed' | 'failed';
  error: { code: string; message: string } | null;
  createdAt: string; finishedAt: string | null;
};

type VideoResultDto = {
  generationId: string; status: 'queued' | 'running' | 'succeeded' | 'failed';
  videoUrl: string | null;                       // /api/projects/:id/video khi succeeded
  durationSec: number | null;
  error: { code: string; message: string } | null;
};

type ProjectSummaryDto = Pick<ProjectDto, 'id' | 'title' | 'templateSlug' | 'status' | 'createdAt'> & { thumbnailUrl: string | null };
```

## Endpoints

### `GET /api/templates`
- 200: `{ templates: PublicTemplateDto[] }` (chỉ `enabled: true`, sắp theo `order`, `name`).

### `GET /api/templates/:slug/cover`
- 200: file ảnh · 404 nếu không có.

### `GET /api/templates/:slug/preview` (v4)
- Video mẫu (`template.preview`, `video/mp4` | `video/webm`) đọc từ `work_space`. Hỗ trợ **một** `Range: bytes=…` → 206 + `Content-Range`; luôn có `Accept-Ranges: bytes`. Range không hợp lệ → 416.
- 404 nếu template không có `preview`, file không còn, hoặc template không tồn tại. Web chỉ gọi khi `previewUrl != null`, và tải **lười** (khi hover / mở modal).

### `POST /api/projects`
- Body: `{ templateSlug: string }`
- 201: `{ project: ProjectDto }` (status `draft`) · 404 `NOT_FOUND` nếu template không tồn tại/disabled.
- **v5 (T-911):** route này **bỏ qua** field `debug`/`stub` trong body — khách không thể tạo project debug hay bật stub.

### `GET /api/projects?limit=20&cursor=<createdAt ISO>`
- 200: `{ projects: ProjectSummaryDto[], nextCursor: string | null }` (mới nhất trước).
- **v5 (T-911):** chỉ project `debug: false` — project chạy thử của admin không bao giờ hiện ở lịch sử khách.

### `GET /api/projects/:id`
- **v5 (T-911):** project debug → `404 NOT_FOUND` (id chỉ dùng trong admin).
- 200:
```ts
{
  project: ProjectDto;
  template: PublicTemplateDto;
  messages: MessageDto[];
  run: RunDto | null;
  result: VideoResultDto | null;
  lastEventSeq: number;            // để client mở SSE với Last-Event-ID
}
```

### `POST /api/projects/:id/submit` — `multipart/form-data`
- Parts:
  - `inputValues`: JSON string `Record<string,string>`
  - `note`: string (tuỳ chọn, ≤ `MAX_NOTE_CHARS`)
  - `images[<slotKey>]`: file (lặp lại cho nhiều ảnh cùng slot)
- Validate theo `template.inputSchema`: field `required`, `maxLength`, **ô `select` (v7): bắt buộc chọn khi `required`, giá trị phải thuộc `options`**, số ảnh mỗi slot trong `[min,max]` (template không có ô ảnh thì submit 0 ảnh), mime, size, và tổng ảnh khách + ảnh cố định của template ≤ giới hạn ảnh của model (v7).
- Thứ tự xử lý: validate → upload ảnh MinIO → `$push referenceImages` + set `inputValues`, `note`, `templateVersion` → **lock** (`draft→running`) → insert message `user` (nội dung = note, bỏ qua nếu rỗng) → insert run `queued` → enqueue `agent.run` → event `run.started`.
- 202: `{ runId: string }`
- Lỗi: 400 `INVALID_PARAMS` (kèm `message` chỉ rõ trường/slot), 404, 409 `PROJECT_LOCKED`.
- **v5 (T-911):** part `stub` bị từ chối `400` ở route công khai; `stub` chỉ dùng ở route admin debug.

### `GET /api/projects/:id/events` — SSE
- Xem `08-events-sse.md`.

### `GET /api/projects/:id/video`
- 200/206 video/mp4 (hỗ trợ `Range`) · 404 nếu chưa có (kể cả project debug — v5).

### `GET /api/projects/:id/images/:imageId`
- 200 ảnh · 404 (kể cả project debug — v5).

### `GET /api/credit`
- 200: `{ accountId: 'default', balance: number }` (hiển thị nhỏ ở góc, M1).
