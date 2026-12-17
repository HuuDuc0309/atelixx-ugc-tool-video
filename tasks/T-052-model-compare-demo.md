---
id: T-052
title: So sánh model + máy sạch + demo
phase: P3
track: qa
status: todo
assignee: null
depends_on: [T-050, T-032, T-043, T-044]
contracts: [11-env-and-compose]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Sẵn sàng demo M1 và bàn giao cho anh Thiện bắt đầu tinh chỉnh (M2).

## Nội dung
- Cùng 1 bộ input: gen bằng Omni và Higgsfield; gen bằng 2 model LLM khác nhau qua 9router → xem so sánh trên Admin.
- Anh Thiện sửa `instructions.md` trên Admin → gen lại → thấy khác biệt trong log.
- `docker compose down -v && up -d --build` từ máy sạch theo `docker/README.md` (gồm setup 9router).
- Chuẩn bị kịch bản demo + bộ ảnh mẫu + 2–3 video kết quả.
- Ghi danh sách việc còn lại / chất lượng cần cải thiện → input cho M2.

## Phạm vi
`docs/demo-m1.md` (mới), `source/e2e/**`.

## Definition of Done
- [ ] Checklist nghiệm thu M1 (M1.md §13) tick đủ.
- [ ] Demo chạy trơn tru trên máy sạch.

## Ghi chú

## Log
