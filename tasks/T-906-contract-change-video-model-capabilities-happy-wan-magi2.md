---
id: T-906
title: "Contract-change: metadata đầy đủ model video + Happy Wan + MAGI-2"
phase: P1
track: media
type: contract-change
status: blocked
assignee: media-dev2
depends_on: [T-030]
contracts: [00-glossary, 01-template, 10-video-provider, 11-env-and-compose]
estimate: 8h
started: 2026-12-18
completed: null
---

## Mục tiêu
Chuẩn hoá catalog model video đủ dữ liệu để Admin biết model nhận gì, giới hạn gì và tính credit thế nào; bổ sung Happy Wan reference-to-video trên Higgsfield và MAGI-2 reference-to-video trên Sandbase.

Nguồn chính thức do Đức cung cấp:
- Happy Wan: `https://open.higgsfield.ai/models/alibaba/happy-wan/reference-to-video/api-reference`
- Wan 3.0: `https://open.higgsfield.ai/models/alibaba/wan-3.0/reference-to-video/api-reference`
- MAGI-2: `https://www.sandbase.ai/models/sandai/magi-2/reference-to-video`

## Nội dung
### 1. Metadata model đầy đủ
Mở rộng `VideoModelInfo`/DTO Admin để mỗi model công bố tối thiểu:
- `provider`, `model`, `label`, `inputMode`.
- Prompt: min/max chars (nếu API công bố; không công bố → `null` + ghi nguồn).
- Input: min/max ảnh, min/max video, max audio; kiểu/mime/size/duration/resolution nếu docs công bố.
- Output: duration cho phép, aspect ratio, resolution, fps/audio, max số output nếu docs công bố.
- Pricing: đơn vị, công thức, biến số (giây/resolution/...), giá credit nội bộ; không giả vờ là USD nếu chỉ là credit app.
- `configured` + tên env bắt buộc (không trả giá trị secret).
- `sourceUrl`, `notes` ngắn để Admin kiểm chứng.

Schema phải biểu diễn được `unknown/not documented` bằng `null`/optional, không tự bịa `0`.

### 2. Wan 3.0 hiện có
- Đối chiếu adapter/model metadata với tài liệu URL trên.
- Bổ sung đầy đủ giới hạn prompt/input/output/pricing formula vào catalog.
- Không làm hỏng model id/config/pricing hiện đang chạy thật.

### 3. Happy Wan (Higgsfield)
- Thêm model `alibaba/happy-wan/reference-to-video` (model path phải xác minh từ docs).
- Dùng chung auth/upload/poll Higgsfield khi request protocol tương thích; tách cấu hình payload theo model, không copy adapter nguyên khối.
- Validate prompt, input media, duration/aspect/output theo docs trước khi gọi paid API.
- Thêm pricing example và test request/poll/download/error.

### 4. MAGI-2 reference-to-video (Sandbase)
- Thêm provider id `sandbase` (hoặc id chính xác docs xác nhận) + adapter riêng.
- Xác minh endpoint, auth, request schema, job polling/webhook, output download, error/retry semantics từ trang do Đức cung cấp và network/docs public liên quan.
- Nếu trang yêu cầu đăng nhập và không thể xác minh endpoint/auth/model id: không bịa adapter; implement catalog entry `configured:false`/placeholder rõ blocker, ghi chính xác dữ liệu còn thiếu vào Ghi chú và để task `blocked`.
- Nếu xác minh đủ: adapter chạy theo interface hiện tại, key chỉ ở api env, agent-service không nhận key.

### 5. Admin
- `/api/admin/video-models` trả metadata mở rộng.
- Màn `/admin/agent` hiển thị giới hạn model gọn, có nguồn/công thức giá.
- Template editor dropdown có Happy Wan/MAGI-2 khi catalog có model; model chưa đủ key ghi `(chưa cấu hình key)`.

## Phạm vi
- `contracts/00-glossary.md`, `contracts/01-template.md`, `contracts/10-video-provider.md`, `contracts/11-env-and-compose.md`, `contracts/README.md`.
- `source/packages/core/src/{enums,provider,dto}.ts` (+ test/export liên quan).
- `source/packages/providers/src/**`, `source/packages/providers/scripts/**` (+ test).
- `source/apps/api/src/routes/admin/**`, `source/apps/api/src/services/workspace-admin.ts` nếu DTO cần map thêm.
- `source/apps/web/app/admin/agent/**`, `source/apps/web/components/admin/template-editor.tsx` (không viết frontend test mới nếu không cần).
- `source/apps/web/lib/mock/**` nếu type bắt buộc.
- `env/api.env.example` — không đọc/sửa `env/api.env` thật.
- `tasks/T-906-*.md`.

