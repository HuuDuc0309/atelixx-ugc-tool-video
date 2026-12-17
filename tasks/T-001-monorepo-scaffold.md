---
id: T-001
title: Monorepo scaffold
phase: P0
track: infra
status: todo
assignee: null
depends_on: []
contracts: [12-repo-layout, 11-env-and-compose]
estimate: 1h
started: null
completed: null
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
- [ ] `pnpm install` thành công.
- [ ] `pnpm -r build` và `pnpm -r test` chạy (pass với placeholder).
- [ ] Layout khớp `contracts/12-repo-layout.md`.

## Ghi chú

## Log
