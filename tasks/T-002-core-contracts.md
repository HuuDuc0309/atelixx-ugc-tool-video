---
id: T-002
title: "@ugc/core theo contract"
phase: P0
track: core
status: done
assignee: core-dev
depends_on: [T-001]
contracts: [00-glossary, 01-template, 02-data-model, 04-rest-api-public, 05-rest-api-admin, 06-internal-api, 07-queue-jobs, 08-events-sse, 09-agent-mcp-tools, 10-video-provider]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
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
- [x] Mọi type/schema trong contracts có mặt, tên khớp 1-1.
- [x] Không side effect, chỉ phụ thuộc `zod`.
- [x] Test pass; build ra `dist` + `.d.ts`.
- [x] Ghi `CONTRACT_VERSION = 1`.

## Ghi chú
Sau khi task này `done`, `packages/core` đóng băng.

Quyết định khi contract mơ hồ / xung đột (không sửa contract):
- Doc Mongo của `run_events` đặt tên `RunEventDoc`/`RunEventDocSchema` (task ghi "RunEvent" trong models.ts, trùng tên envelope `RunEvent` ở 08). `RunEvent` = envelope API/SSE.
- `RunEvent` (không tham số) là discriminated union theo `type` để narrow payload; `RunEvent<'status'>` vẫn dùng được như contract.
- Field contract ghi `string` nhưng có enum rõ ràng → dùng enum (chặt hơn, vẫn tương thích): `RunDto.error.code`, `VideoResultDto.error.code`, `GenerationLogDto.provider/status/error.code/params.aspectRatio`, `ProjectContextDto.project.status`, `run.status`.
- Mỗi enum xuất 3 tên: `Xxx` (tuple const), `type Xxx` (union), `XxxSchema` (zod).
- `TemplateSchema` có `superRefine` (key trùng trên cả textFields + imageSlots, tổng `max` ≤ `MAX_REF_IMAGES`). Refine theo giới hạn model tách thành hàm thuần `validateTemplateAgainstModels(t, models)`; refine cần I/O (file tồn tại) do api làm. Thêm `TemplateBaseSchema` (chưa refine) vì zod v4 không cho `.extend/.pick` trên object đã refine.
- `ImageSlotSchema` có refine `min <= max` (nên là `ZodPipe`, không `.extend` được).
- Admin `GET /templates` (`Template & {version, valid, errors}`) với template lỗi không thể là `Template` đầy đủ → `AdminTemplateDto` là union theo `valid`: `true` = Template đầy đủ; `false` = loose object có `slug` (tên thư mục), `name?`, field đọc được.
- `ErrorBody.error` thêm `errors?: string[]` optional (cho `422 TEMPLATE_INVALID` "với errors[]" ở contract 05).
- Endpoint không ghi body trả về (`runs/start`, `runs/finish` 200; `DELETE files`; `restore`) → đề xuất `InternalOkRes = {ok:true}`, `DeleteFileRes = {path, backupPath}`, `RestoreFileRes = WriteFileRes`.
- `AdminVideoModelDto` = `VideoModelInfo + configured` (gồm cả `minRefImages`; contract 05 không liệt kê nhưng contract 10 `listVideoModels()` có).
- `provider.ts`: dữ liệu binary kiểu `Uint8Array` (generic `TData extends Uint8Array`) thay `Buffer` để web import được; `Buffer` là subtype nên providers dùng `GenerateVideoInput<Buffer>`. `ProviderError` class + `getVideoProvider/listVideoModels/estimateCost` để ở `@ugc/providers` (core chỉ type); core có `ProviderErrorCode`, `VideoPricingSchema`, `pricingKey`, `checkVideoParams`.
- MCP tool: xuất cả raw shape (`GenerateVideoToolInputShape`, cho SDK `tool()`) và `...Schema`. Lỗi tool `TIMEOUT` vẫn phải có `message` (dùng `DEFAULT_ERROR_MESSAGES.TIMEOUT`).
- `SubmitProjectReqSchema` chỉ phần text multipart (`inputValues` nhận JSON string, `note`); kiểm tra theo template + ảnh dùng hàm thuần `validateSubmission(inputSchema, {...})` (message tiếng Việt), web và api dùng chung.
- `InternalEventReqSchema` chỉ cho `type` = `status` | `assistant.message`; `projectId/runId` là UUID.
- Query phân trang: `limit` coerce từ string; public mặc định 20 (max 100), admin mặc định 50 (max 200) — max do core tự đặt.
- `AdjustCreditReq.amount` ≠ 0; `note` ≤ 500 (tự đặt).
- Giới hạn trong schema dùng giá trị mặc định (`MAX_PROMPT_CHARS`, `MAX_REF_IMAGES`); env chỉ được siết chặt hơn, app tự check thêm.

## Log
- 2026-12-17 · core-dev · Hiện thực contract 00–10 thành zod/TS trong `@ugc/core` (constants, enums, errors, common, provider, template, events, models, jobs, tools, dto) + 55 test vitest; build/test pass, `pnpm -r build` pass · `source/packages/core/src/*`