## Definition of Done
- [x] Có bảng nguồn → field → giá trị cho Wan 3.0, Happy Wan, MAGI-2; mọi field không xác minh được ghi `null` + lý do. (`contracts/10-video-provider.md` + `source/packages/providers/src/catalog.ts`)
- [x] Core schema/contract biểu diễn đủ prompt/input/output/pricing/config/source metadata.
- [x] Wan 3.0 không regression; adapter test pass.
- [x] Happy Wan có adapter/test (dùng chung auth/upload/poll Higgsfield qua model descriptor).
- [ ] MAGI-2 adapter: **BLOCKED** — chỉ catalog-only (`available:false`), xem Ghi chú.
- [x] Admin API + UI thấy catalog mới và giới hạn đầy đủ.
- [x] `pnpm --filter @ugc/core test`, `@ugc/providers test/build`, api typecheck/test, web typecheck/build/test pass.
- [x] Không có secret trong diff; agent-service không có env provider video.
- [ ] Đức duyệt contract-change.

## Ghi chú
- Đức yêu cầu trực tiếp ngày 2026-12-18; coi là duyệt hướng tích hợp, nhưng vẫn giữ ô review contract cuối.
- Không dùng query-param `utm_source` làm nguồn canonical trong contract; lưu URL sạch.
- Pricing provider (USD/credit/API units) và credit nội bộ là hai lớp khác nhau; metadata phải phân biệt.
- **MAGI-2 blocker (bằng chứng):** docs SandBase công bố `POST/GET https://api.sandbase.ai/v1/run`, Bearer `SANDBASE_API_KEY`, model `sandai/magi-2/reference-to-video`; không có upload API (chỉ public HTTPS URL). PM probe qua Higgsfield path `sand/magi-2/reference-to-video` với key hợp lệ: request hợp lệ 5s + ảnh upload thành công → `403 {"detail":"model_unavailable"}`, không có request_id/charge; control Wan → `400 prompt is required` (auth OK). Cần account được cấp quyền model (hoặc SandBase key riêng + cách đưa ảnh riêng tư thành public URL) rồi mới viết adapter. Hiện `SandbaseVideoProvider.generate()` luôn reject, không HTTP.
- Docs mâu thuẫn/không công bố được lưu `null` + note: ảnh MAGI-2 (20 MiB vs <30 MB), poll interval (10s vs 2s), prompt max Wan 3 / giá Wan 3 / FPS Happy Wan + Wan 3 / số output tất cả.
- Prompt 1–15.000 ký tự và 1 concurrent/account của MAGI-2 lấy từ PM probe (trang SandBase fetch không nêu prompt max).
- Wan 3: bỏ guard 20.000 ký tự (con số lấy từ code cũ, docs không công bố; app đã giới hạn 4.000). Model id/pricing/payload giữ nguyên.
- Happy Wan: `VIDEO_PRICING` mẫu `perSec: 200` trong `env/api.env.example` là placeholder (0,20 USD/s × 1000) — **PM/Đức cần xác nhận hệ số credit**. App chỉ gửi ảnh (`mode: omni_reference`, 1080p, audio off).
- Tooling: Windows MAX_PATH làm vitest lỗi `#module-evaluator` ở worktree path dài; cài với `npm_config_virtual_store_dir_max_length=50`.

## Log
- 2026-12-18 · PM tạo task từ yêu cầu tích hợp catalog đầy đủ + Happy Wan + MAGI-2.
- 2026-12-18 · media-dev2: CONTRACT_VERSION 2; core schema mở rộng; catalog Wan3/Happy Wan/MAGI-2; adapter Higgsfield dùng chung theo descriptor; Sandbase catalog-only; Admin API/UI. Status `blocked` do MAGI-2 `model_unavailable`.
- 2026-12-22 · PM: bật audio cho Higgsfield (Wan 3 + Happy Wan): `generate_audio: true` thay cho `false` (yêu cầu của anh sau khi video Happy Wan câm). Đồng bộ catalog note + contract 10. Giá không đổi trong cấu hình; cần theo dõi chi phí Higgsfield thực tế.
