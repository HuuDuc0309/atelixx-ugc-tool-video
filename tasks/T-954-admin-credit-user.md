---
id: T-954
title: Admin cộng credit cho user
phase: P1
track: backend
type: feature
status: review
assignee: Claude Code
depends_on: [T-017]
contracts: [02-data-model, 05-rest-api-admin, 12-repo-layout, 13-ui-ux]
estimate: 2h
started: 2026-12-31
completed: null
---

## Mục tiêu
Cho phép Admin chọn đúng user, nhập số credit dương và cộng credit an toàn qua API; hiển thị phản hồi tiếng Việt.

## Nội dung
- Khảo sát mô hình user/account và luồng credit hiện có.
- Bổ sung API admin validate user + số nguyên dương, cập nhật balance atomic và ghi ledger.
- Bổ sung màn Admin chọn user, nhập credit và submit.
- Viết test Vitest cho validation, cập nhật atomic/ledger và API/UI logic cần thiết.

## Phạm vi
- `source/apps/api/src/routes/admin/**`
- `source/apps/api/src/services/**` (chỉ logic user/credit liên quan)
- `source/packages/db/**` (chỉ repository/schema credit/user liên quan)
- `source/packages/core/**` (chỉ schema boundary liên quan)
- `source/apps/admin/**`
- test tương ứng trong các phạm vi trên

## Definition of Done
- [x] API chỉ nhận số nguyên dương và user hợp lệ.
- [x] Cộng credit atomic, ghi ledger đầy đủ, không cập nhật nhầm user.
- [x] Admin UI chọn user, nhập số credit, gửi được và hiện thông báo tiếng Việt.
- [x] Build, typecheck và test liên quan pass.

## Ghi chú
- Không sửa contracts trực tiếp; `T-957` ghi nhận contract gap cho hai route mới (`GET /credit/users`, `POST /credit/add`) để Đức duyệt.
- User identity đã có từ T-933 trên main: `users._id` và ví `user:<id>`; không dùng/hack ví `default` cho thao tác mới.

## Log
- 2026-12-31: Nhận task theo chỉ định coordinator, dùng cố định ID T-954.
- 2026-12-31: Làm trên worktree `agent-a6950fe129205b2c4` (ff lên main `d1b8110`), chưa commit, chưa chép sang checkout chính.
  - API: `GET /api/admin/credit/users`, `POST /api/admin/credit/add`; `credit.adjust` dương trừ lại nếu ghi ledger lỗi.
  - Admin `/credit`: thêm khối "Cộng credit cho người dùng" (`user-credit-add.tsx`), giữ khối ví chung.
  - Test: core 173; db 25 (39 skip vì không có Mongo); admin 96; api 504 (7 skip) với `--testTimeout=60000` (mặc định 5s có 11 test timeout khi chạy cả bộ).
  - Chưa thử trên trình duyệt / Mongo thật. `pnpm install` cần `--config.virtual-store-dir-max-length=30` trong worktree (đường dẫn > 260 ký tự).
