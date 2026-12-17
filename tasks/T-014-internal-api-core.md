---
id: T-014
title: Internal API — context, runs, events
phase: P1
track: backend
status: in_progress
assignee: api-dev
depends_on: [T-011]
contracts: [06-internal-api, 08-events-sse, 01-template]
estimate: 1.5h
started: 2026-12-17
completed: null
---

## Mục tiêu
Các endpoint nội bộ agent-service cần để chạy 1 run (trừ media job).

## Nội dung
- Hook `X-Service-Token` (đã có khung ở T-011) → 401.
- `GET /internal/projects/:id/context` → `ProjectContextDto` (template đầy đủ, instructions, rules, referenceImages kèm `slotLabel`, `agentModel` resolve, `agentConfig`).
- `POST /internal/runs/:runId/start` (queued → running, lưu agentModel, emit status agent/running).
- `POST /internal/runs/:runId/finish` (lưu assistant message, set run + project status, emit `run.completed`|`run.error` + `run.locked`).
- `POST /internal/events` (chỉ cho type `status`, `assistant.message`).
- Test: token sai 401; start 2 lần 409; finish set đúng trạng thái project.

## Phạm vi
`source/apps/api/src/routes/internal/context.ts`, `runs.ts`, `events.ts`, `source/apps/api/src/services/runs.ts`.

## Definition of Done
- [ ] Đúng schema contract 06.
- [ ] Finish idempotent (gọi lại không lỗi, không emit trùng).
- [ ] Test pass.

## Ghi chú

## Log
