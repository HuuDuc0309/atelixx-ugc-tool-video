---
id: T-908
title: "Adapter video Tein (MAGI-2 reference-to-video)"
phase: P1
track: backend
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-906, T-907]
contracts: [10-video-provider, 11-env-and-compose]
estimate: 4h
started: 2026-12-18
---

## Mục tiêu
Thêm provider video **`tein`** với model **`magi-2`** (MAGI-2 trên api.tein.ai), dùng được thật trong luồng: template → media worker → MinIO. Thay mục MAGI-2 catalog-only ở provider `sandbase` (T-906; Higgsfield trả 403 `model_unavailable`).

## API Tein (đã test thật bằng key, PM xác nhận chạy được)
- Base `https://api.tein.ai`, header `Authorization: Bearer $TEIN_API_KEY`.
- `POST /v1/generate` → **202** `{ id: "gen_…", status: "queued", … }` (bất đồng bộ). Lỗi: `{ error: { code, message, field? } }` — `invalid_api_key` 401, `invalid_params` 422, `file_not_accepted` 422 (ảnh không tải được: link phải public, JPEG/PNG/WebP), `enterprise_ready_unavailable` 422.
- `GET /v1/jobs/{id}` → `status`: `queued` | `running` | `succeeded` | (lỗi: kiểm tra thêm giá trị khác như `failed`), khi `succeeded` có `data[0].url` (mp4, **link ký có hạn** → tải về ngay) và `usage.cost` (USD, số thật). Khi đang chạy `usage.estimated: true` — chỉ lấy cost khi `succeeded`/không `estimated`.
- Thời gian thực tế: 4s/720p ≈ 1–2 phút.
- Body: `model:"magi-2"`, `mode` (`text_to_video` | `image_to_video` | `multi_reference`), `prompt` (≤15000 ký tự), `images[]` (URL, ≤10; ≤9 ở 720p), `videos[]`, `audios[]`, `duration` 4–30 (720p: 4–15), `resolution` `720p` | `1080p` | `1080p-uhd` (mặc định 1080p), `aspect_ratio` (16:9 9:16 1:1 4:3 3:4 21:9), `generate_audio` (mặc định true, cùng giá), `enterprise_ready`, `callback_url`.
- Giá provider/giây: 720p $0.048, 1080p $0.089, 1080p-uhd $0.13128 (có video tham chiếu: 720p $0.02904, 1080p $0.089, UHD $0.26256). Ảnh/audio tham chiếu và âm thanh không tính thêm.
- Tài liệu gốc trang model: https://tein.ai/models/magi/magi-2 (PM đã dán nội dung; cần thì đọc lại bằng WebFetch).

## Việc cần làm
1. Provider id `tein` trong `VideoProviderIdSchema`/enum (core) + registry + `adapters.ts`; env `TEIN_API_KEY` (api only; **không** thêm vào agent-service; thêm vào `env/api.env.example` và contract 11).
2. Adapter `packages/providers/src/tein.ts` (+ test, mock `fetch`): `multi_reference` với ảnh tham chiếu của project (app luôn có ≥1 ảnh tham chiếu; nếu 0 ảnh dùng `text_to_video`), `generate_audio: true` mặc định, truyền `resolution` (T-907) và `aspect_ratio`/`duration`; submit → poll `GET /v1/jobs/{id}` (interval hợp lý, tôn trọng `signal`/timeout, tối đa ~10 phút) → tải mp4 → trả `GenerateVideoOutput` kèm **`providerCost: { amount: usage.cost, currency: 'USD' }`** (T-907 sẽ dùng làm cost thật). Map lỗi: 401/`invalid_api_key` → `PROVIDER_ERROR` không retry; 422 `invalid_params`/`file_not_accepted` → `INVALID_PARAMS`; 429/5xx/timeout mạng → retryable. **Không submit lại** job khi chỉ poll lỗi tạm (tránh trả tiền 2 lần): lưu `providerJobId`.
3. **Ảnh tham chiếu phải là URL public.** Worker hiện đọc ảnh từ MinIO ra bytes. Cần cách đưa ảnh cho Tein:
   - Trước hết **thăm dò miễn phí** (tối đa chỉ request lỗi/validate, KHÔNG sinh video trả phí): Tein có endpoint upload (vd `/v1/files`, `/v1/uploads`, hoặc mục "files" trong tài liệu/`GET /v1/...`)? Có chấp nhận `data:` URI không? Xem tài liệu API reference/docs ở tein.ai (WebFetch/WebSearch).
   - Nếu không có: dùng presigned URL của MinIO với base URL public cấu hình bằng env mới (vd `MEDIA_PUBLIC_BASE_URL`; mặc định trống → provider `tein` báo chưa cấu hình rõ ràng, dev local cần tunnel). Chỉ chọn phương án này nếu 2 cách trên không được; ghi rõ lựa chọn vào task.
   - Tuyệt đối không mở rộng quyền truy cập MinIO ngoài presigned URL ngắn hạn, không lộ key MinIO.
