---
id: T-011
title: API skeleton + workspace loader
phase: P1
track: backend
status: in_progress
assignee: api-dev
depends_on: [T-005, T-006]
contracts: [01-template, 04-rest-api-public, 11-env-and-compose, 12-repo-layout]
estimate: 2h
started: 2026-12-17
completed: null
---

## Mục tiêu
Khung Fastify mà các task backend khác cắm route vào song song.

## Nội dung
- `server.ts`: Fastify + cors + multipart + error handler (map `AppError` → body lỗi chuẩn, zod error → `400 INVALID_PARAMS`), `GET /health`.
- Bootstrap: load config → connect Mongo → `ensureIndexes` + seed → Redis → MinIO → BullMQ queues (`agent.run`, `media.video` producers) → register route plugins.
- Plugin rỗng đã đăng ký sẵn: `routes/public/index.ts`, `routes/admin/index.ts`, `routes/internal/index.ts` (internal có hook kiểm tra `X-Service-Token`), `sse/index.ts`.
- `workspace/` service: `listTemplates()`, `getTemplate(slug)` (parse + validate + `version` = mtime lớn nhất), `readInstructions`, `readRules`, `readAgentConfig`, `resolveAgentModel(template)`, `safePath(rel)` (chặn `..`/absolute/symlink, whitelist đuôi).
- Test: safePath, getTemplate hợp lệ/lỗi, error handler.

## Phạm vi
`source/apps/api/src/server.ts`, `src/bootstrap.ts`, `src/config.ts`, `src/workspace/**`, `src/routes/*/index.ts` (chỉ khung), `src/sse/index.ts` (khung).

## Definition of Done
- [ ] `pnpm --filter @ugc/api dev` chạy, `/health` 200 khi hạ tầng (T-003) lên.
- [ ] Các plugin rỗng để T-012/013/014/017 thêm route mà không sửa `server.ts`.
- [ ] Test pass.

## Ghi chú

## Log
