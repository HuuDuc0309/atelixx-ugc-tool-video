---
id: T-005
title: "@ugc/db — MongoDB"
phase: P0
track: infra
status: done
assignee: infra-dev
depends_on: [T-002]
contracts: [02-data-model]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Mọi repository dùng đúng pattern atomic ở `02-data-model.md`, không dùng transaction.
- [x] Test concurrency pass (lock, reserve, nextSeq, unique runId).
- [x] Build + export types.

## Ghi chú
- API: `createRepositories(db)` → `{ projects, messages, runs, generations, counters, events, credit, workspaceVersions, settings, collections, createGenerationWithReserve }`; `connectDb/getDb/closeDb`, `ensureIndexes(db)`, `seedDefaults(db,{defaultCreditBalance})`, `seed(db,opts)` (= ensureIndexes + seedDefaults), `toRunEvent(doc)`.
- `credit.deduct(estimated, actual)`: actual > estimated **không** trừ thêm (giữ số dư ≥ 0), chỉ ghi chú trong ledger `deduct`. Contract chưa nói case này.
- `createGenerationWithReserve`: reserve → insert generation; lỗi insert (gồm `GENERATION_EXISTS`) → refund + rethrow (đúng pattern contract 02/06).
- `generations.markSucceeded/markFailed` chỉ chuyển từ `queued|running` và trả `null` nếu đã terminal → caller chỉ finalize/refund credit khi nhận doc (chống double refund worker vs watchdog).
- Test: Mongo thật (MONGO_URL env, fallback dựng từ `env/infra.env`), DB `ugc_test_<random>` drop sau khi chạy; skip nếu không kết nối được.
- `pnpm -r build` hiện fail ở `apps/web` (`./mock/mock-api` thiếu — web-dev đang làm, ngoài phạm vi); mọi package khác build pass.

## Log
- 2026-12-17 · infra-dev · client/collections/indexes/seed + repositories (projects, messages, runs, generations, counters, events, credit, workspaceVersions, settings) + 26 test (concurrency lock/reserve/nextSeq/unique runId) · `source/packages/db/src/**`
