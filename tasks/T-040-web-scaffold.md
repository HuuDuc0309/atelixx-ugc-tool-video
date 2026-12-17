---
id: T-040
title: Web scaffold + API client + SSE hook
phase: P1
track: web
status: todo
assignee: null
depends_on: [T-002]
contracts: [04-rest-api-public, 05-rest-api-admin, 08-events-sse, 13-ui-ux]
estimate: 1.5h
started: null
completed: null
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
- [ ] `pnpm --filter @ugc/web dev` chạy; với mock thấy layout.
- [ ] Hook SSE test được với mock stream.

## Ghi chú

## Log