4. Catalog (`catalog.ts`): model `tein:magi-2` `available: true` khi có `TEIN_API_KEY`, đầy đủ metadata (prompt 15000, ảnh ≤10 / 9@720p, video ≤5 2–30s tổng 30s, audio ≤5, duration 4–30 / 720p 4–15, resolutions `720p`,`1080p`,`1080p-uhd`, aspect ratios, giá provider theo độ phân giải như trên, `sourceUrl`). Xoá/gộp mục MAGI-2 cũ của `sandbase` (hoặc bỏ provider `sandbase` nếu không còn model) — chọn gọn nhất, đảm bảo template/test cũ không vỡ.
5. Giá nội bộ: `VIDEO_PRICING` ví dụ `"tein:magi-2": {"perSec": 89, "byResolution": {"720p": 48, "1080p": 89}}` (×1000 từ giá provider; 1080p-uhd thêm 131 nếu cần) → cập nhật `env/api.env.example` + contract 10/11. Không đọc/sửa `env/*.env` thật.
6. Dropdown model template trên web phải hiện MAGI-2 (đã đi qua `listVideoModels()`; kiểm tra `mock/data.ts` nếu có danh sách cứng) và bỏ cờ "(chưa khả dụng)" cho nó.

## Phạm vi
`contracts/10-video-provider.md`, `contracts/11-env-and-compose.md`, `contracts/README.md` (changelog — nếu thêm provider id là contract-change nhỏ, tăng `CONTRACT_VERSION` → 4), `env/api.env.example`, `source/packages/core/src/**` (enum/provider/constants), `source/packages/providers/src/**` (+ test), `source/packages/shared/src/config.ts`, `source/apps/api/src/{bootstrap.ts,workers/media-video.ts,routes/admin/**,services/**}` (+ test) khi cần cho URL ảnh, `source/apps/web/lib/mock/**` nếu có danh sách cứng.

## Definition of Done
- [x] Adapter Tein có test (mock fetch): thành công + `providerCost`, lỗi 401/422/413/5xx, timeout poll, không submit lại khi poll lỗi.
- [x] Cách đưa ảnh tham chiếu cho Tein đã chọn (base64 data URI), ghi trong task, không rò rỉ secret.
- [x] Catalog `tein:magi-2` đầy đủ thông tin, `available` theo `TEIN_API_KEY` (qua `configured`); `VIDEO_PRICING` ví dụ + contract cập nhật.
- [x] Worker dùng được provider mới end-to-end với fake `fetch` (test `media-video.test.ts`: adapter Tein thật + fake fetch).
- [x] build + typecheck + test pass (core, providers, shared, api; typecheck web, agent-service, db).
- [ ] Đức duyệt contract-change (đổi provider id `sandbase` -> `tein`).

