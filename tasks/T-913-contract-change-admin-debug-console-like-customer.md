---
id: T-913
title: "Contract-change: màn Chạy thử admin — nhập liệu như màn khách + cửa sổ chat đầy đủ kiểu Claude Code CLI"
phase: P1
track: backend+web
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-911]
contracts: [05-rest-api-admin, 09-agent-mcp-tools]
estimate: 8h
started: 2026-12-21
---

## Mục tiêu
Anh Thiện/Đức cần **debug agent**: xem agent làm việc thế nào, kết quả ra sao, để đánh giá chất lượng và cải thiện. Màn `/debug` (admin, port 3001) hiện form text đơn giản + timeline rút gọn (T-911). Sửa lại thành:

1. **Nhập liệu y hệt màn khách**: chọn template từ lưới card (cover, hover-preview nếu có `previewUrl`), bấm vào → panel/modal có đúng form của khách: **upload ảnh theo từng `imageSlot`** (min/max, thumbnail), các `textFields`, ghi chú, + toggle "Stub gen video" (không gọi model video, không trừ credit) + nút "Chạy thử".
2. **Cửa sổ chat "console" đầy đủ như Claude Code CLI** khi chạy: hiện **toàn bộ** những gì xảy ra, theo thứ tự thời gian:
   - Header phiên: model agent, `cwd`, danh sách tools/skills/MCP servers, permission mode, stub hay thật (từ message `system/init` của SDK).
   - **System prompt** + **User prompt** đầy đủ (collapse được).
   - **Thinking** (khối suy nghĩ, màu mờ, collapse được) nếu model có phát ra.
   - **Assistant message** từng đoạn (không chỉ đoạn cuối).
   - **tool_use**: tên tool + **input JSON đầy đủ**; **tool_result** ghép ngay dưới đúng tool_use tương ứng (theo `tool_use_id`), nội dung đầy đủ, dài thì collapse + nút copy; lỗi tô đỏ.
   - Bước job video (tạo job, running, succeeded/failed, cost thật/ước tính, stub), **video kết quả** có player.
   - Footer kết quả: số turn, thời lượng (`duration_ms`), token in/out/cache, **cost USD** của LLM (nếu SDK trả `total_cost_usd`), trạng thái run.
   - Bộ lọc nhanh (ẩn/hiện thinking, tool_result), tự cuộn xuống + nút "dừng cuộn", copy toàn bộ log (text/JSON), nút "Chạy lại" (giữ input) và "Phiên mới".

Mục đích duy nhất: admin nhìn là hiểu agent đọc gì → nghĩ gì → gọi tool gì → viết prompt gì → video ra sao. Bố cục ưu tiên đọc dễ (dark theme, monospace cho JSON/tool, nhãn tiếng Việt, nội dung log giữ nguyên bản tiếng Anh).

## Thiết kế (PM chốt, subagent chi tiết hoá)

### A. Thu thập dữ liệu đầy đủ (agent-service)
- Phát debug event **không rút gọn quá mức**: nâng `DEBUG_FIELD_MAX_CHARS` lên mức hợp lý (vd 64 KB/field) + trần tổng/ run (vd 2 MB; vượt thì ghi marker "[truncated]"), vẫn có chuỗi cắt rõ ràng.
- Bắt thêm từ stream SDK: block `thinking`, **mọi** `assistant` text (không chỉ lần cuối), `system/init` (model, tools, mcp servers, skills, cwd, permission mode), `result` (num_turns, duration_ms, duration_api_ms, total_cost_usd, usage). Kiểm tra SDK `@anthropic-ai/claude-agent-sdk` ^0.3.351 trong `node_modules` xem option nào bật thinking/partial messages; **không** đổi hành vi run thật của khách (chỉ debug run mới bật phát thêm; nếu cần option SDK khác cho debug thì chỉ áp khi `ctx.project.debug`).
- Thêm `kind` mới vào contract (vd `thinking`, `session`, `usage`), giữ `prompt`, `assistant`, `tool_call`, `tool_result`, `file`, `step`, `error`. Cặp `tool_call`/`tool_result` phải mang `toolUseId` để UI ghép.
- Event vẫn chỉ vào `debug_events`/channel `debug:<runId>`, khách không thấy.

