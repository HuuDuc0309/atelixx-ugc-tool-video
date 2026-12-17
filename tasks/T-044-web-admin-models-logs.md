---
id: T-044
title: Admin — model, log generations, credit
phase: P1
track: web
status: review
assignee: web-dev3
depends_on: [T-040]
contracts: [05-rest-api-admin, 13-ui-ux]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
So sánh chất lượng theo model LLM / model video / phiên bản template; quản lý cấu hình agent và credit.

## Nội dung
- `app/admin/agent`: sửa `config/agent.json` (default model dropdown từ 9router, maxTurns, extraSystemPrompt), link mở dashboard 9router (`http://localhost:20128/dashboard`), danh sách model video + trạng thái `configured`.
- `app/admin/generations`: bảng log (template, version, model video, model LLM, trạng thái, chi phí, thời gian), filter; chi tiết: master prompt (copy được), ảnh tham chiếu, input khách, video player. Chế độ so sánh 2 generation cạnh nhau.
- `app/admin/credit`: số dư + form điều chỉnh.
- Nav admin chung (Templates · Files · Agent · Generations · Credit).

## Phạm vi
`source/apps/web/app/admin/agent/**`, `app/admin/generations/**`, `app/admin/credit/**`, `app/admin/layout.tsx`, `components/admin/generations/**`.

## Definition of Done
- [x] Xem được master prompt + video của mọi lần gen. (bảng log + drawer chi tiết: master prompt copy được, ảnh tham chiếu, input khách, video player; chế độ so sánh 2 lượt)
- [x] Đổi default model → lần gen sau log `agentModel` mới. (UI ghi `config/agent.json` qua `PUT /api/admin/files`; api đọc file lại mỗi lần chạy: `readAgentConfig()` → `resolveAgentModel()` ở `runs.ts:70` → `runs.start(agentModel)` → `generations.agentModel`. T-021 chạy thật đã log `agentModel: "chang-chanh"` đúng `config/agent.json`.)

## Ghi chú
- **Credit đọc số dư:** contract 05 **không có** endpoint admin đọc số dư (chỉ `POST /api/admin/credit/adjust` trả `{ balance }`). Số dư lấy từ `GET /api/credit` (contract 04) — cùng tài khoản `'default'`, M1 một tài khoản. Nếu muốn endpoint admin riêng phải tạo task `contract-change` (T-9xx). Đọc lỗi không chặn form: form vẫn điều chỉnh được, response adjust trả số dư mới.
- **Mock** (`lib/mock/mock-api.ts`, ngoài phạm vi) đã đủ method cho 3 màn mới: `readFile/writeFile/listLlmModels/listVideoModels/listGenerations/getGeneration/adjustCredit/getCredit`. Chỉ thiếu nội dung file `config/agent.json` cho `readFile` (mock trả chuỗi rỗng → form hiện mặc định, lưu được); không cần sửa để build/mock chạy.
- **9router dashboard:** hằng `ROUTER_DASHBOARD_URL` trong `app/admin/agent/agent-config.ts` (`http://localhost:20128/dashboard`, đúng contracts/11 §88) — đổi 1 chỗ nếu port khác.
- **Generation detail:** ảnh tham chiếu dùng `referenceImages[].url` (contract 05) → `mediaUrl()`; video dùng `videoUrl`; input khách = `inputValues` + `note`; thêm `messages` (drawer). Cursor dùng `nextCursor` (ISO `createdAt`), filter `templateSlug/model/agentModel/status`.
- `components/admin/admin-nav.tsx` (ngoài phạm vi) đã có sẵn 5 link từ T-043 — không sửa; chỉ bỏ comment "T-044" ở `app/admin/layout.tsx`.
- Theo CLAUDE.md: **không viết test cho frontend/admin**; kiểm bằng typecheck + `next build` + bộ test cũ.

## Log
- 2026-12-17 web-dev3: `app/admin/agent` (model mặc định từ `/llm-models`, maxTurns, extraSystemPrompt, link 9router, bảng model video + `configured`), `app/admin/generations` (bảng log + filter + cursor "Tải thêm" + drawer chi tiết + so sánh 2 lượt), `app/admin/credit` (số dư + form điều chỉnh), `components/admin/generations/**`. Typecheck + build (10 routes) + test 119/119 pass.
- 2026-12-17 web-dev3 (hoàn tất sau gateway error): credit bỏ phụ thuộc cứng vào số dư (form không còn disable khi đọc số dư lỗi, nút "Thử lại" trong card số dư, ghi rõ nguồn `GET /api/credit`); agent settings thêm trạng thái "Đang tải…" riêng cho bảng model video, đọc `config/agent.json` 404 → mặc định để lưu lần đầu; generations list xoá dòng cũ khi filter lỗi, Escape đóng drawer. `tsc --noEmit` + `next build` pass.
