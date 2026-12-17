---
id: T-017
title: Admin API
phase: P1
track: backend
status: review
assignee: api-dev5
depends_on: [T-011, T-030]
contracts: [05-rest-api-admin, 01-template, 10-video-provider]
estimate: 2.5h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Đúng contract 05.
- [x] Không thể ghi ngoài `work_space/` hoặc ghi vào `.versions/`.
- [x] Test pass.

## Ghi chú
- Code: `routes/admin/{templates,files,models,generations,credit}.ts`, logic gom vào `services/workspace-admin.ts` (816 dòng, path guard + backup + validate + restore).
- 18 test trong `routes/admin/admin.test.ts`: chặn `..`/absolute/backslash/đuôi lạ, không ghi vào `.versions/`, 422 `TEMPLATE_INVALID` không ghi không backup, backup trước khi ghi, multipart cover sai mime, delete chỉ skill/rule/cover, tree bỏ `.versions`, restore đúng byte, proxy 9router lỗi → 502, credit adjust +/-.
- Sửa ngoài phạm vi: `src/server.test.ts` (skeleton test đăng ký trùng plugin admin) — chuyển sang prefix `/api/admin-probe`, đúng mẫu T-012/T-013 đã làm.
- Nhận dạng đường dẫn kiểu web editor (`<slug>/<file>` → `templates/<slug>/<file>`) để T-043 gọi được mà không phải sửa web.

## Log
- 2026-12-17 (api-dev5, PM chốt): build + typecheck pass, 18 test admin pass. Dừng do gateway 503; PM verify và cập nhật task.
