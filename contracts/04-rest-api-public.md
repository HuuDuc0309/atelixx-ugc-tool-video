# 04 — REST API cho màn khách

- Base: `http://localhost:4000` (env `NEXT_PUBLIC_API_URL` ở web). Prefix `/api`.
- JSON, UTF-8. Lỗi theo body chuẩn ở `00-glossary.md`.
- **v12 (T-933): cần đăng nhập Google.** Mọi route bên dưới **trừ** `GET /api/templates`, `/templates/:slug/cover`, `/templates/:slug/preview`, `/templates/:slug/slots/:slotKey/example` (v14) đòi cookie phiên web (`401 UNAUTHORIZED` khi thiếu/hết hạn) và chỉ thấy dữ liệu của **chính mình**: project của người khác hoặc project legacy (không có `userId`) → `404 NOT_FOUND` (không phải 403, để không lộ tồn tại); áp cho cả `GET /api/projects/:id/events` (SSE). Project tạo mới gắn `userId` + `creditAccountId` của người đăng nhập. Gọi từ trình duyệt với `credentials: 'include'` (`EventSource` với `withCredentials: true`).
- CORS: `credentials: true`, origin cụ thể = `WEB_ORIGIN` + `ADMIN_ORIGIN` + `FRONTEND_URL` + `ADMIN_FRONTEND_URL` (mặc định `http://localhost:3000`/`3001`), không dùng `*`.
- CSRF: POST/PUT/PATCH/DELETE tới `/api/*` phải có `Origin` (hoặc `Referer`) thuộc danh sách trên, sai → `403 FORBIDDEN`; cookie `SameSite=Lax`. Client không phải trình duyệt (không có `Origin`) vẫn qua được nhưng không có cookie nên bị 401.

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

### `GET /api/templates/:slug/slots/:slotKey/example` (v14, T-936)
- Ảnh ví dụ của một ô ảnh, đọc từ `work_space`. Công khai như cover. **Chỉ** phục vụ đúng file khai ở `imageSlots[].example` của ô đó (request chỉ chọn ô, không truyền tên file). `Content-Type` theo đuôi, kèm `X-Content-Type-Options: nosniff`, cache như cover.
- 404 nếu template/ô không tồn tại, ô không có ảnh ví dụ hoặc file không còn.
- URL trong `PublicTemplateDto.inputSchema.imageSlots[].exampleUrl` có `?v=<mtime-size>` để đổi ảnh là thấy ngay.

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
- 200: `{ accountId: string, balance: number }` — v12: ví riêng của người đăng nhập (`user:<id>`); `default` chỉ khi `AUTH_REQUIRED=false`. Web lấy số này qua `/api/auth/me` (hiển thị nhỏ ở góc).

## Đăng nhập Google (v12, T-933)

Web và admin dùng chung các route sau (prefix `/api/auth`, không cần phiên, có rate limit **20 lần/phút/IP** cho 2 route Google). `app` ∈ `web | admin` (giá trị khác → `400 INVALID_PARAMS`; bỏ trống = `web`). Cookie phiên khác tên theo app: `ugc_sid` (web) / `ugc_admin_sid` (admin) — localhost dùng chung cookie giữa các cổng nên hai app phải khác tên, và phiên lưu kèm `app` nên cookie web không dùng được cho admin.

### `GET /api/auth/google?app=web|admin&returnTo=/duong-dan`
- 302 sang Google. Tạo `state`, `nonce`, PKCE verifier (S256) ngẫu nhiên 256-bit; lưu vào cookie `ugc_oauth` **ký HMAC**, `HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600` (gắn với đúng trình duyệt này → chống login CSRF). Scope `openid email profile`.
- `returnTo` chỉ chấp nhận đường dẫn nội bộ (`safeReturnTo` trong core): bắt đầu bằng đúng 1 `/`, không `//`, không `\`, không scheme, không `..`, không ký tự điều khiển/khoảng trắng, ≤ 512 ký tự; còn lại → `/`.
- Chưa cấu hình `GOOGLE_*` → 302 về `<frontend>/login?error=unavailable`.

### `GET /api/auth/google/callback?code=&state=`
- Kiểm cookie `ugc_oauth` (chữ ký, ≤ 10 phút) và `state` khớp (so sánh hằng thời gian); đổi `code` (+ `code_verifier`) lấy token; **xác minh `id_token`** bằng `jose` với JWKS của Google: chữ ký RS256 (chặn `alg=none`/HS256), `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}, `aud` = `GOOGLE_CLIENT_ID`, `exp`/`iat`, `nonce` khớp, `email_verified = true`.
- `app=admin`: email phải ∈ `ADMIN_EMAILS` (không phân biệt hoa thường, khớp nguyên địa chỉ) **trước khi** tạo bất cứ thứ gì; sai → 302 `<ADMIN_FRONTEND_URL>/login?error=forbidden`, không tạo user/ví/phiên.
- Thành công: upsert user theo `googleSub` (user mới ⇒ tạo ví `user:<id>` với `NEW_USER_CREDIT`, đúng một lần kể cả hai callback đồng thời), tạo phiên, `Set-Cookie` phiên (`HttpOnly; SameSite=Lax; Path=/; Max-Age=SESSION_TTL_DAYS`, `Secure` + tiền tố `__Host-` khi `COOKIE_SECURE`), xoá cookie `ugc_oauth`, 302 về `<FRONTEND_URL|ADMIN_FRONTEND_URL><returnTo>`.
- Mọi lỗi khác: 302 `<frontend>/login?error=<code>` với `code` ∈ `denied` (người dùng bấm huỷ) · `failed` (state/code/token/xác minh sai — chi tiết chỉ ở log) · `forbidden` · `unavailable` · `busy` (rate limit). Không lộ token/code/cookie trong URL, body hay log.

### `GET /api/auth/me?app=web|admin`
- 200: `{ user: { id, email, name, picture: string | null, role: 'user' | 'admin' }, credit: { accountId, balance } | null }` (`Cache-Control: no-store`) · 401 `UNAUTHORIZED` khi không có phiên hợp lệ. `role` tính lại từ `ADMIN_EMAILS` mỗi lần gọi.

### `POST /api/auth/logout?app=web|admin`
- Xoá phiên trong DB và `Set-Cookie` hết hạn. 200 `{ ok: true }` (kể cả khi chưa đăng nhập). Chỉ đăng xuất app được chỉ định.
