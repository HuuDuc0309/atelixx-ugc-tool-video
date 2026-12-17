---
id: T-012
title: Public REST API
phase: P1
track: backend
status: todo
assignee: null
depends_on: [T-011]
contracts: [04-rest-api-public, 02-data-model, 03-storage, 07-queue-jobs, 08-events-sse]
estimate: 3h
started: null
completed: null
---

## Mục tiêu
Toàn bộ endpoint cho màn khách, gồm submit multipart và enqueue `agent.run`.

## Nội dung
- `GET /api/templates`, `GET /api/templates/:slug/cover`.
- `POST /api/projects`, `GET /api/projects` (cursor), `GET /api/projects/:id` (kèm `lastEventSeq`, `result` từ generation).
- `POST /api/projects/:id/submit`: validate theo inputSchema (required, maxLength, min/max ảnh từng slot, mime, size) → upload MinIO → cập nhật project → lock → message user (nếu note) → run `queued` → enqueue `agent.run` (jobId = runId) → `emitEvent run.started` → 202.
- `GET /api/projects/:id/video` (stream + Range), `GET /api/projects/:id/images/:imageId`.
- `GET /api/credit`.
- Test: validate submit (thiếu field/ảnh, sai mime), submit 2 lần → 409, Range video trả 206.

## Phạm vi
`source/apps/api/src/routes/public/**`, `source/apps/api/src/services/projects.ts`.

## Definition of Done
- [ ] Response đúng DTO contract 04.
- [ ] Submit lỗi validate không để lại project ở `running`; upload ảnh lỗi giữa chừng không lock project.
- [ ] Test pass.

## Ghi chú

## Log
