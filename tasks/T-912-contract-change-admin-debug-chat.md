---
id: T-912
title: "Contract-change: admin debug — chat tự do với agent trong workspace (resume session)"
phase: P2
track: backend+web
type: contract-change
status: todo
assignee:
depends_on: [T-911]
contracts: [05-rest-api-admin, 07-queue-jobs, 09-agent-mcp-tools]
estimate: 8h
---

## Mục tiêu
Màn Debug của admin có thêm chế độ **chat tự do với agent trong workspace**: admin gõ tin nhắn, agent trả lời và dùng tool như lượt chạy thật (`Read`, `Glob`, `Grep`, `Skill`, `get_project_context`, `generate_video`). Mỗi tin nhắn nối tiếp cùng một phiên (`query({ options: { resume: sessionId } })`, SDK `@anthropic-ai/claude-agent-sdk` ^0.3.351 hỗ trợ). Vẫn có toggle **"Stub gen video"** của T-911.

## Thiết kế (PM chốt, subagent chi tiết hoá)
- **Queue mới `agent.chat`** (api → agent-service): `{ chatId, message, stub, agentModel?, templateSlug? }`. `chatId` = UUID phiên; agent-service giữ `sessionId` SDK theo `chatId` (Mongo hoặc Redis, TTL vài giờ).
- **Tin nhắn + transcript** lưu ở collection riêng (vd `debug_chats` / `debug_events` của T-911), chỉ admin đọc.
- **api:** `POST /api/admin/debug/chats` (tạo phiên, chọn template tuỳ chọn để agent có context), `POST /api/admin/debug/chats/:id/messages` (body `{ message }`) → enqueue `agent.chat`; `GET /api/admin/debug/chats/:id` (transcript), `GET .../stream` (SSE). Chỉ admin origin.
- **agent-service:** consumer mới cho `agent.chat`; lần đầu tạo session mới với `cwd = work_space`, `settingSources: ['project']`, `systemPrompt` (SYSTEM_PROMPT + tuỳ chọn context template), tools như run thật; các lần sau `resume: sessionId` + prompt mới. Mỗi lượt phát debug event (`assistant`, `tool_call`, `tool_result`) như T-911 và event `chat.done` để admin biết lượt kết thúc.
- **`generate_video` trong chat:** nếu stub bật → chạy luồng stub của T-911 (video sample, không trừ credit); nếu tắt → **cảnh báo trong UI** rằng chat sẽ gen thật và tốn tiền (vẫn cho phép, vì admin chủ động).
- **Admin UI:** trong màn `/debug` thêm tab "Chat" cạnh "Chạy thử" (T-911): khung chat, ô nhập + Enter gửi, hiện tool call xen giữa như timeline, toggle stub, nút "Phiên mới". Chữ tiếng Việt cho nhãn; log kỹ thuật giữ tiếng Anh.
- Giới hạn: mỗi lượt `maxTurns` như run thật; chặn gửi khi lượt trước chưa xong (hoặc cho phép nhưng phải xếp hàng — chọn cách đơn giản, ghi rõ).

## Phạm vi
`contracts/05-rest-api-admin.md`, `contracts/07-queue-jobs.md`, `contracts/09-agent-mcp-tools.md`, `contracts/README.md`, `source/packages/core/src/**`, `source/packages/db/src/**`, `source/apps/api/src/**`, `source/apps/agent-service/src/**`, `source/apps/admin/**`.

## Definition of Done
- [ ] Chat nhiều lượt giữ context (resume), agent dùng được tool, transcript đầy đủ.
- [ ] Stub bật → gen video sample, không trừ credit; stub tắt → cảnh báo chi phí trước khi gửi.
- [ ] Không ảnh hưởng luồng khách (không event/queue lẫn lộn, không project rác trong `/videos`).
- [ ] build + typecheck + test pass (core, db, api, agent-service, admin).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Phụ thuộc T-911 (debug event + stub). Chỉ 1 subagent một lúc; không commit; không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`.
- Rủi ro: chi phí LLM mỗi lượt chat tính vào 9router; nếu cần giới hạn số lượt/ngày thì thêm sau.
