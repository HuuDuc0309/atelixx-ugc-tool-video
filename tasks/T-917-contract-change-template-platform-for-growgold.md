---
id: T-917
title: "Contract-change: nền tảng template cho bộ Grow Gold — ảnh cố định, ô chọn, giới hạn prompt theo model, ngày hiện tại"
phase: P1
track: backend+web
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-910, T-913, T-916]
contracts: [01-template, 03-data-model-or-02, 05-rest-api-admin, 09-agent-mcp-tools, 10-video-provider]
estimate: 10h
started: 2026-12-21
---

## Bối cảnh
Gói demo `temp/resources/templates/TEMPLATES_DEMO_V7` (UGC / Retailer / Promo, skill + prompt chuẩn) cần tích hợp. PM + người dùng đã chốt: **1 project = 1 video = 1 lần gen**, không nối clip; prompt gửi **nguyên văn đầy đủ** (prompt chính + phần phủ định) dạng `.md` cho mọi model (JSON chỉ dành cho VEO — chưa làm); audio để M2+; phụ đề/font không làm. Task này làm **phần nền tảng** (T-918 lo chạy script Python của skill, T-919 lo nội dung 4 template + 3 skill).

## Việc cần làm

### 1. Ảnh tham chiếu cố định trong template (`fixedReferences`)
- `template.json` thêm `fixedReferences?: { key, file, label, role }[]`: ảnh nằm trong thư mục template (`file` = tên file, jpg/png/webp), `role` = mô tả ngắn tiếng Anh cho agent (vd "size reference: the 4-pack held in a real adult hand"), `label` tiếng Việt cho admin. Hợp lệ: file tồn tại (api kiểm tra như `cover`), key không trùng `textFields/imageSlots`.
- `imageSlots` **được phép rỗng** (hiện min 1 trong schema) và `min` có thể 0; template chỉ có ảnh cố định vẫn hợp lệ.
- Tổng số ảnh tham chiếu (cố định + khách) ≤ giới hạn của **model đã chọn** (`VideoModelInfo.inputs.images.maxCount`/`maxRefImages`); nâng `MAX_REF_IMAGES` toàn cục lên 10 (hiện 6) và kiểm theo model khi lưu template và khi submit.
- `GET /internal/projects/:id/context` (và DTO `ProjectContextDto`) trả thêm danh sách ảnh cố định: `id` dạng `fixed:<key>`, `label`, `role`; ảnh khách giữ id hiện tại. Agent biết vai trò từng ảnh.
- `generate_video`: `referenceImageIds` nhận id ảnh khách **và** `fixed:<key>`; thứ tự mảng = thứ tự Image 1..N gửi cho model (xác nhận adapter Higgsfield/Tein/Gemini giữ thứ tự). Bỏ ràng buộc `min(1)` nếu template chỉ có ảnh cố định vẫn ≥1 ảnh sau gộp. Worker `media.video` đọc ảnh cố định từ workspace (api có mount rw), không từ MinIO; ảnh không tồn tại → lỗi INVALID_PARAMS rõ ràng.
- Admin editor template: khu "Ảnh cố định": thêm/xoá/đổi ảnh (upload như cover, một bước), sửa `label`/`role`. Màn khách **không** hiện ảnh cố định. Xoá template (T-916) đã xoá cả thư mục nên không đổi.

### 2. Ô chọn (`select`) trong `textFields`
- `TextField` thêm `type: 'text' | 'select'` (mặc định `text`, tương thích ngược) và `options?: { value, label }[]` (select bắt buộc 2–12 option, giá trị ≤ maxLength). Validate khi lưu template + khi submit (giá trị phải thuộc options). Context cho agent: label + value chọn.
- Admin editor: cấu hình loại ô + danh sách option; modal khách (web) hiển thị `<select>` đơn giản (dark theme, tối giản); màn Chạy thử (debug) cũng hỗ trợ.

