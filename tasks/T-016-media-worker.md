---
id: T-016
title: Media worker media.video
phase: P2
track: media
status: in_progress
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
- [ ] Mỗi generation gọi provider tối đa `attempts` lần, không hơn.
- [ ] Lỗi luôn refund; thành công luôn có ledger `deduct`.
- [ ] Test pass với fake provider.

## Ghi chú

## Log
