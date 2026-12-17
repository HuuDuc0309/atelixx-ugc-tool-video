---
id: T-018
title: Watchdog run treo
phase: P2
track: backend
status: todo
assignee: null
depends_on: [T-014]
contracts: [07-queue-jobs, 02-data-model]
estimate: 0.5h
started: null
completed: null
---

## Mục tiêu
Không project nào kẹt `running` mãi khi agent/worker chết.

## Nội dung
- Interval 60s: run `running|queued` quá `RUN_STALE_MS` → run `failed` (`TIMEOUT`), project `failed`, generation chưa xong → `failed` + refund, emit `run.error` + `run.locked`.
- Chỉ 1 instance chạy (lock Redis `SET NX EX`).

## Phạm vi
`source/apps/api/src/workers/watchdog.ts`.

## Definition of Done
- [ ] Test: run giả quá hạn → bị đóng đúng, credit hoàn.

## Ghi chú

## Log
