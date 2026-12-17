---
id: T-006
title: "@ugc/shared — config, logger, redis, storage, events"
phase: P0
track: infra
status: todo
assignee: null
depends_on: [T-002, T-005]
contracts: [03-storage, 08-events-sse, 11-env-and-compose]
estimate: 2h
started: null
completed: null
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
- [ ] API module đúng tên như trên, có type.
- [ ] agent-service import được `config`, `logger`, `internal-http` mà **không** kéo theo `@ugc/db`/MinIO (tách entrypoint `@ugc/shared/agent` nếu cần).
- [ ] Test pass.

## Ghi chú

## Log
