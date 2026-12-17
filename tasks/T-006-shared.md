---
id: T-006
title: "@ugc/shared — config, logger, redis, storage, events"
phase: P0
track: infra
status: done
assignee: infra-dev
depends_on: [T-002, T-005]
contracts: [03-storage, 08-events-sse, 11-env-and-compose]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Tiện ích hạ tầng dùng chung cho api (và phần cho phép của agent-service).

## Nội dung
- `config.ts`: `loadConfig(schema)` đọc `process.env` + validate zod, báo lỗi rõ biến thiếu. Export schema env cho api và agent (theo contract 11).
- `logger.ts`: pino, field chuẩn `service`, `projectId`, `runId`, `generationId`.
- `redis.ts`: `createRedis(url)`, `publish`, `subscribe(channel, cb)`.
- `storage.ts`: MinIO client — `putObject`, `getObject` (stream), `statObject`, `getRange`, `presignGet`, `keys.inputImage(projectId, imageId, ext)`, `keys.video(projectId, generationId)`.
- `events.ts`: `emitEvent({db, redis}, {projectId, runId, type, payload})` = nextSeq → insert → publish `project:<id>`.
- `internal-http.ts`: client fetch có `X-Service-Token`, parse body lỗi chuẩn thành `AppError` (agent-service dùng).
- Test: emitEvent seq tăng + publish; storage key helpers.

## Phạm vi
`source/packages/shared/**`.

## Definition of Done
- [x] API module đúng tên như trên, có type.
- [x] agent-service import được `config`, `logger`, `internal-http` mà **không** kéo theo `@ugc/db`/MinIO (tách entrypoint `@ugc/shared/agent` nếu cần).
- [x] Test pass.

## Ghi chú
- Entrypoint tách: `@ugc/shared/agent` (subpath `exports` trong package.json) chỉ export `AgentEnvSchema`, `ConfigError`, `loadConfig`, `createLogger`, `createInternalHttp`, `isInternalAppError` + types. Đã kiểm tra `dist/agent.js`: chỉ import `@ugc/core`, `pino`, `zod`, `node:stream` — không có `@ugc/db`/`minio`/`ioredis`.
- `emitEvent` tái dùng `repos.events.insert` (seq do `@ugc/db` cấp qua counters, insert tự validate payload) rồi publish RunEvent JSON lên `projectEventsChannel(projectId)`. Chấp nhận `{repos}` hoặc `{db}` (tự tạo repos).
- `subscribe` dùng connection riêng (`client.duplicate()`), tự disconnect nếu subscribe lỗi; `close()` idempotent.
- `createStorage` nhận `MINIO_PUBLIC_URL`/`MINIO_PUBLIC_ENDPOINT` (publicEndpoint): nếu có, **presign bằng origin public** (không ký rồi đổi host — ký xong đổi host làm hỏng chữ ký). Không có thì ký bằng endpoint nội bộ.
- Khoảng trống contract 11 (cần task `T-9xx` contract-change): `MINIO_PUBLIC_URL`, `MINIO_PUBLIC_ENDPOINT`, `VIDEO_FAKE`, `VIDEO_FAKE_MODE`, `VIDEO_FAKE_FAIL_TIMES`, `VIDEO_FAKE_DELAY_MS`, `SSE_HEARTBEAT_MS`, `LOG_LEVEL`, `LOG_FORMAT`, `MONGO_DB_NAME` chưa có trong contract 11 nhưng ApiEnvSchema chấp nhận/cần cho M1.
- Test: 28 passed + 4 skipped (32). Live Redis/Mongo/MinIO chạy opt-in qua env (`REDIS_URL`, `MONGO_URL`, `MINIO_*`); không set env thì skip, không đọc file `env/*.env`.
- Deps: chỉ thêm `zod` vào dependencies của shared (đã có trong lockfile store — không tải gói mới). Không thêm `mongodb` (test dùng `@ugc/db`); các dep cũ `ioredis`/`minio`/`pino` giữ nguyên. Thêm subpath export `./agent`.

## Log
- 2026-12-17 · infra-dev: Hoàn thành T-006. Viết `config/logger/redis/storage/events/internal-http` + entrypoint `@ugc/shared/agent`; test 28 pass + 4 skip, build + typecheck pass. Deps: thêm `zod`, thêm export `./agent`, không thêm `mongodb` (test dùng `@ugc/db`, live test opt-in qua env).