### B. API admin
- `POST /api/admin/debug/runs` nhận **multipart/form-data**: `templateSlug`, `inputValues` (JSON string), `note`, `stub`, `images[<slotKey>]` (file). Giữ nhánh JSON cũ (dùng ảnh mẫu trong thư mục template) để script/test dùng được. Slot không upload → rơi về ảnh mẫu `<slotKey>.(jpg|png|webp)` trong thư mục template nếu có; không có cả hai → 400 thông báo tiếng Việt chỉ rõ ô nào thiếu (UI phải chặn trước khi gửi).
- Danh sách template + `inputSchema` + cover/preview cho gallery: dùng route công khai `GET /api/templates` (đã có `coverUrl`, `previewUrl`, `inputSchema`) hoặc route admin tương đương — chọn cách đơn giản, đảm bảo URL cover/preview tải được từ origin admin (CORS đã có `ADMIN_ORIGIN`). Template bị tắt vẫn chạy thử được (như T-911).

### C. UI admin (`source/apps/admin`)
- **Không import chéo từ `apps/web`**: sao chép/điều chỉnh component cần (card template, ô tải ảnh, player) vào admin theo cách T-909 đã làm. Không viết test frontend mới trừ khi thật cần (CLAUDE.md §9).
- Màn `/debug`: bước 1 chọn template (lưới như khách) + form; bước 2 khi bấm "Chạy thử" chuyển sang console toàn màn hình rộng (form thu gọn thành thanh tóm tắt, có nút quay lại chọn lại). SSE giữ như T-911 (replay + realtime).
- Console là component riêng, render từ danh sách `DebugEvent` đã nhóm (ghép tool_call + tool_result, gộp assistant liên tiếp…). Giữ gọn: không thư viện nặng; highlight JSON nhẹ tự viết hoặc `<pre>` đã định dạng.

### D. Contract
- Cập nhật 05 (multipart debug run), 09 (kind/payload mới, `toolUseId`, trần kích thước), README changelog; `CONTRACT_VERSION` → 6 nếu đổi shape.

## Phạm vi
`contracts/05-rest-api-admin.md`, `contracts/09-agent-mcp-tools.md`, `contracts/README.md`, `source/packages/core/src/**` (+ test), `source/packages/db/src/**` nếu cần (trần event), `source/apps/api/src/{routes/admin/debug.ts,services/admin-debug.ts,services/projects.ts}` (+ test), `source/apps/agent-service/src/{debug-events.ts,sdk.ts,mcp-tools.ts}` (+ test), `source/apps/admin/**`.

## Definition of Done
- [x] Chọn template từ lưới, upload ảnh theo ô, nhập text/ghi chú, bật/tắt stub, "Chạy thử" như khách.
  - Lưới card hover-preview (`template-picker.tsx`), dialog `run-dialog.tsx` (ô ảnh `image-slot.tsx` có tile "Ảnh mẫu" khi slot bắt buộc chưa upload mà thư mục mẫu có ảnh), chặn gửi bằng `validateSubmission` + nêu đúng ô thiếu.
- [x] Console hiện đủ: session init, system/user prompt, thinking (nếu model phát), mọi assistant message, tool_use + tool_result ghép cặp đầy đủ (không bị cắt ở 4 KB), job video, video, footer usage/cost/duration.
  - `agent-console.tsx` + `group-events.ts` (ghép theo `toolUseId`). Field tới 64 KB, trần run 2 MB / 1 500 event.
- [x] Debug run bình thường (không upload, dùng ảnh mẫu qua JSON) vẫn chạy; upload thiếu ô bắt buộc bị chặn rõ ràng.
  - Test api `debug.test.ts`: JSON, multipart upload, fallback ảnh mẫu, 400 nêu tên ô (không để project rác), part lạ / không phải ảnh.
- [x] Run thật của khách không đổi hành vi, không phát debug event, không tốn thêm token.
  - Emitter no-op khi `debug=false`; option `thinking` chỉ khi có observer debug **và** env `AGENT_DEBUG_THINKING` (mặc định tắt); test `sdk.test.ts` "a normal run changes nothing".
- [x] build + typecheck + test pass (core, db, api, agent-service, admin).
  - core 71 · db 34 · api 221 (+1 skipped) · agent-service 63 · admin 55 test pass; build core/db/api/agent-service/admin (Next, route `/debug` 13.9 kB) sạch.
- [ ] Đức duyệt contract-change.

