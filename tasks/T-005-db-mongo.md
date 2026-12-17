---
id: T-005
title: "@ugc/db — MongoDB"
phase: P0
track: infra
status: todo
assignee: null
depends_on: [T-002]
contracts: [02-data-model]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Lớp truy cập MongoDB dùng chung cho api.

## Nội dung
- `client.ts`: `connectDb(url)`, `getDb()`, `closeDb()`.
- `collections.ts`: typed collections theo type trong `@ugc/core`.
- `indexes.ts`: `ensureIndexes()` đủ index contract (gồm unique `generations.runId`, `run_events {projectId, seq}`).
- `seed.ts`: seed `credit_accounts.default` (idempotent).
- Repositories: `projects` (create, get, list cursor, lock draft→running, setStatus, pushReferenceImages, setInput), `messages`, `runs`, `generations` (insert – bắt duplicate key → `AppError GENERATION_EXISTS`, update status/output), `counters.nextSeq(projectId)`, `events` (insert, listAfter), `credit` (reserve, refund, deduct, adjust — đúng pattern atomic), `workspaceVersions`.
- Test với mongo container (hoặc `mongodb-memory-server`): lock chỉ thành công 1 lần, reserve không âm số dư, duplicate generation bị chặn, nextSeq tăng đúng khi gọi đồng thời.

## Phạm vi
`source/packages/db/**`.

## Definition of Done
- [ ] Mọi repository dùng đúng pattern atomic ở `02-data-model.md`, không dùng transaction.
- [ ] Test concurrency pass (lock, reserve, nextSeq, unique runId).
- [ ] Build + export types.

## Ghi chú

## Log
