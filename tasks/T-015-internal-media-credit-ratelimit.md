---
id: T-015
title: Internal media jobs + credit + rate limit
phase: P1
track: backend
status: review
assignee: api-dev2
depends_on: [T-014, T-030]
contracts: [06-internal-api, 02-data-model, 07-queue-jobs, 10-video-provider]
estimate: 2.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Cổng duy nhất để agent xin gen video — kiểm soát credit, rate limit, 1 generation/run.

## Nội dung
- `POST /internal/media/jobs`: đúng thứ tự kiểm tra ở contract 06 → `estimateCost` (từ `@ugc/providers`) → reserve credit atomic → insert generation (duplicate → compensate + 409) → enqueue `media.video` (jobId = generationId) → emit `status video/running` → 202.
- Giới hạn model: duration/aspect/số ảnh theo `listVideoModels()`; model không có giá → 400.
- Rate limit: Redis `INCR`/`EXPIRE` theo phút toàn cục `RATE_VIDEO_PER_MIN` → `429` + `retryAfterSec`.
- `GET /internal/media/jobs/:jobId` → `GetMediaJobRes`.
- Service `credit.ts`: `reserve`, `finalize(actualCost)`, `refund` (dùng repo T-005).
- Test: hết credit → 402 không tạo generation; gọi 2 lần cùng run → 409 và số dư không đổi; quá rate → 429.

## Phạm vi
`source/apps/api/src/routes/internal/media.ts`, `source/apps/api/src/services/credit.ts`, `source/apps/api/src/services/rate-limit.ts`, `source/apps/api/src/services/generations.ts`.

## Definition of Done
- [x] Ledger có `reserve` cho mọi generation được tạo.
- [ ] Không có đường nào làm số dư âm hoặc mất credit khi lỗi.
- [ ] Test pass.

## Ghi chú
- Đã sửa `routes/internal/index.ts` để mount media routes theo quyền được giao; không sửa `server.ts`, db/core/contracts/worker.
- POST/GET dùng schema `@ugc/core`; queue payload cũng validate. Model không có giá bị chặn trước rate limit; `estimateCost` dùng config đã parse, không đọc env trực tiếp.
- 2026-12-17: blocker credit (reserve mất tiền khi ledger lỗi, refund không idempotent) đã được T-904 xử lý (đang `review`, chờ Đức duyệt rủi ro còn lại); test `documents existing DB debit loss…` đã đổi thành khẳng định 100 → 100. PM quyết định đổi status.
- Dùng `createGenerationWithReserve` của T-005: debit có điều kiện, unique runId, bù khi insert generation lỗi. `credit.ts` đã đủ reserve/finalize/refund từ T-016, giữ nguyên.
- Enqueue lỗi: CAS chỉ `queued → failed` rồi refund; nếu worker đã claim/terminal thì worker giữ quyền settlement, không hoàn hai lần. Giá 0 không gọi refund(0). Lỗi emit sau enqueue không hủy job.
- **Blocked — chưa đạt DoD không mất credit:** repo `packages/db/src/repositories/credit.ts` debit trước insert ledger (`reserve`, dòng 94–98). Ledger insert lỗi để lại balance đã trừ nhưng không có generation/ledger. `createGenerationWithReserve` gọi reserve ngoài try nên không khôi phục nhánh này.
- **Blocked — recovery chưa bền vững:** refund tăng balance trước insert ledger; lỗi phản hồi có thể xảy ra sau commit. Terminal marker trước refund cũng để lại generation failed chưa được hoàn nếu refund lỗi. Không blind retry/refund vì có thể hoàn hai lần. T-016 có cùng giới hạn settlement; ngoài phạm vi T-015.
- Bằng chứng dùng repo thật trên collection double trong `routes/internal/media.test.ts`: `documents existing DB debit loss when reserve ledger insertion fails` (100 → 92, không ledger/generation); `logs failed enqueue settlement for reconciliation rather than blind retry/double refund` (failed, balance 92). Test ghi nhận lỗi hiện hữu, không coi đó là đạt DoD.
- Recovery nhỏ nhất **không đổi schema**: task riêng dùng Mongo transaction cho account + ledger + generation/terminal settlement; cần chuyển Mongo standalone sang replica set, là thay đổi hạ tầng/contract triển khai phải được duyệt. Với standalone hiện tại, đối soát thủ công chỉ giảm tác hại, không chứng minh exactly-once.
- Recovery giữ **standalone**: cần task contract-change cho operation/settlement ID + trạng thái recovery bền vững, idempotency marker cùng document account và reconciler; generation/ledger ghi idempotent theo ID. Marker rời account không đủ loại bỏ cửa sổ debit đã commit nhưng mất ACK. PM quyết định task sau khi review bằng chứng.

## Log
- 2026-12-17 (api-dev2): thêm POST/GET internal media, limiter Redis theo phút, enqueue BullMQ đúng jobId/options, kiểm tra model/ảnh/run, bù lỗi insert/enqueue và test cạnh tranh. Chưa commit.
- Kiểm tra riêng media/rate-limit/credit: 28 tests pass (26 mới + 2 credit có sẵn). API build + typecheck pass. Full API: 147 pass, 1 skip, 1 fail do T-013 đồng thời đăng ký trùng `GET /api/projects/:id/events` trong server skeleton test; không thuộc T-015 và không sửa ngoài phạm vi.
- Giữ `status: blocked`, `completed: null`; không chuyển review khi DoD credit chưa đạt. Coordinator xác nhận tách sửa durable recovery sang task riêng.
