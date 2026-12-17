---
id: T-904
title: "Fix: credit reserve/refund không mất tiền khi ledger insert lỗi (M1 pragmatic)"
phase: P1
track: db
type: fix
status: todo
assignee: null
depends_on: [T-015]
contracts: [02-data-model]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Gỡ blocker của T-015/T-016: `packages/db/src/repositories/credit.ts` trừ/cộng balance rồi mới ghi ledger, lỗi giữa chừng làm lệch credit. Mongo standalone (không transaction) → làm bản M1 thực dụng, **không đổi schema/contract**.

## Phạm vi
- `source/packages/db/src/repositories/credit.ts` (+ test), `generations.ts` nếu cần.
- Không sửa `contracts/`, `@ugc/core`, worker, route (nếu cần đổi ngoài → Ghi chú + báo).

## Việc cần làm
- `reserve`: nếu insert ledger lỗi sau khi debit → best-effort `credit()` hoàn lại rồi throw lỗi gốc (không để balance mất mà không có ledger).
- `createGenerationWithReserve`: bọc cả `reserve` trong cùng khối bù (reserve lỗi hoàn toàn → không đổi gì; insert generation lỗi → compensate như hiện tại).
- `refund` idempotent theo `(generationId, type=refund)`: nếu đã có ledger refund cho generation → trả bản cũ, không cộng lần 2. Thứ tự: ghi ledger intent/kiểm tra trước, `$inc` sau; ghi rõ rủi ro còn lại (crash giữa 2 bước) trong Ghi chú.
- Ghi tài liệu rủi ro còn lại + hướng nâng cấp (replica set + transaction) ở Ghi chú; **Đức duyệt chấp nhận rủi ro M1** trước khi `done`.

## Definition of Done
- [ ] Test: ledger insert lỗi khi reserve → balance không đổi (100 → 100).
- [ ] Test: gọi refund 2 lần cùng generationId → cộng đúng 1 lần.
- [ ] Test hiện có của T-015 `documents existing DB debit loss…` cập nhật thành khẳng định đã sửa.
- [ ] build + test pass; T-015 gỡ `blocked`.
- [ ] Đức duyệt rủi ro còn lại.

## Ghi chú
- Phương án đầy đủ (exactly-once) cần replica set + transaction hoặc contract-change thêm settlement ID — chưa làm ở M1.

## Log
- 2026-12-17 · PM tạo từ blocker T-015.
