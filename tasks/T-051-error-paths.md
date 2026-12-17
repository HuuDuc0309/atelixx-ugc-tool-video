---
id: T-051
title: Error paths
phase: P3
track: qa
status: todo
assignee: null
depends_on: [T-050]
contracts: [00-glossary, 06-internal-api, 07-queue-jobs]
estimate: 1.5h
started: null
completed: null
---

## Mục tiêu
Mọi lỗi đều hiện rõ cho khách, không kẹt trạng thái, không mất credit.

## Nội dung
Kiểm thử từng case (fake provider + cấu hình env):
- Hết credit → 402 → khách thấy thông báo, không gọi provider.
- Rate limit → 429 → agent báo lỗi rõ.
- Provider lỗi retryable → retry rồi thành công; non-retryable → failed + refund.
- Provider timeout; agent-service bị kill giữa chừng → watchdog đóng run.
- 9router sai key / sập → run failed, thông báo hợp lý.
- Template sai schema trên disk → không hiện ở trang chủ, Admin thấy lỗi.
- Submit 2 lần / agent gọi tool 2 lần → bị chặn.

## Phạm vi
`source/e2e/**`; bug tìm thấy → tạo task fix.

## Definition of Done
- [ ] Mọi case trên có kết quả ghi trong Log; case lỗi có task fix tương ứng.

## Ghi chú

## Log
