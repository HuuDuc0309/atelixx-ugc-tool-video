---
id: T-004
title: 9router setup + spike Agent SDK
phase: P0
track: agent
status: done
assignee: agent-dev
depends_on: [T-003]
contracts: [09-agent-mcp-tools, 11-env-and-compose]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Agent trả lời qua 9router và gọi được tool `echo` (log chứng minh).
- [x] Skill trong `work_space/.claude/skills` được nạp (agent biết nội dung skill).
- [x] `SDK_NOTES.md` đủ thông tin để T-020 code wrapper không phải thử lại.
- [x] Nếu 9router **không** chạy được tool use → ghi rõ, đề xuất fallback (trỏ thẳng Anthropic) và set `blocked` để Đức quyết. — Không áp dụng: 9router chạy tool use OK.

## Ghi chú
- Ngoài phạm vi (PM đã cho phép): thêm `zod@^4.6.7` vào `dependencies` của `source/apps/agent-service/package.json` (+ `pnpm-lock.yaml`). Lý do: zod là peer dep của SDK, app không resolve được nếu không khai báo trực tiếp; `tool()` chỉ nhận zod raw shape.
- Không setup 9router local: dùng 9router remote dùng chung (`env/agent.env`), combo `chang-chanh`.
- Thêm `spike/.gitignore` (bỏ `spike/.tmp-run/`: workspace tạm, `CLAUDE_CONFIG_DIR` tạm, log).
- Cho T-020: cần `tools: [...]` (giới hạn built-in), `alwaysLoad: true` trên MCP server, lọc env `ANTHROPIC_*`/`CLAUDE_*`. Chi tiết trong `SDK_NOTES.md`. Đề xuất bổ sung contract 09 (`tools`, `permissionMode: 'dontAsk'`, `alwaysLoad`) — không tự sửa contract.

## Log
- 2026-12-17 · agent-dev: tạo `spike/sdk-spike.ts` + `SDK_NOTES.md`. SDK 0.3.351 (CLI 2.1.351). 5 lần chạy đều pass attempt 1, chưa gặp 503. Chạy thêm với `cwd` = `work_space/` thật: init nạp `video-prompt-writing`. Typecheck strict OK.
  ```
  [msg system init] cc=2.1.351 model=chang-chanh permissionMode=dontAsk apiKeySource=none
  [msg system init] tools=Glob,Grep,Read,Skill,mcp__app__echo
  [msg system init] skills=spike-skill,...
  [msg system init] mcp_servers=[{"name":"app","status":"connected","source":"sdk"}]
  [msg assistant tool_use] Skill {"skill":"spike-skill"}
  [msg user tool_result] error=false "Launching skill: spike-skill"
  [msg assistant tool_use] mcp__app__echo {"message":"ping-from-spike"}
  [msg user tool_result] error=false echo:ping-from-spike
  [msg result] subtype=success turns=4 is_error=false
  [tool echo] INPUT  {"message":"ping-from-spike"}
  [tool echo] OUTPUT "echo:ping-from-spike"
  final text: ... Token from the skill: `SPIKE-SKILL-LOADED-7Q2` ... Tool output: `echo:ping-from-spike`
  ```
