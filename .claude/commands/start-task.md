---
description: Nhận và thực hiện 1 task theo đúng quy trình (kiểm tra phụ thuộc, đọc contract, giữ phạm vi)
argument-hint: "T-0xx"
---

Thực hiện task `$ARGUMENTS`:

1. Mở `tasks/$ARGUMENTS-*.md`. Kiểm tra mọi task trong `depends_on` có `status: done`. Nếu chưa → dừng, báo task nào còn chặn.
2. Nếu `status` khác `todo` (đã có người nhận) → dừng và báo.
3. Cập nhật frontmatter: `status: in_progress`, `assignee: <tên phiên/agent>`, `started: <ngày>`.
4. Đọc `CLAUDE.md` và **mọi file** trong mục `contracts:` của task.
5. Làm đúng **Nội dung** và chỉ sửa file trong **Phạm vi**. Không sửa `contracts/`.
6. Chạy build + test cho phần mình.
7. Đối chiếu **Definition of Done**, tick từng ô. Đạt hết → `status: review`; không đạt được do yếu tố ngoài → `status: blocked` + ghi lý do trong `Ghi chú`.
8. Thêm 1 dòng vào mục `Log` của task: ngày · việc đã làm · file chính đã đổi.
