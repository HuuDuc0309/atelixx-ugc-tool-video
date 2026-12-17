---
id: T-018
title: Watchdog run treo
phase: P2
track: backend
status: review
assignee: api-dev4
depends_on: [T-014]
contracts: [07-queue-jobs, 02-data-model]
estimate: 0.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Không project nào kẹt `running` mãi khi agent/worker chết.

## Nội dung
- Interval 60s: run `running|queued` quá `RUN_STALE_MS` → run `failed` (`TIMEOUT`), project `failed`, generation chưa xong → `failed` + refund, emit `run.error` + `run.locked`.
- Chỉ 1 instance chạy (lock Redis `SET NX EX`).

## Phạm vi
`source/apps/api/src/workers/watchdog.ts`.

## Definition of Done
- [x] Test: run giả quá hạn → bị đóng đúng, credit hoàn.

## Ghi chú
- Đã làm trong phạm vi: `workers/watchdog.ts` (+ test cạnh bên `watchdog.test.ts`, đúng mẫu `media-video.ts` + `.test.ts` của repo).
  - `tick()` 1 lượt có lock: `SET watchdog:lock <holder> EX <interval-5s> NX`; không lấy được lock → `{ran:false}`; Redis lỗi → bỏ lượt (không chạy khi chưa khoá).
  - Run stale (`queued` quá `createdAt`, `running` quá `startedAt`) → `runs.finish` (conditional) → thắng mới đóng tiếp; project `failed` với `expectedStatus: 'running'`; generation chưa xong của run → `markFailed(TIMEOUT)` → chỉ bên thắng refund qua `CreditService.refund` (idempotent theo `generationId` của T-904, không bao giờ hoàn 2 lần); emit `status video/error`, `run.error`, `run.locked` (lỗi emit chỉ log, không rollback).
  - Thêm orphan sweep (cùng file, không đổi contract): generation stale mà run đã terminal/mất (vd. lượt trước chết giữa đóng run và settle) → settle lại; generation của run còn active thì bỏ qua (nhánh run lo). Cần query `collections.generations` nên có adapter `createWatchdogRepos(repos)` xuất từ file này.
  - Lỗi refund/DB của 1 generation/run chỉ log `error` (kèm `generationId` + `estimatedCost` để đối soát) và không chặn các run khác; run vẫn nhận đủ `run.error` + `run.locked`.
- Ngoài phạm vi (chưa làm, cần task khác): chưa wire vào `bootstrap.ts` (`watchdog.start()` / `stop()` khi shutdown) và chưa thêm env `RUN_STALE_MS` vào phần tử config truyền vào (mặc định lấy hằng `@ugc/core`; `ApiEnv` đã có `RUN_STALE_MS`). Bootstrap đang bị T-025 sửa docker song song nên không đụng.
- Giới hạn đã biết: nếu `markFailed` thắng nhưng refund lỗi, lần sau orphan sweep không thấy generation nữa (đã `failed`) → cần đối soát từ log/ledger (cùng loại rủi ro T-904, standalone Mongo không transaction).

## Log
- 2026-12-17 (api-dev4): nhận task, viết `workers/watchdog.ts` + `watchdog.test.ts` (17 test: stale running/queued, generation queued/running, run tươi, idempotent, agent finish trước, worker settle trước, project không còn running, refund lỗi → log đối soát, orphan sweep, 1 run lỗi không chặn lượt, emit lỗi, lock NX/EX + TTL, Redis lỗi, interval + stop). `pnpm --filter @ugc/api typecheck` + `build` pass; test api chạy từng file đều pass (watchdog 17, media 17, server 9, sse 12+10, workspace 19+7, credit 2, rate-limit 5, index 1). Chạy cả suite 1 lượt bị worker exit 134 (thiếu RAM, đã biết) nên chạy per-file. Chuyển `review`.
