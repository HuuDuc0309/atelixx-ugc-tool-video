---
id: T-916
title: "Admin: xoá template (API + nút) — dọn sạch thư mục template, bản sao lưu và dữ liệu liên quan trong work_space"
phase: P1
track: backend+web
type: contract-change
status: in_progress
assignee: subagent (sonnet)
depends_on: [T-905, T-909]
contracts: [05-rest-api-admin, 01-template]
estimate: 4h
started: 2026-12-21
---

## Mục tiêu
Hiện admin chỉ tạo/sửa template, chưa xoá được mẫu cũ. Thêm **API xoá template** và **nút xoá** trong admin, **dọn sạch** template khỏi work_space của agent (agent-service mount `ro`, api mount `rw` nên việc xoá do `api` làm).

## Yêu cầu
### API (`apps/api`)
- `DELETE /api/admin/templates/:slug` (contract 05, route thêm mới — cập nhật contract 05 + changelog `contracts/README.md`, không đổi `CONTRACT_VERSION` nếu chỉ thêm route).
- Xoá **toàn bộ** `work_space/templates/<slug>/` (template.json, instructions.md, cover, preview, ảnh mẫu theo ô, mọi file khác trong thư mục).
- Xoá luôn **bản sao lưu** của template đó: mọi thứ liên quan `<slug>` trong `work_space/.versions/**` (đường dẫn `templates/<slug>/...`) và các dòng tương ứng trong collection `workspace_versions` (Mongo). Không đụng bản sao lưu của template khác hay file dùng chung.
- **Không** xoá tài nguyên dùng chung: `work_space/.claude/skills/**`, `work_space/rules/**`, `config/agent.json`. Nếu template tham chiếu skill/rule thì chỉ bỏ cùng thư mục template; trả về trong response danh sách skill/rule mà template từng tham chiếu để UI nhắc "còn dùng chung" (không bắt buộc xoá).
- An toàn:
  - Validate `slug` (cùng quy tắc tạo template), chặn path traversal; chỉ xoá đúng thư mục template trong workspace root.
  - **Chặn xoá** khi còn project đang chạy dùng template đó (project `running` hoặc run `queued|running`) → lỗi `INVALID_PARAMS`/409-tương-đương với thông báo tiếng Việt rõ ràng (dùng mã lỗi hiện có).
  - Yêu cầu xác nhận: body `{ confirmSlug }` phải trùng `slug` (chống xoá nhầm); thiếu/sai → 400.
  - Xoá an toàn: đổi tên thư mục sang tên tạm trong cùng workspace rồi xoá, để không để lại thư mục dở dang; lỗi giữa chừng thì báo lỗi và không làm hỏng template khác.
  - `templateVersion` / cache workspace (nếu có) phải được làm mới để `GET /api/templates` không còn trả template đã xoá ngay lập tức.
- Response: `{ slug, removedFiles, removedBackups, sharedRefs: { skills: string[], rules: string[] } }`.
- **Project cũ giữ nguyên** trong Mongo (lịch sử video của khách, kể cả project debug) — KHÔNG xoá project/generation/video. Kiểm tra màn khách (`/videos`, `/project/[id]`) và API đọc project **không crash** khi template đã mất (dùng `title`/dữ liệu đã lưu; chỗ nào cần template thì degrade nhẹ nhàng). Sửa nếu có lỗi.

### Admin UI (`apps/admin`)
- Nút **"Xoá mẫu"** ở danh sách template và editor (màu cảnh báo). Bấm → hộp thoại xác nhận: mô tả ngắn những gì sẽ bị xoá (số file, số bản sao lưu — lấy từ API xem trước nếu dễ, hoặc nói chung), ô nhập lại **slug** để bật nút xác nhận. Thành công → toast, làm mới danh sách (và quay về `/templates` nếu đang ở editor). Lỗi (đang có project chạy…) → thông báo tiếng Việt.
- Nếu response có `sharedRefs` không rỗng → toast phụ: "Kỹ năng/quy tắc dùng chung vẫn còn: …".

## Phạm vi
`contracts/05-rest-api-admin.md`, `contracts/README.md`, `source/packages/core/src/dto.ts` (+ test; DTO request/response), `source/packages/db/src/**` (xoá `workspace_versions` theo slug nếu cần repo method), `source/apps/api/src/{routes/admin/templates.ts,services/workspace-admin.ts,workspace/**}` (+ test), `source/apps/web/**` chỉ nếu cần để chịu được template đã mất, `source/apps/admin/{app/templates/**,components/admin/template-list.tsx,template-editor.tsx,lib/api*.ts,lib/mock/**}`.

## Definition of Done
- [ ] `DELETE /api/admin/templates/:slug` xoá sạch thư mục + `.versions` + `workspace_versions` của slug; không đụng gì khác.
- [ ] Chặn khi còn run/project đang chạy; yêu cầu `confirmSlug`; path traversal bị chặn; test cho các nhánh này.
- [ ] Project cũ vẫn xem được; không crash khi template đã mất.
- [ ] Admin có nút xoá + xác nhận gõ slug; danh sách cập nhật.
- [ ] Kiểm chứng end-to-end trên **template tạm** (tạo → thêm file/preview → sửa vài lần để có backup → xoá) và xác nhận thư mục + backup biến mất; KHÔNG xoá/đụng template của người dùng (`counter-promo`, `simple-showcase`, `test`, `test123`).
- [ ] build + typecheck + test pass (core, db nếu đụng, api, admin; web nếu đụng).
- [ ] Đức duyệt contract-change (route mới).

## Ghi chú
- Chỉ 1 subagent; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/rules/**`, template có sẵn của người dùng. Không đọc/sửa `env/*.env`. KHÔNG docker compose up/restart.
- Giữ line ending **LF** (riêng file vốn CRLF thì giữ CRLF; kiểm bằng python đếm b'\r\n'). Không viết test frontend mới trừ khi thật cần.
- Chỉ tắt đúng tiến trình do chính bạn mở khi dọn (không kill hàng loạt như `msedge`).