### 3. Giới hạn prompt theo model
- `generate_video.prompt` max nâng từ 4000 lên trần toàn cục **25.000**; api kiểm theo model của template (`VideoModelInfo.prompt.maxChars`; `null` → dùng 20.000) và trả lỗi tool rõ ràng (có số ký tự tối đa) để agent rút gọn. Adapter/DTO/web cập nhật nơi đang dùng `MAX_PROMPT_CHARS`.
- Prompt gửi đi là **một chuỗi duy nhất**: agent tự gộp prompt chính + phần "Negative prompt:"; không thêm tham số phủ định riêng.

### 4. Ngày hiện tại cho agent
- Đưa `today` (YYYY-MM-DD, múi giờ Asia/Ho_Chi_Minh) vào user prompt/context do agent-service dựng (kiểm tra hiện đã có chưa; nếu có thì chỉ cần xác nhận), để skill chạy `--date`.

### 5. Contract + khác
- Cập nhật contracts 01 (template: fixedReferences, select, imageSlots rỗng), 02 (nếu cần), 05, 09 (context, generate_video), 10 (prompt limit theo model), README changelog; `CONTRACT_VERSION` → 7.
- Giữ tương thích ngược: template cũ (không `fixedReferences`, không `type`) chạy như trước.

## Phạm vi
`contracts/**`, `source/packages/core/src/**` (+ test), `source/packages/providers/src/**` (+ test; chỉ nếu cần để giữ thứ tự ảnh/giới hạn), `source/packages/db/src/**`, `source/apps/api/src/**` (+ test), `source/apps/agent-service/src/**` (+ test; không đổi quyền công cụ — việc đó thuộc T-918), `source/apps/admin/**`, `source/apps/web/**` (chỉ phần render `select` trong modal/form khách; tối giản).

