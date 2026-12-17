---
id: T-015
title: Internal media jobs + credit + rate limit
phase: P1
track: backend
status: in_progress
assignee: api-dev2
depends_on: [T-014, T-030]
contracts: [06-internal-api, 02-data-model, 07-queue-jobs, 10-video-provider]
estimate: 2.5h
started: 2026-12-17
completed: null
---

## Mục tiêu
Cổng duy nhất để agent xin gen video — kiểm soát credit, rate limit, 1 generation/run.

## Nội dung
- `POST /internal/media/jobs`: đúng thứ tự kiểm tra ở contract 06 → `estimateCost` (từ `@ugc/providers`) → reserve credit atomic → insert generation (duplicate → compensate + 409) → enqueue `media.video` (jobId = generationId) → emit `status video/running` → 202.
- Giới hạn model: duration/aspect/số ảnh theo `listVideoModels()`; model không có giá → 400.
- Rate limit: Redis `INCR`/`EXPIRE` theo phút toàn cục `RATE_VIDEO_PER_MIN` → `429` + `retryAfterSec`.
- `GET /internal/media/jobs/:jobId` → `GetMediaJobRes`.
- Service `credit.ts`: `reserve`, `finalize(actualCost)`, `refund` (dùng repo T-005).
- Test: hết credit → 402 không tạo generation; gọi 2 lần cùng run → 409 và số dư không đổi; quá rate → 429.

## Phạm vi
`source/apps/api/src/routes/internal/media.ts`, `source/apps/api/src/services/credit.ts`, `source/apps/api/src/services/rate-limit.ts`, `source/apps/api/src/services/generations.ts`.

## Definition of Done
- [ ] Ledger có `reserve` cho mọi generation được tạo.
- [ ] Không có đường nào làm số dư âm hoặc mất credit khi lỗi.
- [ ] Test pass.

## Ghi chú

## Log
