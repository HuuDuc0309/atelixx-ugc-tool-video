---
id: T-907
title: "Contract-change: giá video động theo độ phân giải + dùng cost do provider trả về"
phase: P1
track: backend
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-906]
contracts: [00-overview, 01-data-model, 10-video-provider, 11-env-and-compose]
estimate: 4h
started: 2026-12-18
---

## Mục tiêu
Hệ số credit hiện cố định theo model (`perSec`), trong khi giá thật đổi theo độ phân giải (vd MAGI-2: $0.048/s 720p, $0.089/s 1080p). Cần:
1. **Giá động theo độ phân giải** khi ước tính/giữ credit.
2. **Nếu provider trả về cost thật thì lấy số đó** để tính credit cuối cùng; không có mới fallback về công thức tính.

## Thiết kế đã chốt (PM, theo yêu cầu của anh)

### 1. Độ phân giải là tham số tạo video (tuỳ chọn)
- `TemplateVideoSchema` thêm `resolution?: string` (không bắt buộc; thiếu = mặc định của provider). Admin chọn trong template, **agent không chọn** → không thêm vào input tool `generate_video`.
- Giá trị hợp lệ lấy từ `VideoModelInfo.output.resolutions` (đã có từ T-906). `validateTemplateAgainstModel`/`checkVideoParams` kiểm tra resolution thuộc danh sách của model khi model có danh sách.
- Lưu vào `generation.params.resolution`; `GenerateVideoInput` thêm `resolution?`; adapter nào hỗ trợ thì truyền cho provider (Higgsfield Wan/Happy Wan có tham số này — đọc `packages/providers/src/higgsfield.ts`); adapter không hỗ trợ thì bỏ qua.
- Web: trong editor template (`template-editor.tsx` / `agent-settings.tsx`) thêm select độ phân giải **chỉ khi model khai báo `resolutions`** (không test frontend trừ khi thật cần, theo CLAUDE.md §9).

### 2. `VIDEO_PRICING` mở rộng, tương thích ngược
Mỗi key `<provider>:<model>` nhận một trong hai dạng (hoặc cả hai):
```json
{"gemini:gemini-omni-1.1-flash": {"perSec": 100},
 "tein:magi-2": {"perSec": 89, "byResolution": {"720p": 48, "1080p": 89}}}
```
- Tra giá: `byResolution[resolution]` nếu có, ngược lại `perSec`; cả hai không có → coi như chưa có giá (400 "Mẫu video này chưa sẵn sàng…" như cũ). Ít nhất 1 trong 2 trường phải có (zod refine).
- `getPricePerSec`/`hasPricing`/`estimateCost` (`packages/providers/src/pricing.ts`) nhận thêm `resolution`. `hasPricing` ở `services/generations.ts` phải truyền resolution của template.
- Metadata catalog (`VideoPricingMetadataSchema.internal`) cập nhật cho khớp: formula `perSec(resolution) * durationSec`, thêm `byResolution`; sửa literal cũ trong core + admin UI bảng giới hạn model.

### 3. Cost do provider trả về
- `GenerateVideoOutput` thêm `providerCost?: { amount: number; currency: 'USD' } | null` (adapter nào nhận được cost thật thì điền; hiện chưa adapter nào có → để `null`/bỏ qua, adapter Tein ở T-908 sẽ điền).
- Env mới `CREDIT_PER_USD` (api only; mặc định `1000`, vì Happy Wan $0.20/s = 200 credit/s): `actualCost = providerCost.amount × CREDIT_PER_USD`. Thêm vào `packages/shared/src/config.ts`, `env/api.env.example`, contract 11.
- `workers/media-video.ts`: nếu có `providerCost` → `actualCost` = số trên (làm tròn theo quy ước của credit — đọc `credit` repo/`deduct` để biết nhận số lẻ hay không; ghi rõ quyết định). Không có → giữ công thức hiện tại (`estimatedCost × durationSec thực / durationSec yêu cầu`).
- Khi `actualCost > estimatedCost` (provider tính nhiều hơn ước tính): **vẫn giao video**, trừ đúng `actualCost`; xem `deduct` xử lý số dư thế nào và ghi rõ hành vi (không được để lỗi trừ tiền làm mất video đã sinh, không gọi provider lần 2, không refund đôi — giữ nguyên ranh giới "ngoài catch" hiện có).
- Lưu `providerCost` (amount+currency) vào document generation để admin đối soát (`GenerationSchema` thêm field tuỳ chọn); hiển thị 1 cột/dòng ở `/admin/generations` nếu rẻ, không bắt buộc.

### 4. Contract
- Tăng `CONTRACT_VERSION` → 3 (đổi shape `VIDEO_PRICING`, `GenerateVideoOutput`, template). Cập nhật contracts 00/01/10/11 (+ contract template nếu có mô tả `video` block) và changelog `contracts/README.md`.
- Cập nhật `env/api.env.example`: ví dụ `VIDEO_PRICING` dùng `byResolution` cho Wan 3 và Happy Wan (theo giá provider trong `catalog.ts`: Happy Wan 480p $0.05 / 720p $0.10 / 1080p $0.20 mỗi giây → ×1000 = 50/100/200; Wan 3 giữ `perSec: 80`) và thêm `CREDIT_PER_USD=1000`. **Không đọc/sửa `env/*.env` thật** — PM tự cập nhật.

## Phạm vi
`contracts/**` (chỉ các file liên quan + README changelog), `env/api.env.example`, `source/packages/core/src/**`, `source/packages/providers/src/{pricing,higgsfield,types,catalog,fake}.ts` (+ test), `source/packages/shared/src/config.ts`, `source/apps/api/src/{services/generations.ts,workers/media-video.ts,routes/admin/**,routes/internal/**}` (+ test), `source/packages/db/**` nếu cần field mới, `source/apps/web/{components/admin/template-editor.tsx,components/admin/agent-settings.tsx,lib/template-draft.ts,lib/mock/**}`.