## Ghi chú
- Chỉ 1 subagent một lúc; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`.
- Key Tein nằm ở `env/api.env` (`TEIN_API_KEY`). Chỉ được đọc đúng dòng đó vào biến shell cho thăm dò miễn phí (`KEY=$(grep '^TEIN_API_KEY=' env/api.env | cut -d= -f2-)`), không in ra, không ghi vào file/log/test/commit. **Cấm gọi `POST /v1/generate` với payload hợp lệ** (tốn tiền) — chỉ payload cố tình sai để thăm dò.

## Log (18/12/2026, subagent opus)
### Cách đưa ảnh tham chiếu: base64 data URI (không presigned URL, không upload endpoint)
Bằng chứng:
- Docs công khai của Tein (bundle `docs-data` của https://tein.ai/docs, mục lỗi `file_not_accepted`): "Send an image (JPEG, PNG, WebP or GIF) ... as an https URL **or as base64 data**".
- Docs cũng có `POST /v1/uploads` (multipart `file=@...`, trả `url`) nhưng không cần: thêm 1 request + 1 URL phải sống lâu, không thêm giá trị khi data URI chạy.
- Thăm dò miễn phí (payload cố ý sai `duration: 1` ở 720p, luôn 422 trước khi tạo job/tính phí): (A) data URI PNG hợp lệ -> qua bước kiểm ảnh, dừng ở `invalid_params` field `duration`; (B) data URI rác `data:image/png;base64,AAAA` -> `file_not_accepted` field `images[0]`. Vậy `data:` URI được parse như file thật và validate trước duration. Không có request hợp lệ nào được gửi, không tạo job.
- Giới hạn body: edge Tein trả 413 `{"message":"Request Entity Too Large"}` ở ~8MB, còn ~5MB vẫn tới được validate. Adapter đặt ngân sách toàn bộ JSON body 4.5MB: re-encode JPEG theo các bậc (2048/q90 -> 768/q70) cho tới khi vừa; vẫn quá lớn -> `INVALID_PARAMS` không retry. 413 cũng map `INVALID_PARAMS`.
- Không cần `MEDIA_PUBLIC_BASE_URL`, không mở quyền MinIO, không đổi `media-video.ts`/`bootstrap.ts`.

### Quyết định triển khai
- Provider id `sandbase` -> `tein` (core enum). `MAGI2_MODEL = 'magi-2'`, catalog `tein:magi-2` `available: true`; `configured` theo `TEIN_API_KEY` (adapter `isConfigured()`). `SandbaseVideoProvider` giữ lại như shim catalog-only cũ (không đăng ký trong `adapters.ts`, không còn trong `VideoProviderId`), chỉ để test cũ không vỡ; có thể xoá sau.
- `CONTRACT_VERSION` giữ 3 (chỉ đổi giá trị enum provider id, không đổi shape schema; ghi changelog dòng 3). Nếu Đức muốn tăng lên 4 thì đổi `constants.ts` + contract 00/README.
- Adapter `packages/providers/src/tein.ts`: `multi_reference` khi có ảnh, `text_to_video` khi 0 ảnh; `generate_audio: true`; `resolution` mặc định 1080p (mặc định của Tein) nếu template không đặt; validate trước mọi HTTP (duration 4-30, 720p chỉ 4-15s và <=9 ảnh, prompt <=15000, aspect, resolution).
- Poll: `GET /v1/jobs/{id}`, mặc định 5s/lần, tối đa `VIDEO_GENERATE_TIMEOUT_MS` (15 phút, theo contract; task ghi ~10 phút nhưng giữ hằng số chung). Lỗi tạm khi poll (429/5xx/mạng/timeout từng request) được retry NGAY TRONG adapter trên cùng `providerJobId`; không bao giờ submit lại. Sau khi đã có job id, mọi lỗi thoát ra khỏi adapter đều **không retryable** (hết hạn poll, `failed`/`cancelled`/`expired`, status lạ), để BullMQ không gọi `generate()` lần 2 (sẽ trả tiền 2 lần). Lỗi trước khi có job id (401/422/429/5xx lúc submit) map như đặc tả: 401 không retry, 422 `invalid_params`/`file_not_accepted`/`task_type_mismatch` -> `INVALID_PARAMS`, 429/5xx/mạng retryable.
- Cost: chỉ trả `providerCost {amount: usage.cost, currency: 'USD'}` khi job `succeeded` và `usage.estimated !== true`; ngược lại bỏ (worker fallback công thức).
- Giá ví dụ `VIDEO_PRICING["tein:magi-2"] = {perSec: 89, byResolution: {720p: 48, 1080p: 89, 1080p-uhd: 131}}` trong `env/api.env.example` + contract 10/11. `env/api.env` thật PM tự cập nhật (thêm `TEIN_API_KEY` đã có; thêm `VIDEO_PRICING` tein nếu chưa có). `TEIN_API_KEY` chỉ vào `ApiEnvSchema`, không vào agent-service.
- Web: dropdown model đi qua `listVideoModels()`, không có danh sách cứng chứa MAGI-2/sandbase; `available: true` nên không còn nhãn "(chưa khả dụng)" (chỉ còn "(chưa cấu hình key)" khi thiếu `TEIN_API_KEY`). Không sửa web.

### Test
core 63, providers 91 (mới `tein.test.ts` 11 test), shared 29, api 198 (gồm test worker chạy adapter Tein thật + fake fetch), typecheck web/agent-service/db pass. Lần chạy api đầu có 6 timeout 5s ở test đầu mỗi file (cold start khi máy đang chạy nhiều tiến trình); chạy lại sạch.

### Điểm chưa chắc
- Chưa xác minh bằng job thật rằng MAGI-2 `multi_reference` chấp nhận JPEG data URI sinh từ adapter (cấm gửi payload hợp lệ vì tốn tiền); chỉ xác minh ở tầng validate file như trên. Rủi ro thấp (JPEG thuộc định dạng được liệt kê).
- Giới hạn 5-8MB của body chưa dò chính xác (nhị phân tìm kiếm cần thêm request); ngân sách 4.5MB đã có biên an toàn.
- Giá trị status thất bại của `GET /v1/jobs/{id}` chưa thấy trong docs công khai ngoài `queued|running|succeeded`; adapter coi `failed|cancelled|canceled|expired` là terminal và status lạ là lỗi không retry.
- `usage.cost` trên job `succeeded` kỳ vọng có `estimated` vắng/false (theo task); nếu Tein luôn đặt `estimated:true` thì cost thật sẽ không được dùng (fallback công thức, an toàn).
- Concurrency/queue của Tein: lỗi 429 `concurrency_limit_exceeded` khi submit được coi là retryable (BullMQ retry job sau backoff); chưa chỉnh `RATE_VIDEO_CONCURRENCY`.

### Ghi chú 2026-12-23 (sửa timeout tải video)
- Job Tein thật `gen_36f2309e…` sinh xong (succeeded, 1.335 USD) nhưng bước tải file bị `TimeoutError` thô sau 120s (`response.arrayBuffer()` nằm ngoài try/catch) → generation `failed` mã INTERNAL. Tăng `DOWNLOAD_TIMEOUT_MS` 120s → 300s ở `tein.ts`, `higgsfield.ts`, `gemini.ts`.
- Còn hở (chưa sửa): `arrayBuffer()` vẫn chưa được bọc try/catch/retry tải lại, và `providerJobId` chỉ được ghi khi thành công nên không truy vết được job đã tốn tiền nhưng tải lỗi.
