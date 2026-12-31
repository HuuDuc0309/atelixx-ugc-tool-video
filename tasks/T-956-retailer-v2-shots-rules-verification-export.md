---
id: T-956
title: "Xuất Excel verify toàn bộ shot và rules Retailer V2"
phase: P3
track: content
type: feature
status: review
assignee: claude
depends_on: [T-929, T-930, T-931, T-932]
contracts: []
estimate: 1h
started: 2026-12-31
completed: null
---

## Mục tiêu
Tạo một workbook Excel mới để anh Thiện kiểm tra toàn bộ shot, rules/config và các yêu cầu reference hiện hành của Retailer V2, lấy trực tiếp từ work_space và tài liệu biến thể Retailer V2.

## Nội dung
- Tập hợp shot catalog, pools/assets/scripts/template, global rules/flags, weights/counts, reference requirements và validation notes.
- Format workbook để lọc, cố định dòng tiêu đề và đọc/verify thuận tiện.
- Không sửa hoặc xóa các file nguồn/temp người dùng đã chỉnh.

## Phạm vi
- `tasks/T-956-retailer-v2-shots-rules-verification-export.md`
- `temp/retailer-v2-shots-rules-verification.xlsx`
- Có thể thêm script export phục vụ tái lập nếu cần trong `temp/`.

## Definition of Done
- [x] Workbook mới đọc được và có các sheet verify chính.
- [x] Bao phủ toàn bộ shot hiện hành cùng rules/config/requirements và nguồn tham chiếu.
- [x] Cột, filter, freeze panes, width và nội dung tiếng Việt hợp lý.
- [x] Xác minh workbook đọc lại được sau khi tạo.

## Ghi chú
- T-956 được điều phối cố định để tránh trùng ID với các agent khác.
- Snapshot worktree hiện tại chưa chứa commit Retailer V2 mới nhất; dữ liệu Retailer V2 sẽ đọc từ ref `main` tương ứng với các source đã merged, không sửa source.

## Log
- 2026-12-31: Nhận T-956; chuẩn bị export workbook từ source Retailer V2 hiện hành.
- 2026-12-31: Fast-forward worktree tới `main` d1b8110; đọc source live từ checkout chính để không bỏ thay đổi chưa commit. Tạo workbook 6 sheet, 76 shot active / 81 dòng Excel, rồi đọc lại bằng openpyxl; chuyển status review.
