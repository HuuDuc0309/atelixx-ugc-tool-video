---
id: T-032
title: Adapter Higgsfield Wan 3
phase: P1
track: media
status: todo
assignee: null
depends_on: [T-030]
contracts: [10-video-provider]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Model video thứ 2 để so sánh với Omni trên cùng template.

## Nội dung
- Tham khảo `Atelixx-UGC-Video-Tool/apps/worker/src/providers/higgsfield-video.ts` (upload ảnh lấy URL, `image_urls`, prompt có nhãn ảnh theo thứ tự, giới hạn 20k ký tự, poll `queued → in_progress → done`).
- `models()`: Wan 3 reference-to-video, 2–30s, 9:16/16:9, 1–6 ảnh.
- Map lỗi → `ProviderError`.
- Script `scripts/try-higgsfield.ts`.

## Phạm vi
`source/packages/providers/src/higgsfield.ts`, `source/packages/providers/scripts/try-higgsfield.ts`.

## Definition of Done
- [ ] Gen thành công 1 video thật (Log).
- [ ] Unit test với HTTP mock.

## Ghi chú
Không chặn đường găng — nếu thiếu key, để `blocked` và E2E chạy với Omni.

## Log
