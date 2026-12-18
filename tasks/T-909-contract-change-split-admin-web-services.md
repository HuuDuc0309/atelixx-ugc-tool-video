---
id: T-909
title: "Contract-change: tách admin và web khách thành 2 service (2 port, 2 URL)"
phase: P1
track: infra
type: contract-change
status: review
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
- [x] `apps/admin` chạy độc lập tại port riêng (3001); mọi trang admin hiện có hoạt động như cũ (templates, agent, files kiểu VS Code, generations, credit) — `next build` ra đủ route `/`, `/templates`, `/templates/[slug]`, `/agent`, `/files`, `/generations`, `/credit`; container `/templates`, `/files` = 200.
- [x] `apps/web` không còn code/route admin; `/admin` → 404 (không có route; header bỏ link "Quản trị"; api client + mock chỉ còn phần public).
- [x] compose có service `admin`; `docker compose config` hợp lệ; `Dockerfile.admin` build được (tag thử `abbott-ugc-admin:t909-test`, đã xoá; `Dockerfile.web` cũng build lại OK sau khi thêm COPY manifest admin).
- [x] api CORS chấp nhận cả `WEB_ORIGIN` và `ADMIN_ORIGIN`; có test (`server.test.ts` 4 case, `config.test.ts` 1 case).
- [x] Không import chéo giữa 2 app; không secret mới trong env của web/admin.
- [x] build + typecheck + test pass (api 203, shared 30, web 82, admin 40).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chỉ 1 subagent một lúc; không commit (PM commit); không đụng `CLAUDE.md`, `work_space/.claude/skills/video-prompt-writing/SKILL.md`, `work_space/templates/**`.
- Không viết test frontend/admin mới trừ khi thật cần (CLAUDE.md §9); giữ test hiện có chạy được (chuyển cùng file nếu file thuộc phần admin).
- Docker có thể chậm/treo: nếu `docker` không phản hồi trong 60s thì bỏ qua bước build image và ghi rõ.
- Quyết định kiến trúc: **sao chép, không tạo `@ugc/web-kit`** (ghi trong contract 12). Admin có bản riêng `lib/{api,api-types,api-error,env,cn}.ts` (chỉ endpoint admin + `getCredit`), `lib/mock/*` (chỉ phần admin; test mock admin chuyển sang `apps/admin/lib/mock/mock-api.test.ts`), `components/ui/{button,card,chip,status-view,toast}.tsx`, `app/globals.css`. Web giữ nguyên phần public, chỉ gỡ admin.
- Admin: `app/**` = các trang cũ bỏ tiền tố `/admin` (`git mv`); `app/layout.tsx` gộp shell cũ (nav) + font + ToastProvider; `components/admin/**` giữ nguyên đường dẫn; mọi href nội bộ `/admin/x` → `/x`. `app/page.tsx` redirect `/templates`.
- CORS: `ADMIN_ORIGIN` (optional, `@ugc/shared` ApiEnvSchema) + `allowedOrigins()` trong `apps/api/src/server.ts` (WEB + ADMIN, bỏ `/` cuối, bỏ trùng). Admin chưa có auth (contracts/05) và client không gửi cookie → không cần `credentials`. Compose pin `ADMIN_ORIGIN=${ADMIN_ORIGIN:-http://localhost:${ADMIN_HOST_PORT:-3001}}` cho container api (đè `env/api.env`).
- `env/admin.env.example` mới; compose dùng `env_file ... required: false` (file thật tuỳ chọn vì chỉ có `NEXT_PUBLIC_API_URL`, thực tế là build-arg). `Dockerfile.{api,agent,web}` thêm `COPY source/apps/admin/package.json` để `--frozen-lockfile` khớp importer mới.
- Gợi ý sửa `CLAUDE.md` (user tự sửa, subagent không đụng): §4 bảng thêm `admin` (Next.js, port 3001, màn quản trị); §5 layout thêm `apps/admin`; §8 thêm `admin` vào lệnh `up -d api agent-service web admin`, dashboard admin `http://localhost:3001`; mục "Admin" ở §2 ghi "app riêng `apps/admin`".
- Chưa chắc / để Đức xem: (1) token UI (`globals.css`, `components/ui`) nay có 2 bản — đổi token phải sửa cả 2 (T-910 refactor UI khách cần nhớ); nếu muốn tách `packages/web-kit` thì mở contract-change riêng. (2) Admin vẫn không auth; origin riêng chỉ tách URL, chưa tách quyền — M3+ nên bảo vệ cổng 3001/api admin. (3) Mock admin `getGeneration` giờ trả `inputValues/note/messages` rỗng (không còn project store) — chỉ ảnh hưởng demo `NEXT_PUBLIC_USE_MOCK=1`. (4) `contracts/04` dòng CORS vẫn ghi chỉ `WEB_ORIGIN` — đã bổ sung ở contract 11 (04 ngoài phạm vi task).

## Log
- 2026-12-18 (subagent opus): tách `apps/admin`, gỡ admin khỏi `apps/web`, thêm `ADMIN_ORIGIN` CORS + test, compose/Dockerfile/env/README, cập nhật contract 11/12/13 + changelog, `pnpm install --offline` (lockfile thêm importer `source/apps/admin`). Build/typecheck/test pass (api, shared, web, admin); image admin + web build thử OK. Chưa commit (PM commit). status → review.
