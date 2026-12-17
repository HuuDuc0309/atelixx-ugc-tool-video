---
id: T-042
title: Trang project — form template → video
phase: P1
track: web
status: review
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
- [x] Form đúng mọi ràng buộc template (test với 2 template mẫu).
- [x] Đủ 4 trạng thái; reload giữa chừng không mất tiến trình.
- [ ] Chạy với mock và api thật.

## Ghi chú
- DoD "chạy với api thật": mock OK, api thật chờ T-012 (submit multipart) + T-013 (SSE).
- Cần `@testing-library/jest-dom` cho matcher DOM: PM đã cài (devDependency) + thêm `test-setup.ts` vào `vitest.config.ts` — dùng chung cho T-043/T-044.
- 4 trạng thái: draft (form động từ inputSchema), running (bubble input + dòng status SSE), completed (player 9:16 + tải + nút làm video mới), failed (lỗi tiếng Việt + nút làm video mới).

## Log
- 2026-12-17 · web-dev2 · `app/project/[id]/page.tsx` + `components/project/**`: form sinh từ inputSchema (text/ảnh/note), validate theo slot, submit multipart, 4 trạng thái, reload giữa chừng qua snapshot + `?after=<lastEventSeq>`, luồng khoá sau khi có video.
- 2026-12-17 · PM · Review: web build + typecheck + 86/86 test pass (jest-dom setup bổ sung).
