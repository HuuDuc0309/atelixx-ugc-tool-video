---
id: T-043
title: Admin — template & file editor
phase: P1
track: web
status: review
assignee: web-dev3
depends_on: [T-040]
contracts: [05-rest-api-admin, 01-template, 13-ui-ux]
estimate: 3h
started: 2026-12-17
completed: null
---

## Mục tiêu
Anh Thiện tạo/sửa template, instructions, skill, rule, cấu hình agent ngay trên web.

## Nội dung
- `app/admin/templates`: danh sách template (valid/invalid + lỗi, enabled, version), nút tạo mới (slug, tên, copy từ).
- `app/admin/templates/[slug]`:
  - Form có cấu trúc cho `template.json`: thông tin hiển thị, `inputSchema` (thêm/xoá/sửa text field & image slot), video provider/model/params (dropdown từ `/video-models`, giới hạn duration theo model), agent model (dropdown từ `/llm-models`, có "mặc định").
  - Editor markdown cho `instructions.md`; chọn skills/rules áp dụng; upload cover.
  - Lưu → hiện lỗi 422 theo field; lịch sử phiên bản + khôi phục.
- `app/admin/files`: cây `work_space` (skills, rules, config) + editor text chung + history/restore.
- Editor: textarea monospace là đủ (không cần editor nặng).

## Phạm vi
`source/apps/web/app/admin/templates/**`, `source/apps/web/app/admin/files/**`, `source/apps/web/components/admin/template-*/**`.

## Definition of Done
- [ ] Tạo template mới → xuất hiện ở trang chủ (nếu enabled). (chờ T-017 Admin API thật)
- [x] Sửa sai schema → thấy lỗi, file không bị ghi. (template-draft validate client-side + 422 theo field)
- [x] Khôi phục bản cũ được. (file-history restore)

## Ghi chú
- DoD 1 phụ thuộc T-017 (Admin API) — đã mock ở test, cần verify end-to-end sau T-017.

## Log
- 2026-12-17 web-dev3: admin templates (list, [slug] editor với inputSchema builder + video/llm model dropdown), admin files (cây work_space + editor + history/restore), admin nav/layout. Test 119/119, build pass.
- 2026-12-17 PM: verify `pnpm --filter @ugc/web test` 119 passed, `build` pass (7 routes). Chuyển review, chờ T-017 để tick DoD 1.
