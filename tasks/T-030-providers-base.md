---
id: T-030
title: "@ugc/providers khung"
phase: P0
track: media
status: todo
assignee: null
depends_on: [T-002]
contracts: [10-video-provider]
estimate: 1h
started: null
completed: null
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
- [ ] Interface đúng contract 10.
- [ ] Fake provider dùng được để chạy E2E không tốn tiền.
- [ ] Test pass.

## Ghi chú

## Log
