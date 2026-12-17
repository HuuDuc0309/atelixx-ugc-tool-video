---
id: T-001
title: Monorepo scaffold
phase: P0
track: infra
status: done
assignee: infra-dev
depends_on: []
contracts: [12-repo-layout, 11-env-and-compose]
estimate: 1h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Tạo khung monorepo pnpm rỗng đúng layout để các track khác bắt đầu song song.

## Nội dung
- Root: `package.json` (scripts `build`, `test`, `lint`, `dev`), `pnpm-workspace.yaml` (`source/packages/*`, `source/apps/*`), `tsconfig.base.json` (strict, ESM, NodeNext), `.gitignore` (node_modules, dist, `env/*.env`, `work_space/.versions`, `.next`), eslint + prettier, `.nvmrc` (22).
- Tạo package rỗng có `package.json` + `tsconfig.json` + `src/index.ts` placeholder: `@ugc/core`, `@ugc/db`, `@ugc/shared`, `@ugc/providers`, `@ugc/api`, `@ugc/agent-service`.
- `@ugc/web`: chỉ tạo thư mục + `package.json` placeholder (T-040 khởi tạo Next.js).
- Vitest config dùng chung.
- Thư mục `docker/`, `env/` rỗng (có `.gitkeep`).

## Phạm vi
Root config, `source/**/package.json`, `source/**/tsconfig.json`, `source/**/src/index.ts` placeholder, `docker/.gitkeep`, `env/.gitkeep`.

## Definition of Done
- [x] `pnpm install` thành công.
- [x] `pnpm -r build` và `pnpm -r test` chạy (pass với placeholder).
- [x] Layout khớp `contracts/12-repo-layout.md`.

## Ghi chú
- Mỗi package có thêm `tsconfig.build.json` (loại `*.test.ts` khỏi dist) + `src/index.test.ts` placeholder.
- Dep đã cài sẵn theo import rules (zod, mongodb, ioredis, minio, pino, google-auth-library, fastify 5, @fastify/multipart, @fastify/cors, bullmq, claude-agent-sdk) để hạn chế `pnpm add` song song. zod là v4.
- `@ugc/web` mới có `package.json` placeholder (dep `@ugc/core`), build/test chỉ echo.

## Log
- 2026-12-17 · scaffold monorepo pnpm, 7 package, cài dep, `pnpm install`/`-r build`/`-r test` pass · `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.config.ts`, `eslint.config.js`, `.prettierrc.json`, `source/**`
