---
id: T-016
title: Media worker media.video
phase: P2
track: media
status: review
assignee: media-dev
depends_on: [T-015, T-031]
contracts: [07-queue-jobs, 10-video-provider, 03-storage, 08-events-sse]
estimate: 2h
started: 2026-12-17
completed: null
---

## Mục tiêu
Gọi model video đúng 1 lần cho mỗi generation, lưu kết quả, chốt credit.

## Nội dung
- BullMQ Worker `media.video` trong api, concurrency `RATE_VIDEO_CONCURRENCY`, limiter theo phút.
- Xử lý: load generation (`queued`→`running`, `startedAt`) → tải ảnh tham chiếu từ MinIO → `getVideoProvider(provider).generate(...)` → `ffprobe` kiểm tra có video stream + đo duration → `putObject` key video → `generations.output`, `succeeded`, `actualCost` → `credit.finalize` → emit `status video/done` + `artifact.created`.
- Lỗi: `ProviderError.retryable` → throw để BullMQ retry (attempts 2); không retryable hoặc hết lượt → `failed` + error → `credit.refund` → emit `status video/error`.
- Idempotent: generation đã `succeeded` thì bỏ qua.
- Test với provider giả (fake adapter): success, retryable fail rồi success, non-retryable fail → refund.

## Phạm vi
`source/apps/api/src/workers/media-video.ts`.

## Definition of Done
- [x] Mỗi generation gọi provider tối đa `attempts` lần, không hơn.
- [x] Lỗi luôn refund; thành công luôn có ledger `deduct`.
- [x] Test pass với fake provider.

## Ghi chú
- T-015 chưa làm: worker export `runMediaVideoJob(job, deps)` + `createMediaVideoWorker(deps)` với deps inject; T-015 sẽ gọi. `services/credit.ts` là wrapper mỏng quanh credit repo (T-015 tái dùng).
- `EventPublisher` là interface tự định nghĩa; wire redis publisher khi T-011 bootstrap.
- ffprobe inject qua deps để test không cần binary.

## Log
- 2026-12-17 · media-dev · `src/workers/media-video.ts` + `src/services/credit.ts`: guard queued→running, tải ảnh MinIO, gọi provider đúng 1 lần/attempt, ffprobe, putObject, finalize credit, emit video/done + artifact.created; retryable → throw cho BullMQ, non-retryable/hết lượt → failed + refund + emit video/error; idempotent khi đã succeeded. 20 test (fake provider).
- 2026-12-17 · PM · Review: api build + typecheck + 20/20 test pass.
