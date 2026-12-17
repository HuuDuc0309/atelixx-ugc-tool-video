# 12 — Repo layout, ownership, import rules

```
flow_gen_video/
├─ CLAUDE.md
├─ contracts/                         # (Đức) — đóng băng
├─ tasks/                             # task files
├─ .claude/                           # settings, commands
├─ docker/
│  ├─ docker-compose.yml
│  ├─ Dockerfile.api · Dockerfile.agent · Dockerfile.web
├─ env/                               # *.env.example
├─ package.json · pnpm-workspace.yaml · tsconfig.base.json · .gitignore
└─ source/
   ├─ packages/
   │  ├─ core/        @ugc/core       # zod schema, types, enums, constants, error helpers — KHÔNG side effect
   │  ├─ db/          @ugc/db         # Mongo client, collections, repositories, ensureIndexes, seed
   │  ├─ shared/      @ugc/shared     # config loader, logger (pino), redis, storage (MinIO), events.emitEvent, http error
   │  └─ providers/   @ugc/providers  # VideoProvider + adapters + pricing
   └─ apps/
      ├─ api/         @ugc/api        # Fastify
      │  └─ src/{routes/public, routes/admin, routes/internal, services, workers, workspace, sse, server.ts}
      ├─ agent-service/ @ugc/agent-service
      │  ├─ src/{worker.ts, sdk.ts, mcp-tools.ts, prompts.ts, internal-client.ts}
      │  ├─ work_space/                # cấu hình agent (Admin sửa)
      │  └─ SDK_NOTES.md
      └─ web/         @ugc/web        # Next.js App Router
         └─ app/{page.tsx, project/[id]/page.tsx, admin/...}
```

## Import rules

| Package | Được import |
|---|---|
| `@ugc/core` | chỉ `zod` |
| `@ugc/db` | core, `mongodb` |
| `@ugc/shared` | core, db, `ioredis`, `minio`, `pino` |
| `@ugc/providers` | core |
| `@ugc/api` | core, db, shared, providers, `bullmq`, `fastify` |
| `@ugc/agent-service` | core, shared (**không** db, **không** providers), `bullmq`, `@anthropic-ai/claude-agent-sdk` |
| `@ugc/web` | core (chỉ types/schema) |

- `api` ↔ `agent-service`: **cấm** import lẫn nhau. Giao tiếp duy nhất: queue `agent.run` + internal HTTP.
- `web` gọi api qua HTTP, không import code server.

## Stack

- Node 22, pnpm 9, TypeScript 5 strict, ESM, `tsx` cho dev, `tsup`/`tsc` build.
- Test: vitest. Lint: eslint + prettier (cấu hình root).
- api: Fastify 5 + `@fastify/multipart` + `@fastify/cors`.
- web: Next.js 15 App Router, Tailwind, không design system.

## Ownership theo track (task gán track tương ứng)

| Track | Thư mục |
|---|---|
| `infra` | `docker/`, `env/`, root config, `source/packages/db`, `source/packages/shared` |
| `core` | `source/packages/core`, `contracts/` (chỉ Đức) |
| `backend` | `source/apps/api` |
| `media` | `source/packages/providers`, `source/apps/api/src/workers/media-video.ts` |
| `agent` | `source/apps/agent-service` (trừ nội dung template) |
| `content` | `source/apps/agent-service/work_space/**` (anh Thiện + Đức) |
| `web` | `source/apps/web` |
| `qa` | test E2E, script demo |
