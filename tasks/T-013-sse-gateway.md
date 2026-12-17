---
id: T-013
title: SSE gateway
phase: P1
track: backend
status: in_progress
assignee: api-dev3
depends_on: [T-011]
contracts: [08-events-sse]
estimate: 1.5h
started: 2026-12-17
completed: null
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
- [ ] `curl -N` nhận event realtime khi gọi `emitEvent` thủ công.
- [ ] Reconnect với `Last-Event-ID` nhận đủ event còn thiếu.
- [ ] Không rò rỉ subscriber (test đóng kết nối).

## Ghi chú

## Log
