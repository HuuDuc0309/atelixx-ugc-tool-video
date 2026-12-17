---
id: T-020
title: Agent worker + SDK wrapper
phase: P1
track: agent
status: done
assignee: agent-dev
depends_on: [T-002, T-004]
contracts: [07-queue-jobs, 09-agent-mcp-tools, 06-internal-api, 11-env-and-compose]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
agent-service nhận job `agent.run` và chạy đúng vòng đời 1 run qua Claude Agent SDK + 9router.

## Nội dung
- `worker.ts`: BullMQ Worker `agent.run`, concurrency `WORKER_CONCURRENCY`, validate `AgentRunJobSchema`.
- `internal-client.ts`: gọi các endpoint `/internal/*` (dùng `@ugc/shared` internal-http).
- `sdk.ts`: wrapper `runAgent({ctx, jobCtx})` theo `SDK_NOTES.md` (T-004) và options ở contract 09; gom text assistant cuối; trả `{assistantMessage, agentModel}`.
- Vòng đời: context → start → emit `status agent/running` → `status prompt/running` → runAgent → finish (`finally`, luôn gọi).
- Xác định kết quả: gọi `GET /internal/media/jobs` của generation run (nếu có) hoặc dựa trên kết quả tool để chọn `completed`/`failed`.
- `buildUserPrompt(ctx)` theo contract 09.
- Graceful shutdown (SIGTERM): ngừng nhận job mới, chờ job hiện tại.
- Test với SDK mock: finish luôn được gọi kể cả khi SDK throw.

## Phạm vi
`source/apps/agent-service/src/worker.ts`, `sdk.ts`, `internal-client.ts`, `user-prompt.ts`, `config.ts`, `index.ts`.

## Definition of Done
- [x] Không import `@ugc/db`, `@ugc/providers`, MinIO.
- [ ] Chạy local với api + 9router: job giả → run `completed`/`failed` đúng, có event. — **chờ T-014** (internal API `/internal/*` chưa có). Đã chứng minh vòng đời bằng test mock (internal-client + SDK mock); chưa chạy end-to-end thật.
- [x] Test pass. (6 file, 30 test; `build` + `typecheck` pass)

## Ghi chú
- **Phạm vi:** tạo `config.ts`, `internal-client.ts`, `user-prompt.ts`, `sdk.ts`, `worker.ts`, viết lại `index.ts` (giữ export `PACKAGE_NAME`). Không đụng `apps/api` (không tự viết route internal — DoD 2 chờ T-014).
- **T-903 áp dụng luôn** (không mâu thuẫn contract): `tools` whitelist = `['Skill','Read','Glob','Grep']`, `permissionMode:'dontAsk'`, xoá env `ANTHROPIC_*`/`CLAUDE_*`/`CLAUDECODE` trước khi set router, tool schema dạng ZodRawShape. `alwaysLoad:true` do T-021 set khi tạo MCP server thật.
- **Điểm cắm T-021:** `sdk.ts` nhận `mcp: { mcpServers, allowedTools }` (inject). `worker.ts` nhận deps `createMcp(jobCtx)` + `buildSystemPrompt(ctx)`; mặc định T-020 = không có MCP tool + `BASE_SYSTEM_PROMPT` (placeholder) ghép `agentConfig.extraSystemPrompt`. `prompts.ts` (SYSTEM_PROMPT đầy đủ) thuộc T-021.
- **Xác định kết quả:** `generate_video` (T-021) ghi `jobCtx.generation` (mediaJobId/status). Worker đọc lại qua `GET /internal/media/jobs/:jobId` (nếu có mediaJobId) để lấy status chuẩn; `succeeded` → `completed`, ngược lại `failed`. Không có generation → `failed` "Chưa tạo được video".
- **Retry:** `runAgent` chỉ retry khi router rate-limit 503 (regex `resets in Ns`) VÀ chưa có MCP tool nào chạy (tránh gọi `generate_video` lần 2 → 409 GENERATION_EXISTS). `agent.run` vẫn `attempts:1` ở BullMQ (contract 07).
- **Schema còn thiếu ở core:** không có. Tất cả internal API body/response + job payload đã có schema trong `@ugc/core` (`ProjectContextDtoSchema`, `StartRunReqSchema`, `FinishRunReqSchema`, `InternalEventReqSchema`, `CreateMediaJobReq/ResSchema`, `GetMediaJobResSchema`, `AgentRunJobSchema`) → dùng validate ở ranh giới. Không sửa core.
- **Dependency:** không thêm mới — `bullmq`, `zod`, `@anthropic-ai/claude-agent-sdk`, `@ugc/core`, `@ugc/shared` đã có sẵn trong `package.json`. BullMQ connection truyền `{ url: REDIS_URL, maxRetriesPerRequest: null }` (không import `ioredis` trực tiếp).
- **Graceful shutdown:** `index.ts` bắt SIGTERM/SIGINT → `worker.close()` (ngừng nhận job mới, chờ job đang chạy) → `process.exit(0)`, idempotent.

## Log
- 2026-12-17 · agent-dev · Hoàn thành T-020: worker + SDK wrapper + internal-client + user-prompt + config + entry. `build`/`typecheck`/`test` (30 test) pass. DoD 2 chờ T-014 (internal API). → `review`.
