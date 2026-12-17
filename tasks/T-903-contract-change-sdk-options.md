---
id: T-903
title: "Contract-change: bổ sung option Agent SDK từ spike T-004"
phase: P1
track: agent
type: contract-change
status: todo
assignee: null
depends_on: [T-004]
contracts: [09-agent-mcp-tools]
estimate: 0.25h
started: null
completed: null
---

## Mục tiêu
`contracts/09-agent-mcp-tools.md` thiếu vài option bắt buộc mà spike T-004 chứng minh là cần (chi tiết: `source/apps/agent-service/SDK_NOTES.md`).

## Nội dung
- Thêm vào mục SDK options:
  - `tools: ['Skill','Read','Glob','Grep']` — giới hạn built-in tool (không set → model thấy ~18 tool: Task, Cron, Workflow…).
  - `permissionMode: 'dontAsk'` — tool ngoài whitelist bị từ chối thay vì chờ duyệt.
  - `createSdkMcpServer({ ..., alwaysLoad: true })` — không thì model phải tra tool trước, tốn turn và fail khi đã giới hạn built-in.
  - Schema tool `tool()` là **ZodRawShape** (`{ field: z.string() }`), không phải `z.object()` (bị bỏ qua im lặng).
  - Env truyền cho SDK phải xoá `ANTHROPIC_*`, `CLAUDE_*`, `CLAUDECODE` của tiến trình cha trước khi set router.
- Không đổi schema dữ liệu → không tăng `CONTRACT_VERSION`.

## Phạm vi
`contracts/09-agent-mcp-tools.md` (Đức).

## Definition of Done
- [ ] Đức duyệt.
- [ ] Contract 09 cập nhật + Changelog.

## Ghi chú
- Không chặn T-020: agent-dev làm theo `SDK_NOTES.md` (bổ sung, không mâu thuẫn contract).

## Log
- 2026-12-17 · PM tạo từ kết quả T-004.
