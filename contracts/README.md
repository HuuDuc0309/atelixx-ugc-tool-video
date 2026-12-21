# Contracts — M1 (CONTRACT_VERSION = 7)

Bộ hợp đồng để nhiều agent code **song song** không lệch nhau. Code thật của các schema/type ở đây sẽ nằm trong `source/packages/core` (task **T-002**), và phải khớp 1-1 với tài liệu này.

## Danh sách

| File | Nội dung | Ai dùng |
|---|---|---|
| `00-glossary.md` | Thuật ngữ, enum, hằng số, mã lỗi | tất cả |
| `01-template.md` | Schema `template.json`, cấu trúc `work_space/` | api, agent, web |
| `02-data-model.md` | MongoDB collections, field, index, thao tác atomic | api, agent, db |
| `03-storage.md` | MinIO bucket + key convention | api |
| `04-rest-api-public.md` | REST cho màn khách | api, web |
| `05-rest-api-admin.md` | REST cho Admin | api, web |
| `06-internal-api.md` | API nội bộ agent-service → api | api, agent |
| `07-queue-jobs.md` | BullMQ queues + job payload | api, agent |
| `08-events-sse.md` | Event envelope, loại event, SSE | api, agent, web |
| `09-agent-mcp-tools.md` | Agent SDK options + MCP tools + system prompt rules | agent |
| `10-video-provider.md` | Interface `VideoProvider`, adapters, giới hạn model | api (media) |
| `11-env-and-compose.md` | Biến môi trường theo service, compose, port | infra, tất cả |
| `12-repo-layout.md` | Cấu trúc repo, ownership, import rules | tất cả |
| `13-ui-ux.md` | UI/UX: tối giản, màu, font, bố cục, component | web |

## Quy tắc

- **Đóng băng** sau khi T-002 xong. Task thường **không được** sửa `contracts/` hay `packages/core`.
- Cần đổi contract → tạo file `tasks/T-9xx-contract-change-<tên>.md` (type `contract-change`), mô tả: thay đổi gì, vì sao, task nào bị ảnh hưởng. Đức duyệt → sửa contract + `packages/core` → tăng `CONTRACT_VERSION` → ghi vào **Changelog** bên dưới → báo các task liên quan.
- Thêm field **optional** mới (không phá tương thích) vẫn phải qua contract-change nhưng không cần tăng major.
- Tên field: `camelCase`. Thời gian: ISO 8601 string trong API/event; `Date` trong Mongo.
- Mọi ID: string UUID v4 (`crypto.randomUUID()`), trừ `slug` template và `_id` của `settings`/`counters`/`credit_accounts`.

## Changelog