## Definition of Done
- [x] Template có `fixedReferences` + không ô ảnh khách vẫn chạy end-to-end (debug stub): agent thấy ảnh cố định (id `fixed:*`, role) và gọi `generate_video` thành công; worker đọc ảnh từ workspace. _(Kiểm bằng test từng đoạn: context API trả `fixedReferences`; `POST /internal/media/jobs` nhận `fixed:*`; worker đọc file thật từ thư mục work_space tạm, giữ thứ tự. Chưa chạy tay qua docker/LLM thật — PM chạy thử 1 lượt debug stub sau khi rebuild.)_
- [x] `select` cấu hình được trên admin, hiển thị ở modal khách và màn Chạy thử, validate đúng.
- [x] Giới hạn prompt theo model; prompt dài (≈ 10.000 ký tự) qua được với model cho phép, bị từ chối rõ ràng khi vượt.
- [x] `today` có trong context agent (user prompt, dòng đầu `Hôm nay: YYYY-MM-DD (Asia/Ho_Chi_Minh)`).
- [x] Tương thích ngược với 4 template hiện có (counter-promo, simple-showcase, test, test123). _(Trong repo chỉ còn `simple-showcase` + bản git của `counter-promo`: cả hai parse đúng schema mới; mọi field mới có default.)_
- [x] build + typecheck + test pass (core, db, providers, api, agent-service, admin, web; thêm shared).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ 1 subagent; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/**`, `work_space/rules/**`, `work_space/templates/**` (dữ liệu của người dùng; template tạm của chính bạn thì phải dọn sạch kể cả `.versions`). Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart. Không kill hàng loạt tiến trình.
- Giữ line ending **LF** (file vốn CRLF thì giữ CRLF; kiểm bằng python đếm b'\r\n'). Không viết test frontend mới trừ khi thật cần.
- T-918 (Python/Bash cho skill) và T-919 (nội dung 4 template + 3 skill) làm sau task này.

## Thiết kế đã làm (T-917)
- **`fixedReferences`**: `template.json` top-level `{ key, file, label, role }[]` (default `[]`, ≤ 10). File là tên trơn `*.jpg|png|webp` trong thư mục template (admin đặt `ref-<key>.<ext>`). Key duy nhất chung với `textFields`/`imageSlots`. `imageSlots` được rỗng. Tổng ảnh (`Σ slot.max` + số ảnh cố định) ∈ [`model.minRefImages`, `effectiveMaxRefImages(model)`] khi lưu; ảnh khách + ảnh cố định ≤ cùng giới hạn khi submit (`validateSubmission(..., { fixedCount, maxImages })`) và khi tạo job.
- **Id `fixed:<key>`** (`fixedReferenceId/parseFixedReferenceId`): `ProjectContextDto.fixedReferences[] = { id, key, label, role, mime }`; `generate_video.referenceImageIds` / `CreateMediaJobReq.params.referenceImageIds` nhận id ảnh khách và `fixed:*`, **thứ tự mảng = Image 1..N**, không trùng (400). Api kiểm key có trong template + file còn (`workspace.statFile`) trước khi trừ credit. `generation.referenceImageIds` lưu nguyên mảng.
- **Worker `media.video`**: `Deps.readFixedReference(templateSlug, key)` (nối `Workspace.readFixedReference` ở `bootstrap.ts`) đọc ảnh từ work_space (không MinIO); `Promise.all` giữ thứ tự mảng; lỗi → `ProviderError INVALID_PARAMS` không retry, hoàn credit. Test `providers/reference-order.test.ts` chứng minh Higgsfield (upload song song, kết thúc ngược), Tein, Gemini giữ đúng thứ tự.
- **`select`**: `TextField.type` (default `text`) + `options` 2–12; `selectFieldProblems` (core) dùng cho refine + admin; `validateSubmission` yêu cầu chọn / giá trị ∈ options; web `<select>`, màn Chạy thử `<select>`, admin editor có "Loại ô" + danh sách lựa chọn. User prompt hiện "label (value)".
- **Giới hạn prompt theo model**: `MAX_PROMPT_CHARS` 25 000 (trần); `effectivePromptMaxChars(model) = min(25 000, prompt.maxChars ?? 20 000)` → Gemini 20 000, Wan 3 20 000, Happy Wan 25 000, MAGI-2 15 000. Vượt → 400 `INVALID_PARAMS` (message tiếng Việt nêu số ký tự + giới hạn) trước rate limit/credit. Tool `generate_video` cho gọi lại tối đa 3 lần (`MAX_INVALID_PARAMS_ATTEMPTS`) khi api trả `INVALID_PARAMS` (chưa tạo job); system prompt hướng dẫn rút gọn. `MAX_REF_IMAGES` 6 → 10; context có `videoLimits { maxPromptChars, maxRefImages }` để agent biết trước.
- **`today`**: trước đây chưa có; `buildUserPrompt` thêm dòng đầu `Hôm nay: YYYY-MM-DD (Asia/Ho_Chi_Minh)` (UTC+7 cố định, có test ranh giới ngày).
- **Admin**: card "Ảnh cố định" (thêm/đổi/xoá một bước như cover, sửa tên gọi + vai trò rồi Lưu) — `lib/template-fixed-refs.ts`, `template-fixed-references.tsx`.

## Log
- 21/12/2026: làm xong nền tảng (core/api/agent-service/admin/web + contracts, `CONTRACT_VERSION` → 7). Test: core 89 · db 36 · providers 94 · shared 30(+4 skip) · api 254 (1 skip) · agent-service 70 · admin 76 · web 88; `next build` admin + web OK. Chờ Đức duyệt contract-change; PM commit + rebuild.

## Ghi chú thêm (ngoài phạm vi / để ý)
- `packages/shared/src/config.ts` vẫn khai env `MAX_PROMPT_CHARS` (max 4000) và `MAX_REF_IMAGES` (max 6) — không code nào đọc; ngoài phạm vi T-917 nên chưa sửa (contract 11 đã ghi chú "không còn là giới hạn thật").
- Skill `video-prompt-writing` (work_space/.claude/skills, thuộc T-919) còn câu "under 4000 characters" — cần nâng khi làm T-919, nếu không agent vẫn tự rút xuống 4000.
- Tein 720p chỉ nhận ≤ 9 ảnh: template lưu theo trần 10 của MAGI-2; adapter vẫn chặn 720p > 9 ở lúc gen (lỗi `INVALID_PARAMS`).
- Ảnh cố định đọc theo template **hiện tại** lúc worker chạy (sửa ảnh giữa lúc job đang xếp hàng sẽ dùng ảnh mới).