## Definition of Done
- [x] Contract 00/01/10/11 (+02, 05) + changelog mô tả đúng; `CONTRACT_VERSION` = 3.
- [x] Tra giá theo resolution + fallback `perSec`; test: có/không có `byResolution`, resolution lạ, thiếu cả hai.
- [x] Worker: dùng `providerCost` khi có, fallback công thức khi không; test cả hai nhánh + trường hợp `actualCost > estimatedCost`.
- [x] Template/editor chọn được resolution (chỉ khi model có danh sách); validate theo model.
- [x] Tương thích ngược: `VIDEO_PRICING` kiểu cũ `{perSec}` và template cũ không có `resolution` vẫn chạy.
- [x] build + typecheck + test pass (core, providers, shared, api, db; web typecheck + test components/admin; agent-service typecheck).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Hạn chế: chỉ 1 subagent chạy một lúc; không commit (PM commit); không đụng `CLAUDE.md` và `work_space/.claude/skills/video-prompt-writing/SKILL.md` đang sửa dở.
- T-908 (adapter Tein MAGI-2) phụ thuộc task này.

## Log (18/12/2026, subagent opus)
Quyết định triển khai:
- **Vị trí field**: `template.video.resolution?` (cùng cấp `provider/model/params`, đúng đặc tả), lưu xuống `generation.params.resolution?`. Không thêm vào tool `generate_video` hay `CreateMediaJobReq` (agent không chọn; api đọc từ template).
- **Tra giá**: `byResolution[resolution] ?? perSec ?? chưa có giá`. Resolution lạ (không có trong `byResolution`) rơi về `perSec`; thiếu cả hai → 400 như cũ. Dùng `Object.hasOwn` tránh key prototype. `VIDEO_PRICING` entry refine "ít nhất 1 trong 2".
- **Metadata catalog**: `pricing.internal.formula = 'perSec(resolution) * durationSec'`, thêm `byResolution: Record|null` (registry điền từ env). Admin bảng model hiển thị `720p 48 · 1080p 89 · mặc định 89 credit/giây`.
- **Adapter**: Higgsfield truyền `input.resolution ?? default` (Wan 720p, Happy Wan 1080p — export `HAPPY_WAN_RESOLUTION`) và validate resolution trước upload/submit; Gemini bỏ qua; Fake validate + có option `providerCost` để test.
- **providerCost -> actualCost**: `actualCost = amount x CREDIT_PER_USD` (env mới, mặc định 1000, `DEFAULT_CREDIT_PER_USD` trong core). **Không làm tròn nguyên** vì `credit.deduct`/`reserve`/balance nhận số lẻ (assertAmount chỉ yêu cầu finite >= 0; công thức fallback cũng ra số lẻ); chỉ làm tròn 6 chữ số thập phân để bỏ nhiễu float (0.07 x 1000 = 70.00000000000001 -> 70, tránh báo "vượt ước tính" giả). `providerCost` sai định dạng (âm/NaN/không phải USD) bị bỏ qua + warn, dùng công thức cũ (không bao giờ làm hỏng video đã trả tiền).
- **actualCost > estimatedCost**: giữ nguyên hành vi `deduct` hiện có — KHÔNG trừ thêm quá khoản đã reserve (balance không được âm, không thể trừ thêm một cách guarded sau khi đã giao video). Video vẫn giao, provider chỉ gọi 1 lần, không refund. `generation.actualCost` + `generation.providerCost` lưu số thật (không cắt) để đối soát, ledger note ghi `over estimate, not charged`, worker log warn. Hệ quả: chênh lệch do provider tăng giá sau khi reserve là khoản lỗ của hệ thống.
- **Settlement**: cấu trúc "settlement ngoài catch" giữ nguyên; thêm test provider cost vượt ước tính + finalize lỗi không gọi provider lần 2/không refund.
- **DB**: `generations.insert` ghi `providerCost: null`; `markSucceeded` nhận/lưu `providerCost`.
- **Web**: select "Độ phân giải" trong `template-editor.tsx` chỉ hiện khi model khai báo `output.resolutions` (tuỳ chọn "Mặc định của model", đổi model thì giữ nếu hợp lệ, bỏ nếu không); `template-draft.ts` normalize + validate (`video.resolution`); `generation-detail.tsx` hiện resolution + chi phí NCC (USD) nếu có; bảng model admin (`app/admin/agent/agent-settings.tsx`, không phải `components/admin/agent-settings.tsx` như ghi trong phạm vi) hiện giá theo resolution. Không viết test frontend mới.
- `env/api.env.example`: Happy Wan `perSec:200` (khớp mặc định 1080p) + `byResolution {480p:50,720p:100,1080p:200}`; Wan 3 giữ `perSec:80`; thêm `CREDIT_PER_USD=1000`. `env/api.env` thật PM tự cập nhật.
Điểm chưa chắc / cần Đức xem:
- Chưa có adapter nào trả `providerCost` (T-908 Tein sẽ điền) nên nhánh providerCost chỉ được kiểm bằng test unit/fake.
- Template có `resolution` mà admin đổi sang model khác: editor tự bỏ resolution không hợp lệ, nhưng file template.json sửa tay vẫn bị validate khi lưu (422) / khi tạo job (400).
- Model có `byResolution` nhưng không `perSec` và template không đặt resolution -> 400 "chưa sẵn sàng" (cố ý, vì không biết mặc định provider).
