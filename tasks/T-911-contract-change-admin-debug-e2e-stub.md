---
id: T-911
title: "Contract-change: admin debug — chạy E2E thật với timeline tool/file + stub gen video"
phase: P1
track: backend+web
type: contract-change
status: review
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
- [x] Chạy debug E2E với stub: ra video sample trong MinIO, **không trừ credit**, timeline hiện đủ prompt/tool/assistant/status.
  - Code + test đầy đủ (`debug.test.ts`, `media-video.test.ts` stub cases). Chạy thật trên môi trường docker (video vào MinIO) do PM bấm trên màn `/debug` — không chạy trong task (không đụng compose).
- [x] Chạy debug E2E không stub: gọi provider thật, cost hiện đúng (dùng T-907/T-908).
  - Cùng luồng, `stub: false` → reserve/estimate/finalize như khách; màn debug hiển thị `Chi phí` + providerCost. Chờ PM thử thật.
- [x] Tool call hiện đủ 2 MCP tool + ít nhất `Read` khi agent đọc file; args/kết quả có, lỗi tool cũng hiện.
  - Nguồn kép: SDK stream (`tool_use`/`tool_result` mọi tool) + wrap handler 2 MCP tool (kể cả lỗi → kind `error`). Test `debug-events.test.ts` + `worker.test.ts`.
- [x] Khách không thấy event/run debug (SSE khách sạch, `/videos` sạch).
  - Debug event chỉ vào `debug_events` + channel `debug:<runId>`; `/videos` lọc `debug != true`; GET project/video/image debug → 404. Test trong `debug.test.ts`.
- [x] Route debug chỉ dành cho admin (không lộ ở public api).
  - Chỉ có `/api/admin/debug/*`; public submit từ chối part `stub`, `POST /api/projects` bỏ qua field `debug`.
- [x] build + typecheck + test pass (core, providers, db, api, agent-service, admin); web không đổi.
  - core 67 · db 34 · providers 91 · api 216 · agent-service 51 · admin 41 test pass; build + typecheck sạch (Next build admin OK, route `/debug` sinh ra).
- [ ] Đức duyệt contract-change.

## Log
- 18/12/2026: subagent (opus) hiện thực hoá T-911 theo thiết kế. Contract v5 (04/05/06/07/09/10 + 02 data model + README). Model: `projects.debug/stub`, `generations.stub`, collection `debug_events` (seq theo run, index unique `runId_1_seq_1`), counter `debug:<runId>`, channel Redis `debug:<runId>`, `DebugEventPayload` (7 kind, input/output ≤ `DEBUG_FIELD_MAX_CHARS` = 4096). Stub: `POST /internal/media/jobs` nhận `stub` (chỉ debug project), `media.video` job mang `stub` (tham khảo), worker đọc `generation.stub` từ Mongo → `FakeVideoProvider`, `actualCost = 0`, **không** reserve/deduct/refund credit, vẫn lưu MinIO + emit event như thường. Admin: `POST /api/admin/debug/runs` (copy ảnh mẫu từ thư mục template, note `[debug-run]`), `GET /api/admin/debug/runs/:runId` + `/events` + `/stream` (SSE). Màn `/debug` admin: chọn mẫu, form input theo inputSchema, toggle stub, timeline SSE tự cuộn, trạng thái video/cost, nút Chạy lại. Agent-service: `debug-events.ts` (emitter no-op khi run thường), SDK stream bắt prompt/assistant/tool_use/tool_result/file/step/error, MCP tools tự báo call/result/step. Backward-compat: filter `debug` dùng `$ne: true` (project cũ không có field); `generation.stub` đọc bằng `=== true`. File đổi: `contracts/**`, `packages/core` (constants/enums/events/models/jobs/dto + test), `packages/db` (collections/indexes/repositories projects+generations+debug-events + test), `apps/api` (services projects/runs/generations/admin-debug, routes public multipart + internal context/index + admin index/debug, workers media-video + test, workspace readBinary, test debug), `apps/agent-service` (debug-events, sdk, mcp-tools, worker, index + test), `apps/admin` (lib api/api-types/mock, components admin-nav, app/debug). web không đổi.

## Ghi chú
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`. Không đọc/sửa `env/*.env` thật. Không chạy `docker compose up/restart` (PM tự làm).
- Đừng gọi provider trả tiền trong test (mock/fake). Nếu cần thử thật thì PM tự bấm trên admin.
- T-912 (chat tự do với agent, resume session) sẽ dựa trên hạ tầng debug event của task này.
