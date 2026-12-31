---
id: T-955
title: "Fix RapidStory HappyWan cost units and USD display"
phase: P2
track: backend
type: fix
status: review
assignee: claude
depends_on: [T-947]
contracts: [02-data-model, 05-rest-api-admin, 10-video-provider, 14-voice-and-video-service]
estimate: 3h
started: 2026-12-31
completed: 2026-12-31
---

## Mục tiêu

Đảm bảo chi phí RapidStory HappyWan được hiểu là VND/token (1 credit = 1 VND), quy đổi sang USD chỉ khi hiển thị/ghi breakdown USD, và credit luôn được tính bằng VND. Không để số credit nội bộ bị hiển thị như USD.

## Nội dung

- Xác định và sửa nguồn sai đơn vị trong adapter/provider cost, settlement, API DTO và admin debug/run output.
- Dùng cấu hình FX VND/USD hiện có hoặc bổ sung cấu hình an toàn; không đọc hoặc commit env thật.
- Bổ sung hồi quy cho provider cost, voice/video/total breakdown, credit settlement và UI formatter.

## Phạm vi

- `source/packages/core/src/**` (cost/FX schemas, constants, DTO nếu cần) và tests.
- `source/packages/providers/src/rapidstory*.ts` và tests.
- `source/packages/shared/src/config.ts` và tests; `env/api.env.example` nếu cần.
- `source/apps/api/src/**` cost/credit settlement, DTO/admin debug output và tests.
- `source/apps/admin/components/admin/debug/**`, `source/apps/admin/components/admin/generations/**` và tests liên quan.
- Không sửa task của track khác, không đọc/sửa env thật, không commit/push.

## Definition of Done

- [x] RapidStory token/VND cost không bị coi là USD; provider cost/API lưu đúng currency/đơn vị.
- [x] `1 credit = 1 VND`; credit reserve/finalize/voice charge dùng số VND; USD display dùng FX cấu hình.
- [x] Admin debug/run output và generation detail/list hiển thị USD đúng, có nhãn đơn vị rõ ràng; không hiển thị credit như USD.
- [x] Có test hồi quy cho ví dụ 26,432.055 VND + 0.07018 USD và tổng/credit tương ứng.
- [x] Build/typecheck/test các package liên quan đạt.

## Bổ sung 31/12: giá nhập/hiển thị bằng USD, tỉ giá 26000

Quyết định của user, thay các điểm tương ứng ở trên:

- Một tỉ giá duy nhất: `CREDIT_PER_USD` = 26000 (mặc định). RapidStory: `tokens_charged / CREDIT_PER_USD`.
- `VIDEO_PRICING` là USD/giây; api quy ra credit (`USD × giây × CREDIT_PER_USD`) khi estimate/reserve/trừ. Ví vẫn là credit (VND).
- Api không khởi động nếu có giá > 10 USD/giây (env còn theo thang credit cũ). Vẫn giữ chặn `CREDIT_PER_USD` < 10000.
- Admin hiển thị giá model, chi phí ước tính/thực tế bằng USD; số dư và số cộng credit giữ VND (không thêm gợi ý "≈ $").
- Bản ghi cũ: chỉ RapidStory mới tính lại từ VND; model khác trước đây là 1000 credit = 1 USD nên giữ nguyên USD.
- Phạm vi mở thêm: `apps/admin/app/agent/**`, `apps/admin/lib/mock/**`, `apps/api/src/routes/internal/**`.

- [x] Đạt các điểm trên, build/typecheck/test đạt.

## Ghi chú

- T-947/T-948 là tiền đề (chưa commit ở checkout chính lúc làm task).
- **Contract cần cập nhật (chờ Đức duyệt, chưa sửa `contracts/`):**
  - 00, 10, 11, 14: 1 credit = 1 VND; `CREDIT_PER_USD` = tỉ giá VND/USD, mặc định 26000, api từ chối giá trị < 10000.
  - 10, 11: `VIDEO_PRICING` là USD/giây, tối đa 10; bỏ gợi ý `× 1000`; `estimatedCost = credit(USD/giây × giây × CREDIT_PER_USD)`.
  - 10: RapidStory trả `providerCost = tokens_charged / CREDIT_PER_USD` (USD).
  - 05 (và 10): `VideoPricingMetadata.internal.unit` = `'USD'`; DTO generation log + debug status thêm `estimatedCostUsd?`, `actualCostUsd?`.
- **Việc của người vận hành:** sửa `env/api.env` thật (`CREDIT_PER_USD=26000` hoặc xoá dòng; `VIDEO_PRICING` theo USD/giây như file mẫu), rebuild api + admin.
- **Chờ chốt:** `NEW_USER_CREDIT=5000` và `DEFAULT_CREDIT_BALANCE=100000` là VND (video RapidStory 480p 15s = 26.325).
- Số dư và ledger cũ không được quy đổi lại.
- **Giới hạn:** bản ghi trước T-955 của model khác RapidStory mà không có `providerCost` lẫn `costs` (mẫu không giọng đọc, hoặc lỗi) không phân biệt được thang cũ, admin hiện USD nhỏ hơn thực 26 lần.

## Log

- 31/12: nguyên nhân: `CREDIT_PER_USD=1000` nên `videoUsd = credit / 1000` (26.432,055 VND hiện thành $26.432055); giọng đọc cũng chỉ bị trừ $×1000 credit.
- Sửa: tỉ giá mặc định 25920; helper `creditToUsd`/`usdToCredit`; bản ghi cũ được tính lại lúc đọc (`displayGenerationCosts`, không sửa DB); RapidStory báo cost thật từ `tokens_charged`; admin ghi rõ "credit (VND)".
- Ví dụ: video $1.019755 + giọng $0.07018 = $1.089935; giọng trừ 1.819,0656 VND.
- Test: core 175/175, shared 41 (4 skip), providers 155/155 (test ffprobe cần timeout > 5s), api 504 pass + 1 test fixture đã sửa và chạy lại (debug + admin 48/48), admin 96/96; typecheck core/shared/providers/api/admin/agent-service đạt.
- 31/12 (bổ sung): tỉ giá 26000; `VIDEO_PRICING` USD/giây; admin hiện USD (`generationCostsUsd`). Ví dụ 26,432.055 VND = $1.016618 + giọng $0.07018 = $1.086798 (giọng trừ 1.824,68 VND).
- Test: core 181/181, shared 41 (4 skip), providers 161/161, api 522 pass (1 skip), admin 101/101, agent-service 318/318; typecheck các package đạt.