## Log
- 21/12/2026: subagent (opus) hiện thực T-913. Contract v6 (09 debug events mới, 05 multipart + DTO, 02 `debug_events`, README changelog).
  - **core:** `DebugEventKind` + `thinking|session|usage`; payload/DTO/doc thêm `toolUseId` + `isError` (default `null`/`false`); `DebugSessionInfoSchema`/`DebugUsageInfoSchema`; `DEBUG_FIELD_MAX_CHARS` 64 KB, `DEBUG_RUN_MAX_CHARS` 2 000 000, `DEBUG_RUN_MAX_EVENTS` 1 500, `DEBUG_TRUNCATED_MARK`; `truncateDebugText` (cắt có marker, không vượt trần); `CONTRACT_VERSION = 6`.
  - **db:** `debug-events` repo lưu/đọc 2 field mới (row cũ → `null`/`false`), đọc tối đa `DEBUG_RUN_MAX_EVENTS + 100`.
  - **api:** `POST /api/admin/debug/runs` nhận multipart (`images[<slot>]`, tối đa 24 file/request); slot bắt buộc thiếu upload → ảnh mẫu → 400 nêu tên mọi ô thiếu, kiểm tra **trước** khi tạo project; nhánh JSON giữ nguyên. SSE debug buffer 1 MB → 16 MB (replay ~2 MB).
  - **agent-service:** emitter gửi **tuần tự** + ngân sách run (field/tổng ký tự/số event, một step `debug_truncated`, `usage`/`error`/`session`/`run_started`/`run_finished` luôn qua); SDK stream phát `session` (init), `prompt` system + user, `thinking`, mọi `assistant`, `tool_call`/`tool_result` mang `toolUseId`, `usage` (turn, duration_ms, token, `total_cost_usd`, modelUsage); tool_result flatten block `text` → text; tool MCP trả `{error}` được đánh `isError`; handler MCP không phát lại tool_call/tool_result, `media_job_status` chỉ khi đổi trạng thái; sửa lỗi `user.message.content` là string làm throw.
  - **thinking:** SDK có nhận block `thinking`/`redacted_thinking` trong `assistant` → console hiện nếu model/9router phát. Mặc định KHÔNG đổi option SDK (an toàn, giống run thật). Muốn ép: env agent-service `AGENT_DEBUG_THINKING=on|<budget>` (chỉ debug run) → `thinking: {type:'adaptive'|'enabled', display:'summarized'}`. **Chưa kiểm chứng** với 9router/combo `chang-chanh` (cần PM chạy thật xem có block thinking không; tham số có thể bị model/router từ chối nên để tắt mặc định).
  - **admin:** `/debug` = lưới template → dialog nhập liệu → console toàn màn hình (`fixed inset-0`): header phiên, system/user prompt (collapse), thinking mờ, assistant, tool card (input JSON + kết quả ghép, lỗi đỏ, collapse "Xem hết" + copy), step job video, video player, footer (turn, thời lượng, token in/out/cache, chi phí LLM USD, video provider/model/stub, chi phí credit); lọc Thinking/Kết quả tool/Bước chạy; tự cuộn + "Dừng cuộn"; chép text/JSON; nút Chạy lại (giữ input) / Sửa input / Phiên mới. Console tách thành `AgentConsole` (props `events`, `status`, `title`, `actions`) để T-912 tái dùng. Không import chéo từ `apps/web` (card, image-slot, hook copy sang admin).
  - **Ngoài Phạm vi (cần thiết, báo PM):** `source/apps/agent-service/src/worker.ts` (thay observer inline bằng `createDebugObserver` — observer cũ không có method mới), `contracts/02-data-model.md` (3 dòng `debug_events`), `source/packages/core/src/index.ts` + `index.test.ts` (version).
  - File đổi chính: `contracts/{02,05,09,README}`, `packages/core/src/{constants,enums,events,models,dto,index}(+test)`, `packages/db/src/repositories/debug-events(+test)`, `apps/api/src/{routes/admin/debug,services/admin-debug,services/projects}(+test)`, `apps/agent-service/src/{debug-events,sdk,mcp-tools,worker,index}(+test)`, `apps/admin/{app/debug/debug-console.tsx,lib/api,api-types,mock/mock-api,use-reduced-motion,use-picked-image-urls,components/admin/debug/*}`.
  - Test FE: chỉ 3 file nhỏ (group-events, debug-input — logic thuần; agent-console — smoke render), không test component còn lại.

## Ghi chú
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/rules/**`, `work_space/templates/**`. Không đọc/sửa `env/*.env` thật. KHÔNG chạy `docker compose up/restart` (PM tự làm). Không gọi provider trả tiền trong test.
- Model agent đi qua 9router (combo `chang-chanh`); thinking có thể không xuất hiện tuỳ model — UI chỉ cần hiện khi có, và ghi vào task nếu SDK/9router không trả thinking.
- T-912 (chat tự do nhiều lượt) vẫn là task riêng sau task này; console của T-913 nên thiết kế tái dùng được cho chat.
