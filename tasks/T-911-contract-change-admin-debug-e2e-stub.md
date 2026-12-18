---
id: T-911
title: "Contract-change: admin debug — chạy E2E thật với timeline tool/file + stub gen video"
phase: P1
track: backend+web
type: contract-change
status: in_progress
assignee: subagent (opus)
depends_on: [T-909, T-910]
contracts: [04-rest-api-public, 05-rest-api-admin, 07-queue-jobs, 09-agent-mcp-tools, 10-video-provider]
estimate: 10h
started: 2026-12-18
---

## Mục tiêu
Admin (port 3001) có màn **Debug** để chạy **đúng luồng E2E** (project → submit → agent.run → tool → media.video → video) và **xem được agent đang làm gì**: prompt đã nạp, từng tool call (`Read`, `Glob`, `Grep`, `Skill`, `get_project_context`, `generate_video`) kèm tham số + kết quả, tin nhắn của assistant, master prompt cuối, job video + cost, lỗi.

Có **option "Stub gen video"**: bật thì luồng vẫn chạy thật (queue, worker, MinIO, events) nhưng **không gọi provider trả tiền** — worker dùng `FakeVideoProvider` có sẵn (`packages/providers/src/fake.ts`, trả `assets/sample.mp4`) và **không trừ credit**. Tắt thì gen thật.

Đây là màn **chỉ admin**, khách không thấy gì. Không phải chat tự do (chat tự do là T-912).

## Thiết kế (PM chốt, subagent chi tiết hoá)

### 1. Cờ debug trên run
- `projects`/`runs` thêm `debug: boolean` (mặc định false). Chỉ route admin tạo được project debug; route public bỏ qua field này (không cho khách set).
- `AgentRunJobSchema` giữ nguyên; agent-service đọc `debug` từ `GET /internal/projects/:id/context` (thêm field vào `ProjectContextDto`).
- Run debug **không** gửi event cho khách (không publish SSE của project). Nếu project debug không hiện trong lịch sử khách (`/videos` lọc `debug=false`) — kiểm tra query hiện có.

### 2. Debug events từ agent-service
- Loại event mới `debug` (payload: `kind: 'prompt' | 'assistant' | 'tool_call' | 'tool_result' | 'file' | 'step' | 'error'`, `name?`, `input?`, `output?` (đã cắt ngắn, tối đa ~4KB/field), `at`).
- Chỉ phát khi run `debug`. Lưu vào collection riêng (vd `debug_events`) để không làm bẩn `run_events` của khách; publish trên Redis channel riêng (vd `debug:<runId>`).
- Nguồn dữ liệu: stream message của SDK (`assistant` + tool_use/tool_result blocks, xem `sdk.ts` case `'assistant'`), và MCP tools tự báo (wrap trong `mcp-tools.ts`: log input/args + kết quả trả về, kể cả lỗi).
- `POST /internal/events` hiện chỉ nhận status/assistant.message — thêm debug (validate zod, chỉ khi run debug).

### 3. Stub gen video
- `media.video` job hoặc generation thêm `stub: boolean`; worker khi `stub` dùng `FakeVideoProvider` thay vì provider thật (`deps.getVideoProvider` → nhánh fake), `actualCost = 0`, **không reserve/finalize credit** (không trừ, không hoàn), vẫn lưu MinIO + event như bình thường.
- `POST /internal/media/jobs` (từ agent-service) mang `stub` lấy từ run debug + option; chỉ admin-debug run mới được bật stub (agent-service không tự bật).
- Generation lưu `stub` để admin đối soát.

### 4. Admin API + màn Debug (apps/admin)
- `POST /api/admin/debug/runs` body: `{ templateSlug, inputValues, note?, imageIds? (ảnh đã có trong project? nếu khó thì dùng ảnh mẫu từ template/upload tạm), stub }` → tạo project debug + submit như khách (dùng lại service hiện có của contract 04) → trả `{ projectId, runId }`.
- `GET /api/admin/debug/runs/:runId/events` (lịch sử) + `GET /api/admin/debug/runs/:runId/stream` (SSE) — chỉ admin origin.
- Màn `/debug` trong admin:
  - Chọn template (dropdown từ `listVideoModels`/templates admin), form input theo `inputSchema` (tái dùng editor input component nếu có), toggle **"Stub gen video"**, nút "Chạy thử".
  - Timeline dạng chat/console: prompt, tool call (tên + args rút gọn), kết quả tool, assistant message, trạng thái run, job video (stub/thật, cost), lỗi. Tự cuộn, có nút xoá/clear.
  - Nút "Chạy lại" (tạo run mới).
  - Chữ tiếng Việt cho nhãn UI; nội dung log giữ nguyên tiếng Anh (là output kỹ thuật của agent).

### 5. Contract
- Cập nhật 04 (project debug + lọc), 05 (route admin debug), 07 (stub flag), 09 (debug events + context.debug), 10 (stub provider path), README changelog. `CONTRACT_VERSION` lên 5 nếu đổi shape.

## Phạm vi
`contracts/**` (04,05,07,09,10, README), `source/packages/core/src/**` (+ test), `source/packages/providers/src/**` (chỉ export/đăng ký fake cho worker nếu cần), `source/packages/db/src/**` (collection debug_events, field debug/stub), `source/apps/api/src/**` (+ test), `source/apps/agent-service/src/**` (+ test), `source/apps/admin/**`.

## Definition of Done
- [ ] Chạy debug E2E với stub: ra video sample trong MinIO, **không trừ credit**, timeline hiện đủ prompt/tool/assistant/status.
- [ ] Chạy debug E2E không stub: gọi provider thật, cost hiện đúng (dùng T-907/T-908).
- [ ] Tool call hiện đủ 2 MCP tool + ít nhất `Read` khi agent đọc file; args/kết quả có, lỗi tool cũng hiện.
- [ ] Khách không thấy event/run debug (SSE khách sạch, `/videos` sạch).
- [ ] Route debug chỉ dành cho admin (không lộ ở public api).
- [ ] build + typecheck + test pass (core, providers, db, api, agent-service, admin); web không đổi.
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`. Không đọc/sửa `env/*.env` thật. Không chạy `docker compose up/restart` (PM tự làm).
- Đừng gọi provider trả tiền trong test (mock/fake). Nếu cần thử thật thì PM tự bấm trên admin.
- T-912 (chat tự do với agent, resume session) sẽ dựa trên hạ tầng debug event của task này.
