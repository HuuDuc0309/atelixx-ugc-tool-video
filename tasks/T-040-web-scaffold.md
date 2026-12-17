---
id: T-040
title: Web scaffold + API client + SSE hook
phase: P1
track: web
status: done
assignee: web-dev
depends_on: [T-002]
contracts: [04-rest-api-public, 05-rest-api-admin, 08-events-sse, 13-ui-ux]
estimate: 1.5h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Nền web để 4 task màn hình (T-041..T-044) làm song song, chạy được với mock trước khi api xong.

## Nội dung
- Next.js 15 App Router + TypeScript + Tailwind trong `source/apps/web`; design token (màu, font Be Vietnam Pro, radius) + `components/ui/` theo `contracts/13-ui-ux.md`.
- `lib/api.ts`: client typed theo DTO `@ugc/core` (public + admin), parse body lỗi chuẩn.
- `lib/use-project-events.ts`: hook `EventSource` tới `/api/projects/:id/events`, reconnect với `Last-Event-ID`, trả danh sách event + trạng thái suy ra (đang chạy / video / lỗi / locked).
- `lib/mock/`: mock data + bật bằng `NEXT_PUBLIC_USE_MOCK=1` (template mẫu, project, chuỗi event giả lập).
- Layout chung: header (tên tool, link Admin, số dư credit), container desktop.

## Phạm vi
`source/apps/web/**` (trừ các trang của T-041..T-044).

## Definition of Done
- [x] `pnpm --filter @ugc/web dev` chạy; với mock thấy layout.
- [x] Hook SSE test được với mock stream.

## Ghi chú
- Trang `/`, `/admin`, `/project/[id]` hiện là placeholder có layout chung; nội dung thật do T-041..T-044.
- `lib/api.ts` đã có đủ method public + admin theo DTO `@ugc/core`; chưa nối api thật (dùng `NEXT_PUBLIC_USE_MOCK=1`).

## Log
- 2026-12-17 · web-dev · Next 15 App Router + Tailwind 4 + token theo contracts/13; components/ui (button/card/chip/image-slot/status-view/step-card/template-card/toast/video-player), app-header; lib/api.ts typed + ApiError; use-project-events (EventSource + Last-Event-ID + reconnect); lib/mock (data/mock-api/mock-events/store). Build pass, 46 test pass.
- 2026-12-17 · PM · Review: build OK, 46/46 test OK, dev server `/`, `/admin`, `/project/p-1` trả 200 render layout + tiếng Việt đúng.
