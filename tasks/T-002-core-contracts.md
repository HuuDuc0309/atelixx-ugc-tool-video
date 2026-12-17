---
id: T-002
title: "@ugc/core theo contract"
phase: P0
track: core
status: todo
assignee: null
depends_on: [T-001]
contracts: [00-glossary, 01-template, 02-data-model, 04-rest-api-public, 05-rest-api-admin, 06-internal-api, 07-queue-jobs, 08-events-sse, 09-agent-mcp-tools, 10-video-provider]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
Hiện thực toàn bộ contract thành code TypeScript/zod trong `@ugc/core` — nguồn type duy nhất cho mọi track.

## Nội dung
- `constants.ts`: `CONTRACT_VERSION`, hằng số, tên queue.
- `enums.ts`, `errors.ts` (`ErrorCode`, `AppError` class có `code`, `httpStatus`, `retryAfterSec?`, map code → HTTP status).
- `template.ts`: `TextFieldSchema`, `ImageSlotSchema`, `TemplateSchema` (+ refine cơ bản không cần I/O), `AgentConfigSchema`, `PublicTemplateDto`.
- `models.ts`: type document Mongo (Project, Message, Run, Generation, RunEvent, CreditAccount, LedgerEntry, WorkspaceVersion).
- `dto.ts`: DTO REST public + admin + internal (request/response) kèm zod schema cho request body.
- `jobs.ts`: `AgentRunJobSchema`, `MediaVideoJobSchema`.
- `events.ts`: `RunEventType`, `RunEventPayloads`, `RunEvent`, `STATUS_MESSAGES` (tiếng Việt).
- `tools.ts`: zod input của MCP tools.
- `provider.ts`: type `VideoModelInfo`, `GenerateVideoInput/Output` (chỉ type, không implement).
- Unit test: parse ví dụ hợp lệ/không hợp lệ cho Template, request submit, internal media job, events.

## Phạm vi
`source/packages/core/**`.

## Definition of Done
- [ ] Mọi type/schema trong contracts có mặt, tên khớp 1-1.
- [ ] Không side effect, chỉ phụ thuộc `zod`.
- [ ] Test pass; build ra `dist` + `.d.ts`.
- [ ] Ghi `CONTRACT_VERSION = 1`.

## Ghi chú
Sau khi task này `done`, `packages/core` đóng băng.

## Log
