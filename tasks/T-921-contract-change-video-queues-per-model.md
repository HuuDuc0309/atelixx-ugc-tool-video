---
id: T-921
title: "Contract-change: hàng đợi gen video theo từng model + giới hạn song song/tốc độ (trừ buffer 1)"
phase: P1
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-920]
contracts: [07-queue-jobs, 10-video-provider, 11-env-and-compose]
estimate: 6h
started: 2026-12-22
---

## Vấn đề
Một hàng `media.video` chung, `RATE_VIDEO_CONCURRENCY=1` + `RATE_VIDEO_PER_MIN=10` toàn hệ thống (`workers/media-video.ts`), dù provider cho phép song song nhiều hơn (người dùng thấy MAGI-2 trên Tein là 10; Higgsfield MAGI-2 ghi 1 request đồng thời/tài khoản). Cần dùng gần hết giới hạn thực của từng model để nhanh, nhưng chừa buffer.

## Yêu cầu
1. **Xác định giới hạn thật** của từng model từ tài liệu chính thức (WebFetch/WebSearch; trang Tein là SPA — đọc bundle JS như T-908 từng làm; Higgsfield docs): **concurrent** hay **per-minute**, theo key hay theo tài khoản. Ghi con số + URL nguồn vào `catalog.ts` (`VideoModelInfo.limits?: { concurrency: number|null, perMin: number|null, scope, sourceUrl, notes }`) và contract 10. Không rõ → để `null` và dùng mặc định an toàn (concurrency 1), ghi rõ "chưa xác minh".
2. **Cấu hình ghi đè:** env `VIDEO_LIMITS` (api only, JSON giống `VIDEO_PRICING`: `{"tein:magi-2":{"concurrency":N,"perMin":M}}`), `env/api.env.example`, contract 11. Ưu tiên env > catalog > mặc định.
3. **Buffer −1:** giới hạn thực dùng = `max(1, giới hạn − 1)` cho cả concurrency và perMin, áp trong code (không bắt người dùng tự trừ); log giá trị hiệu dụng khi khởi động.
4. **Hàng đợi theo model:** tên queue dẫn xuất từ `provider:model` (hàm trong `@ugc/core`, ký tự hợp lệ cho BullMQ, vd `media.video.tein.magi-2`; model có `/` thì chuẩn hoá). Enqueue (`services/generations.ts` + chỗ tạo job) chọn đúng queue theo `provider/model` của generation; worker riêng cho mỗi model đã cấu hình/có giá, `concurrency` + `limiter {max: perMin hiệu dụng, duration: 60000}` theo giới hạn hiệu dụng. Queue cũ `media.video` giữ **một worker thoát hàng** (concurrency 1) để job tồn đọng không mồ côi.
5. **429:** khi provider trả 429 (có/không `Retry-After`) → không báo lỗi cho khách; dùng cơ chế BullMQ (`worker.rateLimit`/`Worker.RateLimitError` hoặc requeue có delay) để hoãn và thử lại, không submit trùng (giữ nguyên nguyên tắc "không trả tiền hai lần": chỉ áp cho lỗi xảy ra **trước khi** provider nhận job).
6. **Giới hạn chi phí an toàn:** thêm `VIDEO_LIMITS`-độc lập env tuỳ chọn `RATE_VIDEO_GLOBAL_CONCURRENCY` (trần tổng toàn hệ thống, mặc định không giới hạn) hoặc phương án gọn tương đương; cảnh báo log khi cấu hình tổng concurrency cao.
7. Admin: hiển thị giới hạn hiệu dụng (read-only) trong bảng thông tin model ở `/agent` (đã có bảng giới hạn model) — nhẹ, không bắt buộc test frontend.
8. Contract 07/10/11 + changelog, `CONTRACT_VERSION` +1. Tương thích ngược: job cũ và template cũ chạy bình thường.

## Phạm vi
`contracts/07,10,11,README`, `source/packages/core/src/**`, `source/packages/providers/src/{catalog,types,tein,higgsfield}.ts` (+ test), `source/packages/shared/src/config.ts` (+ test), `source/apps/api/src/{bootstrap.ts,services/generations.ts,workers/media-video.ts,routes/admin/**}` (+ test), `source/apps/admin/app/agent/**` (hiển thị), `env/api.env.example`.

