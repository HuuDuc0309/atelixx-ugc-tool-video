---
id: T-050
title: E2E full luồng
phase: P3
track: qa
status: todo
assignee: null
depends_on: [T-010, T-012, T-013, T-016, T-018, T-021, T-025, T-041, T-042]
contracts: [04-rest-api-public, 08-events-sse]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Chứng minh luồng chính chạy trọn trên compose: chọn template → điền → gửi → video.

## Nội dung
- Chạy với `VIDEO_FAKE=1` trước (không tốn tiền), rồi với Gemini Omni thật.
- Kịch bản: tạo project từ `counter-promo` → upload ảnh mẫu → gửi không note → video; lần 2 có note.
- Kiểm tra: event đủ thứ tự, `generations` có master prompt + model, ledger `reserve` + `deduct`, project `completed`, UI khoá.
- Script tự động (Playwright hoặc script HTTP) ở `source/e2e/`.

## Phạm vi
`source/e2e/**`, sửa lỗi nhỏ phát hiện được → tạo task fix riêng nếu ngoài phạm vi.

## Definition of Done
- [ ] Ít nhất 1 video thật sinh ra từ UI, xem/tải được.
- [ ] Checklist nghiệm thu M1 (M1.md §13) các mục luồng chính đều tick.

## Ghi chú

## Log