| Version | Ngày | Thay đổi |
|---|---|---|
| 1 | 17/12/2026 | Khởi tạo bộ contract M1 (template-first, MongoDB, 9router, 1-shot video) |
| 1 | 17/12/2026 | Thêm `13-ui-ux.md` (convention UI, không đổi schema) |
| 1 | 17/12/2026 | T-902: model id Gemini `gemini-omni-1.1-flash-preview` (không tồn tại) → `gemini-omni-1.1-flash`; không đổi schema |
| 1 | 17/12/2026 | T-905: admin files thêm `POST /files/mkdir`, `POST /files/rename`, `DELETE /files` cho thư mục rỗng; không đổi schema dữ liệu |
| 2 | 18/12/2026 | T-906: mở rộng capability/pricing/source metadata; thêm Happy Wan; thêm provider `sandbase` + MAGI-2 catalog-only do `model_unavailable` |
| 3 | 18/12/2026 | T-907: giá video động theo độ phân giải + dùng cost thật của provider. `template.video.resolution?` (Admin chọn, agent không chọn) → `generation.params.resolution?`; `VIDEO_PRICING` mỗi key `{perSec?, byResolution?}` (tương thích ngược); `VideoModelInfo.pricing.internal` thêm `byResolution`, formula `perSec(resolution) * durationSec`; `GenerateVideoInput.resolution?`, `GenerateVideoOutput.providerCost?`; `generation.providerCost?`; env api mới `CREDIT_PER_USD` (mặc định 1000); `actualCost > estimatedCost` vẫn giao video, chỉ trừ khoản đã reserve |
| 3 | 18/12/2026 | T-908: thay MAGI-2 catalog-only `sandbase` bằng adapter chạy thật `tein:magi-2`; provider id `sandbase` → `tein`; env api `TEIN_API_KEY`; ảnh tham chiếu gửi Tein bằng base64 data URI theo docs, không mở MinIO public (thay giá trị enum, không đổi shape schema) |
| 3 | 18/12/2026 | T-909: tách Admin thành service riêng `apps/admin` (`@ugc/admin`, port 3001, compose service `admin`, `Dockerfile.admin`, `env/admin.env.example`); `apps/web` chỉ còn màn khách (`/admin` → 404); api CORS allow-list = `WEB_ORIGIN` + `ADMIN_ORIGIN` (env api mới, optional); web/admin dùng bản sao code nhỏ, không import chéo; không đổi schema dữ liệu |
| 4 | 18/12/2026 | T-910: bố cục màn khách mới (rail trái, lưới card hover-preview, modal nhập thông tin, `/videos`; form rời khỏi `/project/[id]`). Template thêm `preview?` (file .mp4/.webm trong thư mục template); `PublicTemplateDto` thêm `previewUrl` + `previewDurationSec` (mặc định `null`, tương thích ngược); route công khai `GET /api/templates/:slug/preview` có HTTP Range; work_space cho phép đuôi `.mp4`/`.webm`; admin `PUT /api/admin/files` multipart nhận video preview (≤ 50 MB, thêm `MAX_PREVIEW_BYTES`, `ALLOWED_PREVIEW_MIME`, `ApiPaths.templatePreview`); `GET /api/admin/files` hỗ trợ Range |
| 5 | 18/12/2026 | T-911: admin debug E2E. Thêm cờ `debug` + `stub` trên `projects`/`generations` (collection mới `debug_events`, index `runId_1_seq_1_unique`; route công khai bỏ qua/lọc hết). `ProjectContextDto.project` thêm `debug`/`stub`. `POST /internal/events` thêm `type: 'debug'` (`DebugEventPayload`, `DebugEventKind`) + route nội bộ `GET /internal/projects/:id/debug-events`; channel Redis riêng `debug:<runId>`. `POST /internal/media/jobs` thêm `stub?`. `MediaVideoJobSchema` thêm `stub?` (tham khảo, worker quyết theo `generation.stub`). Admin API thêm `POST /api/admin/debug/runs`, `GET /api/admin/debug/runs/:runId[/events|/stream]` (DTO `CreateDebugRunReq/Res`, `DebugRunStatusDto`, `DebugEventDto`, `ListDebugEventsRes`). Worker dùng `FakeVideoProvider` cho generation stub, `actualCost = 0`, không reserve/deduct/refund credit. Route public submit từ chối part `stub`; `GET /api/projects*` ẩn project debug. Hằng số mới `DEBUG_FIELD_MAX_CHARS`, `PROJECT_DEBUG_NOTE` |
| 6 | 21/12/2026 | T-916: thêm route admin `DELETE /api/admin/templates/:slug` (body `{ confirmSlug }`; xoá thư mục template + `.versions` + `workspace_versions` của slug; 409 `PROJECT_LOCKED` khi còn project/run chạy; 200 `{ slug, removedFiles, removedBackups, sharedRefs }`). Thêm DTO `DeleteTemplateReq/Res`. `GET /api/projects/:id` khi template đã bị xoá vẫn 200 với `template` dựng từ title (không đổi shape). Chỉ thêm route nên không đổi `CONTRACT_VERSION` |
| 6 | 21/12/2026 | T-913: màn Chạy thử admin như màn khách + console đầy đủ kiểu Claude Code CLI. `DebugEventKind` thêm `thinking`, `session`, `usage`; `DebugEventPayload`/`DebugEventDto`/`debug_events` thêm `toolUseId` (ghép `tool_call`↔`tool_result`) + `isError` (mặc định `null`/`false`, tương thích event v5); `prompt.name` = `system`\|`user`; schema `DebugSessionInfo`/`DebugUsageInfo` cho `output` của `session`/`usage`. Trần: `DEBUG_FIELD_MAX_CHARS` 4 KB → 64 KB, thêm `DEBUG_RUN_MAX_CHARS` (2 000 000), `DEBUG_RUN_MAX_EVENTS` (1 500), `DEBUG_TRUNCATED_MARK` (`…[truncated]`); agent-service gửi event tuần tự và giữ ngân sách run; handler MCP không phát lại tool_call/tool_result (SDK stream là nguồn duy nhất), `media_job_status` chỉ khi đổi trạng thái. `POST /api/admin/debug/runs` nhận thêm multipart (`templateSlug`, `inputValues`, `note`, `stub`, `images[<slotKey>]`; slot bắt buộc thiếu upload → ảnh mẫu → 400 nêu tên ô); giữ nhánh JSON. SSE debug cho buffer 16 MB. Env agent-service tuỳ chọn `AGENT_DEBUG_THINKING` (chỉ lượt debug, mặc định tắt; chưa ghi vào `11-env-and-compose.md`). Run thật của khách không đổi |
| 7 | 21/12/2026 | T-917: nền tảng template cho bộ Grow Gold. **(1) Ảnh cố định:** `template.fixedReferences?: { key, file, label, role }[]` (ảnh jpg/png/webp nằm trong thư mục template, khách không thấy); agent thấy qua `ProjectContextDto.fixedReferences[]` (`id = fixed:<key>`, `label`, `role`, `mime`); `generate_video.referenceImageIds` / `CreateMediaJobReq.params.referenceImageIds` nhận id ảnh khách **và** `fixed:<key>`, **thứ tự mảng = Image 1..N gửi cho model** (cả 3 adapter giữ thứ tự), không trùng id; worker `media.video` đọc ảnh cố định từ work_space (`Workspace.readFixedReference`), thiếu file → `INVALID_PARAMS`; `imageSlots` được rỗng; `MAX_REF_IMAGES` 6 → 10 và tổng (ảnh khách + ảnh cố định) ≤ `effectiveMaxRefImages(model)` khi lưu template + submit + tạo job. **(2) Ô chọn:** `TextField.type: 'text' | 'select'` (mặc định `text`) + `options?: { value, label }[]` (2–12, `value` ≤ `maxLength`, không trùng); `validateSubmission` bắt buộc chọn / giá trị ∈ options (tham số thứ 3 `SubmissionLimits { fixedCount?, maxImages? }`). **(3) Giới hạn prompt theo model:** `MAX_PROMPT_CHARS` 4000 → 25 000 (trần toàn cục); api kiểm `effectivePromptMaxChars(model)` = `prompt.maxChars ?? 20 000` (`DEFAULT_MODEL_PROMPT_CHARS`), vượt → `400 INVALID_PARAMS` message nêu số ký tự để agent rút gọn (tool cho gọi lại tối đa 3 lần khi `INVALID_PARAMS`, chưa tạo job/chưa trừ credit); prompt là **một chuỗi** (agent tự nối "Negative prompt:"). **(4)** `ProjectContextDto` thêm `videoLimits { maxPromptChars, maxRefImages } | null`; user prompt thêm dòng `Hôm nay: YYYY-MM-DD (Asia/Ho_Chi_Minh)` (agent-service dựng), mục "Ảnh cố định" và dòng "Giới hạn". Tất cả field mới optional/có default → template + dữ liệu cũ chạy như trước. Biến env `MAX_PROMPT_CHARS`/`MAX_REF_IMAGES` trong `@ugc/shared` chưa nâng theo (không code nào đọc; xem task T-917 Ghi chú) |
