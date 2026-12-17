---
description: In bảng tiến độ toàn bộ task M1 theo phase và track
---

Đọc frontmatter mọi file `tasks/T-*.md` và in:

1. Bảng theo phase (P0 → P3): id · title · track · status · assignee · depends_on.
2. Tổng số task theo status (todo / in_progress / review / blocked / done).
3. Đường găng (critical path) còn lại tới `T-050` (E2E demo).
4. Cảnh báo: task `in_progress` mà phụ thuộc chưa `done`; task `done` mà DoD còn ô chưa tick.

Không sửa file nào.