## Definition of Done
- [x] Mỗi model có worker/queue riêng với giới hạn hiệu dụng (−1); test: 2 model chạy độc lập, concurrency/perMin đúng (`video-queues.test.ts`, `media-video-worker.test.ts`, `video-limits.test.ts`).
- [x] Số liệu giới hạn của Tein MAGI-2 và Higgsfield (Wan 3, Happy Wan) có nguồn hoặc đánh dấu chưa xác minh (catalog `limits` + contract 10).
- [x] 429 không làm fail job/khách; không submit trùng (test worker + adapter).
- [x] Job ở queue cũ vẫn được xử lý (`mediaWorkerSpecs` luôn có 1 worker thoát `media.video`).
- [x] build + typecheck + test pass (core 109, providers 102 (*), shared 31, api 306, admin 79).
- [ ] Đức duyệt contract-change.

(*) `fake.test.ts > sample is a real video per ffprobe` quá 5 s trên máy Windows này (ffprobe khởi động ~1,8 s, test gọi nhiều lần); không liên quan T-921, pass khi chạy với `--testTimeout=30000`.

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `.gitignore`, `work_space/**`. Không đọc/sửa `env/*.env` thật (PM tự đặt `VIDEO_LIMITS`, `WORKER_CONCURRENCY` sau). KHÔNG docker compose up/restart. Giữ LF. Không gọi provider trả tiền (đọc tài liệu thì được; không gửi `POST /v1/generate` hợp lệ).

## Log
- 2026-12-22 · subagent (opus): làm xong, chuyển `review`. `CONTRACT_VERSION` 8 → 9; contract 00/07/10/11 + README changelog; `env/api.env.example`.
  - **Giới hạn thật (đọc tài liệu, không gọi API trả phí):** Tein (`https://tein.ai/docs`, mục Rate limits, lấy từ bundle JS): tính theo **workspace gộp mọi key** và theo **gói** — Starter 10 job chạy cùng lúc + 60 generation mới/phút; Plus 25/120; Scale 40/240; Enterprise 200/thỏa thuận; 429 `concurrency_limit_exceeded`/`rate_limited` + `Retry-After`. Số "10" trên Tein = 10 job ĐỒNG THỜI (Starter), không phải mỗi phút. Higgsfield Wan 3 + Happy Wan: docs **không công bố** → `null`/chưa xác minh. Higgsfield MAGI-2 (model KHÔNG dùng) ghi 1 generation/tài khoản. Gemini: bảng chỉ có `gemini-omni-1.2-flash` (Tier 1 8 RPM/40 RPD, theo project) → 1.1-flash chưa xác minh.
  - **Thiết kế:** `@ugc/core` `mediaVideoQueueName`, `resolveVideoLimits`, `capTotalConcurrency`, schema `VideoModelLimits`/`VideoLimits`; api `workers/video-queues.ts` (kế hoạch + producer theo model + `mediaWorkerSpecs` gồm worker thoát queue cũ); `createMediaVideoWorker` nhận `{queueName, concurrency, perMin}`; enqueue qua `ctx.queues.mediaVideo.forModel(provider, model)`.
  - **429:** adapter đặt `ProviderError.rateLimit` chỉ ở request trước khi provider nhận job (Tein submit; Higgsfield upload-url/PUT/submit; Gemini submit). Worker: generation → `queued`, `worker.rateLimit(Retry-After ?? 30s)` + `Worker.RateLimitError()` (không attempt, không refund, không event). Watchdog `RUN_STALE_MS` là trần tổng thời gian hoãn.
  - **Quyết định:** buffer −1 áp cho số env + catalog, KHÔNG áp cho mặc định `RATE_VIDEO_*`; `RATE_VIDEO_PER_MIN` vẫn là cổng submit toàn cục (429 cho agent) nên phải ≥ perMin của model bận nhất; chỉ model có `VIDEO_PRICING` mới có worker.
  - **Điểm chưa chắc / để PM:** (1) gói Tein thật của tài khoản chưa biết (catalog theo Starter); (2) Wan 3/Happy Wan chung tài khoản Higgsfield nhưng 2 queue riêng → có thể 1+1 song song, giới hạn tài khoản chưa rõ; (3) concurrency là theo từng tiến trình api — chạy nhiều bản api thì nhân lên (compose hiện 1 bản); (4) rủi ro có sẵn, ngoài phạm vi (không đổi): Higgsfield và Gemini để lỗi tạm khi poll (kể cả 429) thoát ra BullMQ rồi `generate()` chạy lại → có thể submit lần hai; chỉ Tein tự re-poll đúng job id. Nên tạo task riêng.
