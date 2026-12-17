---
id: T-904
title: "Fix: credit reserve/refund không mất tiền khi ledger insert lỗi (M1 pragmatic)"
phase: P1
track: db
type: fix
status: review
assignee: db-dev
depends_on: [T-015]
contracts: [02-data-model]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Test: ledger insert lỗi khi reserve → balance không đổi (100 → 100).
- [x] Test: gọi refund 2 lần cùng generationId → cộng đúng 1 lần.
- [x] Test hiện có của T-015 `documents existing DB debit loss…` cập nhật thành khẳng định đã sửa.
- [x] build + test pass; T-015 gỡ `blocked` (PM đổi status T-015 — task này chỉ thêm ghi chú).
- [ ] Đức duyệt rủi ro còn lại.

## Ghi chú
- Phương án đầy đủ (exactly-once) cần replica set + transaction hoặc contract-change thêm settlement ID — chưa làm ở M1.
- Đã làm (không đổi schema/index/contract):
  - `reserve`: debit → ghi ledger; ledger lỗi → best-effort `credit()` hoàn lại rồi throw lỗi gốc. Nếu hoàn lại cũng lỗi: lỗi gốc vẫn được throw, lỗi bù gắn vào `err.compensationError` (không enumerable) để tầng api log đối soát.
  - `createGenerationWithReserve`: `reserve` nằm trong cùng khối try; reserve lỗi → không refund (reserve tự bù). Insert generation lỗi → refund như cũ; nếu refund lỗi thì giữ lỗi gốc (vd. `GENERATION_EXISTS` → 409) + `compensationError` (trước đây lỗi refund đè lỗi gốc).
  - `refund` có `generationId`: idempotent theo `(generationId, type='refund')` — kiểm tra có sẵn → ghi ledger intent → kiểm tra claim (`findOne` sort `$natural`, bản chèn sớm nhất thắng, các bản song song tự xoá intent) → `$inc` → sửa `balanceAfter`. `$inc` lỗi thì xoá intent để retry được. `refund` không có `generationId` (bù khi chưa có generation) không idempotent được (không có khoá).
- Rủi ro còn lại (cần Đức duyệt):
  1. Process crash giữa "ghi ledger refund" và `$inc` → ledger có refund nhưng balance chưa cộng (khách bị hoàn thiếu, KHÔNG bị hoàn dư); retry sẽ thấy ledger và bỏ qua. Cần đối soát từ ledger.
  2. Process crash giữa `debit` và ghi ledger reserve (reserve) → mất `cost` không có ledger; không bù được vì không còn code chạy.
  3. Bù lỗi (Mongo sập đúng lúc) → balance lệch, chỉ có `compensationError` trên lỗi; api chưa log trường này (ngoài phạm vi, route/service).
  4. Race `$natural`: dựa vào thứ tự chèn của WiredTiger; không có unique index nên không đảm bảo tuyệt đối. Idempotency chỉ theo `generationId`+`refund`; refund chênh lệch của `deduct` (cùng generationId) cũng được tính là refund đã có.
  5. `deduct()` (success settlement) chưa được làm lại tương tự (ngoài DoD): vẫn `deduct` ledger → `$inc` → refund ledger, không idempotent.
- Hướng nâng cấp: Mongo replica set + transaction, hoặc contract-change thêm settlement ID / unique index `{generationId, type}` trên `credit_ledger`.
- Test harness `media.test.ts`: ngoài test repro, thêm `findOne/updateOne/deleteOne` cho double `credit_ledger` (refund mới cần). Build/test api có lúc báo `ERR_DLOPEN_FAILED` (paging file) khi nạp `sharp` do máy thiếu RAM — chạy lại thì pass, không liên quan code.

## Log
- 2026-12-17 · PM tạo từ blocker T-015.
- 2026-12-17 (db-dev): sửa `credit.ts` (reserve bù, refund idempotent), `repositories/index.ts` (createGenerationWithReserve). Thêm 5 test Mongo thật trong `packages/db/src/index.test.ts`; cập nhật test T-015. `@ugc/db` build + 32 test pass; `@ugc/api` build/typecheck pass, test pass (server.test + media.test chạy lại 30 pass). Chuyển `review`, chờ Đức duyệt rủi ro.
