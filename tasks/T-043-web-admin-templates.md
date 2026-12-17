---
id: T-043
title: Admin — template & file editor
phase: P1
track: web
status: in_progress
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
- [ ] Tạo template mới → xuất hiện ở trang chủ (nếu enabled).
- [ ] Sửa sai schema → thấy lỗi, file không bị ghi.
- [ ] Khôi phục bản cũ được.

## Ghi chú

## Log
