---
id: T-030
title: "@ugc/providers khung"
phase: P0
track: media
status: done
assignee: media-dev
depends_on: [T-002]
contracts: [10-video-provider]
estimate: 1h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Khung đa model video để backend code song song trước khi có adapter thật.

## Nội dung
- `types.ts` (re-export từ core), `ProviderError`.
- `registry.ts`: `getVideoProvider`, `listVideoModels` (kèm `configured`).
- `pricing.ts`: đọc `VIDEO_PRICING` env, `estimateCost`, lỗi khi model không có giá.
- `image-prep.ts`: resize cạnh dài ≤ 2048, convert JPEG, nền trắng cho PNG trong suốt (dùng `sharp`).
- `fake.ts`: `FakeVideoProvider` (trả mp4 mẫu nhỏ trong repo, có chế độ lỗi retryable/non-retryable) — dùng cho test và chạy khi thiếu key (`VIDEO_FAKE=1`).
- Test pricing + image-prep + fake.

## Phạm vi
`source/packages/providers/**` (trừ `gemini.ts`, `higgsfield.ts`).

## Definition of Done
- [x] Interface đúng contract 10.
- [x] Fake provider dùng được để chạy E2E không tốn tiền.
- [x] Test pass.

## Ghi chú
- **T-031/T-032 cắm adapter:** thêm `src/gemini.ts` / `src/higgsfield.ts` + bỏ comment 2 dòng (import + entry) trong `src/adapters.ts`. Constructor adapter không được throw khi thiếu key (registry gọi lazy) → báo qua `isConfigured()`. Dùng sẵn: `prepareReferenceImages`, `providerErrorFromHttp`, `sleep(ms, signal)`, `VIDEO_GENERATE_TIMEOUT_MS`, `probeVideo`.
- Chưa có adapter thật → registry trả placeholder `configured:false` với model list theo contract 10 (Wan 3 id: `alibaba/wan-3.0/reference-to-video`, lấy từ repo cũ); `generate()` ném `ProviderError` non-retryable.
- `VIDEO_FAKE=1` (hoặc `true`): mọi provider → `FakeVideoProvider` (model list giống adapter thật nếu đã đăng ký), `configured:true`. Chế độ lỗi: `VIDEO_FAKE_MODE=retryable|fatal|timeout`, `VIDEO_FAKE_FAIL_TIMES=n` (lỗi n lần đầu rồi thành công), `VIDEO_FAKE_DELAY_MS`; hoặc marker `[fake:retryable|fatal|timeout]` trong prompt. Các biến `VIDEO_FAKE*` chưa có trong `contracts/11` / `env/api.env.example` → cần contract-change nhỏ (T-9xx) để thêm.
- `estimateCost` ném `AppError('INVALID_PARAMS')` (400) khi model không có giá; `VIDEO_PRICING` sai JSON/shape → `Error` thường (lỗi cấu hình). `estimateCost` nhận thêm tham số tuỳ chọn `pricing` (mặc định đọc env mỗi lần gọi).
- Sample `assets/sample.mp4` (21 KB, 2s, 180x320, H.264, không audio), resolve từ package root (`../assets` so với `src/` hoặc `dist/`). `package.json` `files` thêm `assets`. **Dockerfile.api (T-025) phải copy `source/packages/providers/assets/`** cùng `dist/`.

## Log
- 2026-12-17 · media-dev · Khung `@ugc/providers`: types (Buffer), `ProviderError`, registry (+ `VIDEO_FAKE`), pricing, image-prep (sharp), ffprobe helper, `FakeVideoProvider` + sample mp4; 32 test pass. File: `source/packages/providers/{src/*.ts,assets/sample.mp4,package.json}`.
