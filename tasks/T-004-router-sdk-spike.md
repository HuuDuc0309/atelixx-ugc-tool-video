---
id: T-004
title: 9router setup + spike Agent SDK
phase: P0
track: agent
status: in_progress
assignee: agent-dev
depends_on: [T-003]
contracts: [09-agent-mcp-tools, 11-env-and-compose]
estimate: 1.5h
started: 2026-12-17
completed: null
---

## Mục tiêu
Chứng minh Claude Agent SDK chạy được qua 9router, có gọi MCP tool in-process — trước khi code agent thật.

## Nội dung
- Setup 9router lần đầu (dashboard → provider LLM → API key). **Cần Đức cung cấp tài khoản provider.**
- Curl `/v1/messages` qua 9router thành công.
- Script spike `source/apps/agent-service/spike/sdk-spike.ts`: `query()` với `ANTHROPIC_BASE_URL=http://localhost:20128` (không `/v1`), `ANTHROPIC_AUTH_TOKEN`, `cwd` = work_space tạm, `settingSources:['project']` (1 skill giả), 1 MCP tool `echo` qua `createSdkMcpServer` + `tool()`, `CLAUDE_CONFIG_DIR` tuỳ chỉnh, `allowedTools`/`disallowedTools`.
- Ghi kết quả vào `source/apps/agent-service/SDK_NOTES.md`: version SDK, tên option chính xác, cách lấy text cuối, cách tool trả kết quả, lỗi gặp phải (streaming, timeout, tool use qua router).

## Phạm vi
`source/apps/agent-service/spike/**`, `source/apps/agent-service/SDK_NOTES.md`, `env/agent.env` (local, không commit).

## Definition of Done
- [ ] Agent trả lời qua 9router và gọi được tool `echo` (log chứng minh).
- [ ] Skill trong `work_space/.claude/skills` được nạp (agent biết nội dung skill).
- [ ] `SDK_NOTES.md` đủ thông tin để T-020 code wrapper không phải thử lại.
- [ ] Nếu 9router **không** chạy được tool use → ghi rõ, đề xuất fallback (trỏ thẳng Anthropic) và set `blocked` để Đức quyết.

## Ghi chú

## Log
