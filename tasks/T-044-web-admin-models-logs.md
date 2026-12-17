---
id: T-044
title: Admin — model, log generations, credit
phase: P1
track: web
status: todo
assignee: null
depends_on: [T-040]
contracts: [05-rest-api-admin, 13-ui-ux]
estimate: 2h
started: null
completed: null
---

## Mục tiêu
So sánh chất lượng theo model LLM / model video / phiên bản template; quản lý cấu hình agent và credit.

## Nội dung
- `app/admin/agent`: sửa `config/agent.json` (default model dropdown từ 9router, maxTurns, extraSystemPrompt), link mở dashboard 9router (`http://localhost:20128/dashboard`), danh sách model video + trạng thái `configured`.
- `app/admin/generations`: bảng log (template, version, model video, model LLM, trạng thái, chi phí, thời gian), filter; chi tiết: master prompt (copy được), ảnh tham chiếu, input khách, video player. Chế độ so sánh 2 generation cạnh nhau.
- `app/admin/credit`: số dư + form điều chỉnh.
- Nav admin chung (Templates · Files · Agent · Generations · Credit).

## Phạm vi
`source/apps/web/app/admin/agent/**`, `app/admin/generations/**`, `app/admin/credit/**`, `app/admin/layout.tsx`, `components/admin/generations/**`.

## Definition of Done
- [ ] Xem được master prompt + video của mọi lần gen.
- [ ] Đổi default model → lần gen sau log `agentModel` mới.

## Ghi chú

## Log
