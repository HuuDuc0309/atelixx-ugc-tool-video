---
id: T-020
title: Agent worker + SDK wrapper
phase: P1
track: agent
status: todo
assignee: null
depends_on: [T-002, T-004]
contracts: [07-queue-jobs, 09-agent-mcp-tools, 06-internal-api, 11-env-and-compose]
estimate: 2h
started: null
completed: null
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
- [ ] Không import `@ugc/db`, `@ugc/providers`, MinIO.
- [ ] Chạy local với api + 9router: job giả → run `completed`/`failed` đúng, có event.
- [ ] Test pass.

## Ghi chú

## Log
