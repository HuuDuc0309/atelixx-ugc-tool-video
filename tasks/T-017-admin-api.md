---
id: T-017
title: Admin API
phase: P1
track: backend
status: todo
assignee: null
depends_on: [T-011, T-030]
contracts: [05-rest-api-admin, 01-template, 10-video-provider]
estimate: 2.5h
started: null
completed: null
---

## Mục tiêu
API để anh Thiện cấu hình template/agent và xem log, không cần deploy.

## Nội dung
- Template: list (kèm valid/errors/version), create (từ mẫu hoặc `copyFrom`).
- Files: tree, get, put (validate `template.json`/`agent.json`, backup `.versions/<ts>/` + `workspace_versions`), delete (giới hạn), history, restore.
- Models: `llm-models` (proxy 9router `/v1/models`), `video-models` (`listVideoModels()`).
- Log: `generations` list (filter + cursor) và detail.
- Credit adjust.
- Middleware `requireAdmin` no-op.
- Test: path traversal bị chặn; template sai schema → 422 không ghi; backup được tạo trước khi ghi; restore đúng nội dung.

## Phạm vi
`source/apps/api/src/routes/admin/**`, `source/apps/api/src/services/workspace-admin.ts`.

## Definition of Done
- [ ] Đúng contract 05.
- [ ] Không thể ghi ngoài `work_space/` hoặc ghi vào `.versions/`.
- [ ] Test pass.

## Ghi chú

## Log
