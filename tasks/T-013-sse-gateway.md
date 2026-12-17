---
id: T-013
title: SSE gateway
phase: P1
track: backend
status: review
assignee: api-dev3
depends_on: [T-011]
contracts: [08-events-sse]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Đẩy event realtime của project xuống browser, có replay khi reconnect.

## Nội dung
- `GET /api/projects/:id/events`: subscribe Redis `project:<id>` trước → replay `run_events` với `seq > Last-Event-ID|after` → stream realtime, bỏ event trùng (`seq ≤ maxSent`).
- Format `id/event/data`, heartbeat `: ping` mỗi 15s, dọn subscribe khi client đóng.
- Test: replay đúng thứ tự; event phát trong lúc replay không bị mất/trùng.

## Phạm vi
`source/apps/api/src/sse/**`.

## Definition of Done
- [x] `curl -N` nhận event realtime khi gọi `emitEvent` thủ công.
- [x] Reconnect với `Last-Event-ID` nhận đủ event còn thiếu.
- [x] Không rò rỉ subscriber (test đóng kết nối).

## Ghi chú
- Sửa ngoài `sse/**`: `src/server.test.ts` (test skeleton cũ đăng ký trùng plugin SSE nên văng "route already declared"; chỉ bỏ dòng register + import SSE). Không sửa `server.ts` hay `routes/public`.
- Core chưa có schema query SSE và api không có dependency `zod` trực tiếp → dựng schema cục bộ từ schema đã export của `@ugc/core` (`ListProjectsQuerySchema`, `GetProjectResSchema.lastEventSeq`). Đề xuất thêm `SseQuerySchema` vào core ở task contract-change nếu muốn chuẩn hoá.
- Thiết kế: `stream.ts` (pump thuần, test không cần socket) + `index.ts` (adapter Fastify: `reply.hijack()`, header SSE, copy header CORS đã set, dọn khi `close`/`error`/`aborted`/shutdown qua hook `preClose`).
- `Last-Event-ID` thắng `?after=` (URL cũ khi EventSource tự reconnect có thể lỗi thời). `after` sai (âm, thập phân, lặp, rỗng, vượt safe integer) → 400 trước khi subscribe. Project không tồn tại → 404 JSON trước khi hijack.
- Replay phân trang 1000 event/lần (listAfter giới hạn 1000 mặc định), tránh cắt lịch sử.
- Lỗi subscriber Redis → đóng kết nối SSE để client reconnect + replay (tránh chỉ còn heartbeat mà mất event). Bộ đệm ghi quá 1 MB (client chậm) → ngắt.
- Sau `run.locked` vẫn giữ kết nối tới khi client đóng (đúng contract); server shutdown đóng chủ động.
- Smoke thật chạy trên cổng 4001 vì cổng 4000 đã có API của phiên khác (PID 11948), không tắt. Script: `temp/t013-smoke.mjs` (không commit).

## Log
- 2026-12-17: `pnpm --filter @ugc/api build` / `typecheck` / `test` pass (12 file, 148 test pass, 1 skip có sẵn). Test SSE mới: 10 test pump (`stream.test.ts`) + 12 test HTTP (`index.test.ts`).
- Smoke thật (api build `dist/index.js`, Mongo + Redis localhost, `curl -N`):
```
NUMSUB before=0
NUMSUB connected=1
curl -N realtime:
id: 1
event: status
data: {"id":"b679ba83-...","projectId":"1eec18b0-...","runId":null,"seq":1,"createdAt":"2026-12-17T07:53:53.506Z","type":"status","payload":{"step":"agent","state":"running","message":"Kiểm tra SSE trực tiếp."}}

NUMSUB after client close=0
curl -N -H 'Last-Event-ID: 1' (2 event phát lúc ngắt kết nối):
id: 2
event: assistant.message
data: {...,"seq":2,...,"payload":{"text":"Sự kiện khi ngắt kết nối."}}

id: 3
event: run.locked
data: {...,"seq":3,...,"payload":{}}

NUMSUB after reconnect close=0; PASS realtime/replay/no-leak
```
