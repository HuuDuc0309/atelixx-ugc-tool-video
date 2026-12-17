---
id: T-021
title: MCP tools + system prompt
phase: P1
track: agent
status: in_progress
assignee: agent-dev
depends_on: [T-020]
contracts: [09-agent-mcp-tools, 06-internal-api, 00-glossary]
estimate: 2h
started: 2026-12-17
completed: null
---

## Mục tiêu
Agent có đúng 2 tool để đọc context và gen video; system prompt ép đúng hành vi 1-shot.

## Nội dung
- `mcp-tools.ts`: `createAppMcpServer(jobCtx)` với `get_project_context`, `generate_video` đúng input/output/hành vi contract 09 (poll, timeout, không throw, phát `status prompt/done`).
- `prompts.ts`: `SYSTEM_PROMPT` theo luật contract 09 (tiếng Việt cho câu trả lời khách, không lộ prompt/model).
- Đăng ký tool vào `sdk.ts` (`allowedTools`, `disallowedTools`).
- Test tool với internal-client mock: success, 402, 429, failed, timeout.
- Chạy thật 1 lần với template `counter-promo` (T-010) qua 9router — ghi master prompt sinh ra vào Log task để anh Thiện xem.

## Phạm vi
`source/apps/agent-service/src/mcp-tools.ts`, `prompts.ts`, chỉnh `sdk.ts` phần đăng ký tool.

## Definition of Done
- [ ] Agent gọi `generate_video` đúng 1 lần với `referenceImageIds` hợp lệ.
- [ ] Lỗi từ api được agent báo lại bằng tiếng Việt, run kết thúc `failed`.
- [ ] Test pass.

## Ghi chú

## Log
