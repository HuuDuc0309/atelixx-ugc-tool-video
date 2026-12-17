---
id: T-042
title: Trang project — form template → video
phase: P1
track: web
status: in_progress
assignee: web-dev2
depends_on: [T-040]
contracts: [04-rest-api-public, 08-events-sse, 01-template, 13-ui-ux]
estimate: 3h
started: 2026-12-17
completed: null
---

## Mục tiêu
Màn chính của khách: điền input template + gõ thêm (tuỳ chọn) → gửi → theo dõi → nhận video. Khoá sau khi xong.

## Nội dung
- `app/project/[id]/page.tsx`, bố cục dạng chat:
  - **Draft**: form sinh tự động từ `inputSchema` — text field (required, maxLength, multiline), ô upload ảnh theo slot (label, hint, min/max, preview, xoá), ô chat "Mô tả thêm (không bắt buộc)", nút **Gửi** (disable khi thiếu bắt buộc, báo rõ thiếu gì).
  - Submit multipart `POST /submit`.
  - **Running**: bubble tóm tắt input khách (text + thumbnail) → các dòng `status` từ SSE → spinner.
  - **Completed**: thẻ video (player 9:16, nút Tải) + câu trả lời của agent; ô chat khoá, hiện "Đã tạo xong — tạo video mới để tiếp tục" + nút về trang chủ.
  - **Failed**: thông báo lỗi tiếng Việt + nút tạo video mới.
- Tải lại trang giữa chừng: dựng lại từ `GET /api/projects/:id` + SSE `Last-Event-ID = lastEventSeq`.

## Phạm vi
`source/apps/web/app/project/**`, `source/apps/web/components/project/**`.

## Definition of Done
- [ ] Form đúng mọi ràng buộc template (test với 2 template mẫu).
- [ ] Đủ 4 trạng thái; reload giữa chừng không mất tiến trình.
- [ ] Chạy với mock và api thật.

## Ghi chú

## Log
