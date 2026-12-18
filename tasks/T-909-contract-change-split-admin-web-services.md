---
id: T-909
title: "Contract-change: tách admin và web khách thành 2 service (2 port, 2 URL)"
phase: P1
track: infra
type: contract-change
status: in_progress
assignee: subagent (opus)
depends_on: [T-044, T-905]
contracts: [11-env-and-compose, 12-repo-layout, 13-ui-ux]
estimate: 5h
started: 2026-12-18
---

## Mục tiêu
Hiện admin (`/admin/*`) và màn khách cùng nằm trong 1 app Next (`apps/web`, port 3000). Tách thành **2 service độc lập**: khách `web` (3000) và `admin` (3001 — host port cấu hình được), mỗi service có URL riêng, build/chạy/deploy riêng. Bước đệm cho T-910 (refactor UI khách).

## Thiết kế (PM chốt, subagent chi tiết hoá)
- App mới `source/apps/admin` (Next 15, cùng stack với `web`): chuyển `app/admin/**` → `app/**` của admin app (trang chủ admin `/`, `/templates`, `/agent`, `/files`, `/generations`, `/credit`), cùng `components/admin/**` và phần `lib/` admin cần.
- `apps/web` **chỉ còn màn khách**: xoá `app/admin`, `components/admin`, mock/api admin không dùng; `/admin` trên web trả 404. Không để đường link nào từ web sang admin.
- **Không import chéo `apps/web` ↔ `apps/admin`.** Code dùng chung (api client, type DTO, `cn`, format, UI primitives, tokens CSS) đặt trong package workspace mới (vd `source/packages/web-kit`, `@ugc/web-kit`) **hoặc** sao chép phần nhỏ — chọn cách ít xáo trộn nhất, không làm vỡ test hiện có; ghi quyết định vào contract 12.
- Compose: service `admin` mới (image `abbott-ugc-admin:local`, `docker/Dockerfile.admin` + `.dockerignore`, `env/admin.env.example`, host port `${ADMIN_HOST_PORT:-3001}`, healthcheck như web, `depends_on` api). `NEXT_PUBLIC_API_URL` build-arg như web.
- **CORS/origin của api**: hiện có `WEB_ORIGIN` (1 giá trị). Cho phép thêm `ADMIN_ORIGIN` (api đọc cả hai, tương thích ngược khi chỉ có `WEB_ORIGIN`); kiểm tra cookie/header admin auth (đọc `routes/admin/**` + cách web gửi admin token hiện tại) vẫn chạy khi admin ở origin khác. Admin vẫn cần cơ chế xác thực hiện có — không đổi.
- Cập nhật README/lệnh: `CLAUDE.md` §8 **không sửa** (user đang sửa dở) → ghi gợi ý vào mục Ghi chú của task; sửa `docker/README.md` nếu có.
- `pnpm -r build/test` phải chạy với app mới; `pnpm-workspace.yaml` đã glob `source/apps/*` (kiểm tra); lockfile cập nhật (`pnpm install`) nếu thêm package/app.

## Phạm vi
`contracts/11-env-and-compose.md`, `contracts/12-repo-layout.md`, `contracts/13-ui-ux.md` (chỉ mục 6 admin nếu cần), `contracts/README.md` (changelog), `docker/**`, `env/*.env.example`, `source/apps/web/**` (chỉ để gỡ admin), `source/apps/admin/**` (mới), `source/packages/web-kit/**` (nếu chọn), `source/apps/api/src/{config|bootstrap|app}.ts` + `source/packages/shared/src/config.ts` (CORS `ADMIN_ORIGIN`) + test, `pnpm-lock.yaml`, `package.json`/workspace files nếu cần.

## Definition of Done
- [ ] `apps/admin` chạy độc lập tại port riêng; mọi trang admin hiện có hoạt động như cũ (templates, agent, files kiểu VS Code, generations, credit).
- [ ] `apps/web` không còn code/route admin; `/admin` → 404.
- [ ] compose có service `admin`; `docker compose config` hợp lệ; Dockerfile.admin build được (nếu Docker chạy được trên máy — nếu không, ghi rõ chưa build image).
- [ ] api CORS chấp nhận cả `WEB_ORIGIN` và `ADMIN_ORIGIN`; có test.
- [ ] Không import chéo giữa 2 app; không secret mới trong env của web/admin.
- [ ] build + typecheck + test pass (api, shared, web, admin).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`.
- Không viết test frontend/admin mới trừ khi thật cần (CLAUDE.md §9); giữ test hiện có chạy được (chuyển cùng file nếu file thuộc phần admin).
- Docker có thể chậm/treo: nếu `docker` không phản hồi trong 60s thì bỏ qua bước build image và ghi rõ.
