---
description: Liệt kê các task sẵn sàng làm (todo + mọi phụ thuộc đã done), có thể lọc theo track
argument-hint: "[track: infra|backend|agent|media|web|qa]"
---

Đọc toàn bộ frontmatter các file `tasks/T-*.md`.

1. Lập bảng trạng thái: id, title, track, status, depends_on.
2. Task **sẵn sàng** = `status: todo` và mọi id trong `depends_on` có `status: done`.
3. Nếu có tham số `$ARGUMENTS` thì chỉ lấy task có `track` khớp.
4. Trả về:
   - Danh sách task sẵn sàng (sắp theo `phase`, rồi `id`), mỗi dòng: id · title · track · ước lượng.
   - Các task đang `in_progress` / `blocked` (kèm assignee/lý do).
   - Gợi ý nhóm task có thể chạy **song song** ngay (khác track, không phụ thuộc nhau).

Không sửa file nào.
