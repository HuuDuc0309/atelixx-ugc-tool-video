---
id: T-957
title: "Contract: Admin chọn user và cộng credit"
phase: P2
track: backend
type: contract-change
status: todo
assignee: null
depends_on: [T-933, T-954]
contracts: [02-data-model, 05-rest-api-admin, 12-repo-layout]
estimate: 1h
started: null
completed: null
---

## Mục tiêu
Bổ sung contract cho màn Admin chọn một user đã đăng nhập và cộng credit dương vào đúng ví `user:<userId>`.

## Nội dung
Ghi vào contract 05 (mục Credit) hai route đã cài ở T-954 (code chờ duyệt cùng task này):
- `GET /api/admin/credit/users` → 200 `{ users: { id, email, name, accountId, balance }[] }` (mới tạo trước; user chưa có ví bị bỏ qua; không trả `googleSub`/phiên; chưa phân trang).
- `POST /api/admin/credit/add` body `{ userId: string; amount: int > 0; note?: string ≤ 500 }` → 200 `{ userId, accountId, balance }`. `accountId` do server lấy từ `users.creditAccountId`.
- Lỗi: 400 `INVALID_PARAMS` (amount không phải số nguyên dương), 404 `NOT_FOUND` (user/ví không có), 401/403 theo `requireAdmin`.
- Ledger: type `refund` (như `adjust` dương); ghi ledger lỗi thì trừ lại khoản vừa cộng.
- `POST /api/admin/credit/adjust` giữ nguyên.

## Phạm vi
`contracts/02-data-model.md`, `contracts/05-rest-api-admin.md`, `contracts/README.md` nếu cần tăng CONTRACT_VERSION; các DTO liên quan trong `packages/core` sau khi contract được duyệt.

## Definition of Done
- [ ] Contract mô tả rõ user identity (`users._id`) và wallet mapping (`user:<userId>`).
- [ ] Contract mô tả request/response/error của list users và add credit.
- [ ] Đức duyệt trước khi sửa contract.

## Ghi chú
- Main đã có T-933: `users` collection, `UserSchema`, `userCreditAccountId`, và `GET /api/admin/credit?accountId`; đây là contract gap cho việc chọn user trong UI, không phải blocker về user identity.
- Không tự sửa contracts trong task T-954.

## Log
- 2026-12-31: Tạo task contract-change ghi API chọn user + cộng credit của T-954; contracts/ chưa sửa.
