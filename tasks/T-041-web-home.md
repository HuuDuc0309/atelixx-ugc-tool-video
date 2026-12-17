---
id: T-041
title: Trang chủ — chọn template + lịch sử video
phase: P1
track: web
status: review
assignee: web-dev
depends_on: [T-040]
contracts: [04-rest-api-public, 13-ui-ux]
estimate: 1h
started: 2026-12-17
completed: null
---

## Mục tiêu
Khách chọn template (bắt buộc) để bắt đầu; xem lại video đã tạo.

## Nội dung
- `app/page.tsx`: lưới card template (cover, tên, mô tả) từ `GET /api/templates`; click → `POST /api/projects` → chuyển `/project/[id]`.
- Danh sách video đã tạo (`GET /api/projects`, phân trang "Xem thêm"): tiêu đề, template, trạng thái (badge tiếng Việt), ngày; click mở project.
- Trạng thái rỗng / đang tải / lỗi.

## Phạm vi
`source/apps/web/app/page.tsx`, `source/apps/web/components/home/**`.

## Definition of Done
- [ ] Chạy với mock và với api thật.
- [x] Không có đường tạo project mà không chọn template.

## Ghi chú
- DoD "chạy với api thật": mới verify với mock (api thật chờ T-011/T-012).
- Test: 15 test mới trong `components/home/home-screen.test.tsx` (chọn template, chặn click trùng, lỗi không lộ chi tiết, rỗng/loading/retry, StrictMode).

## Log
- 2026-12-17 · web-dev · `app/page.tsx` + `components/home/**`: lưới template (cover/tên/mô tả) → POST /api/projects → /project/[id]; lịch sử video phân trang "Xem thêm"; trạng thái rỗng/loading/lỗi; khoá card khi đang tạo. 15 test.
- 2026-12-17 · PM · Review: web build + typecheck + 86/86 test pass.
