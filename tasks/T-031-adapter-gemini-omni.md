---
id: T-031
title: Adapter Gemini Omni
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
Gọi `gemini-omni-1.1-flash-preview` reference-to-video: master prompt + ảnh tham chiếu → 1 video mp4.

## Nội dung
- Đọc tham khảo `Atelixx-UGC-Video-Tool/apps/worker/src/providers/vertex-agent-video.ts` + `vertex-agent-client.ts` (chỉ đọc, không copy nguyên khối).
- Gửi prompt + ảnh (mỗi ảnh có nhãn "Reference N: <slot label>" nếu template muốn — truyền qua prompt), `response_format` video (aspect, resolution 720p, duration), task `reference_to_video`; poll tới khi xong (timeout 15').
- Map lỗi → `ProviderError` (retryable đúng loại).
- `models()` khai báo giới hạn (3–10s, 9:16/16:9, 1–6 ảnh).
- Script thủ công `scripts/try-gemini.ts` gen 1 video với ảnh mẫu (tốn tiền — chỉ chạy khi cần).

## Phạm vi
`source/packages/providers/src/gemini.ts`, `source/packages/providers/scripts/try-gemini.ts`.

## Definition of Done
- [ ] Gen thành công 1 video thật (ghi lại thời gian + link trong Log).
- [ ] `isConfigured()` false khi thiếu key → registry báo `configured:false`.
- [ ] Unit test với HTTP mock.

## Ghi chú
Cần Đức cung cấp key / credential Vertex.

## Log
