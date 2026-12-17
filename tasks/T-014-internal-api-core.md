---
id: T-014
title: Internal API — context, runs, events
phase: P1
track: backend
status: review
assignee: api-dev
depends_on: [T-011]
contracts: [06-internal-api, 08-events-sse, 01-template]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Các endpoint nội bộ agent-service cần để chạy 1 run (trừ media job).

## Nội dung
- Hook `X-Service-Token` (đã có khung ở T-011) → 401.
- `GET /internal/projects/:id/context` → `ProjectContextDto` (template đầy đủ, instructions, rules, referenceImages kèm `slotLabel`, `agentModel` resolve, `agentConfig`).
- `POST /internal/runs/:runId/start` (queued → running, lưu agentModel, emit status agent/running).
- `POST /internal/runs/:runId/finish` (lưu assistant message, set run + project status, emit `run.completed`|`run.error` + `run.locked`).
- `POST /internal/events` (chỉ cho type `status`, `assistant.message`).
- Test: token sai 401; start 2 lần 409; finish set đúng trạng thái project.

## Phạm vi
`source/apps/api/src/routes/internal/context.ts`, `runs.ts`, `events.ts`, `source/apps/api/src/services/runs.ts`.

## Definition of Done
- [x] Đúng schema contract 06.
- [x] Finish idempotent (gọi lại không lỗi, không emit trùng).
- [x] Test pass.

## Ghi chú
- `agentModel` resolve dừng ở `template.agent.model` → `config/agent.json` defaultModel. Env `AGENT_MODEL` (contract 01) nằm trong `AgentEnvSchema` của agent-service, **không** có trong `ApiEnvSchema`, nên api không fallback env — đúng vì api chỉ cần model để lưu/hiển thị, agent-service tự resolve lúc chạy.
- `POST /internal/events` thêm guard chéo project: `run.projectId` phải khớp `event.projectId`, nếu không → 404 (chặn agent ghi event sang project khác). Không có trong contract 06 nhưng không phá schema; chỉ siết an toàn.
- `src/routes/internal/index.ts` (ngoài Phạm vi) được chỉnh để mount 3 route module vào plugin internal có sẵn — theo yêu cầu "mount vào plugin internal, KHÔNG sửa server.ts".
- `src/server.test.ts` (test của T-011): đổi probe token guard sang prefix `/internal-probe` vì `createServer` nay đã mount route internal thật ở `/internal` → trùng route. Không đổi logic test, chỉ tránh va chạm đường dẫn.

## Log
- 2026-12-17 · api-dev · Hoàn thành T-014: `services/runs.ts` (logic context/start/finish/events), `routes/internal/{context,runs,events}.ts` (HTTP mỏng), `internal.test.ts` (18 test). Mount vào `routes/internal/index.ts`.
- Endpoint: GET /internal/projects/:id/context (ProjectContextDto đầy đủ: template, instructions, rules, referenceImages+slotLabel, agentModel, agentConfig), POST /runs/:runId/start (queued→running, lưu agentModel, emit status agent/running), POST /runs/:runId/finish (assistant message + run/project status + run.completed|run.error + run.locked), POST /events (chỉ status | assistant.message).
- Finish idempotent: transition queued|running→completed|failed là 1 `findOneAndUpdate` có điều kiện (`repos.runs.finish`); chỉ caller thắng mới ghi message/setStatus/emit, caller sau nhận `null` → 200 no-op (hoặc 404 nếu run chưa từng tồn tại). Test chứng minh: gọi finish 2 lần, lần 2 vẫn 200, count event/publish/message và `finishedAt` không đổi; completed rồi failed muộn vẫn giữ completed.
- `pnpm --filter @ugc/api` build + typecheck pass; test 100 pass / 1 skip. → `review`.
