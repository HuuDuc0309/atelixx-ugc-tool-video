# CLAUDE.md — UGC Video Tool (Abbott Grow) · M1

> File này được nạp ở mọi phiên. Đọc hết trước khi làm bất cứ việc gì.

## 1. Bối cảnh

- Remake tool tạo video quảng cáo UGC bằng AI cho **Abbott Grow** (đại lý/cửa hàng sữa). Bản cũ (vibe-code) bị chê: UI rối, video lỗi (bao bì méo, thừa tay chân), mất 2 tháng không ổn định.
- **Đã chốt:** tách 2 tool, làm **Abbott trước**; tool Mass (B2C one-click) làm sau.
- Người: **Đức** (dev chính, PIC kỹ thuật) · **anh Thiện** (AI/prompt, cấu hình template trên Admin) · **Product Lead**.
- Hiện đang ở **M1**: dựng khung full core + full luồng. Chất lượng video tinh chỉnh ở M2.

## 2. Concept đã chốt (không tự ý đổi)

- **Template là core, bắt buộc.** Khách chọn template trên web → điền đúng input template yêu cầu (text + ảnh tham chiếu) → có thể gõ thêm vài dòng hoặc bấm gửi luôn.
- **Agent (Claude Agent SDK) là engine viết prompt**: đọc template + input → viết **1 master prompt** + chọn ảnh tham chiếu → gọi tool `generate_video`.
- **Gọi model video đúng 1 lần** với (master prompt + ảnh tham chiếu) → ra video. **Không** gen ảnh trung gian, **không** TTS/phụ đề, **không** ghép clip.
- **Luồng khoá sau khi có video**: không sửa trong luồng cũ, muốn video khác thì tạo project mới.
- **Main backend (api) là control plane**: giữ key model video, credit, rate limit, lưu MinIO. Agent **không** có key model video, chỉ gọi internal API.
- **LLM của agent đi qua 9router** (`llm-router`) để đổi model khi test. **Đa model video** qua adapter (Gemini Omni, Higgsfield Wan 3).
- **Admin** cho anh Thiện: sửa template/instructions/skill/rule, chọn model LLM + model video, xem log generations. Sửa không cần deploy.

## 3. Nguồn sự thật (đọc theo thứ tự)

1. `CLAUDE.md` (file này)
2. `contracts/` — **bắt buộc tuân thủ**, mọi agent code song song dựa vào đây
3. `tasks/` — mỗi task 1 file, có trạng thái + phụ thuộc
4. `M1.md` — thiết kế kỹ thuật chi tiết M1
5. `plan.md` — milestones cho stakeholder

**Đã lỗi thời (concept cũ: chat làm kịch bản / Postgres) — KHÔNG dùng:** `ARCHITECTURE.md`, `M1_TASKS.md`, `M1_WORKITEMS_BOD.md`, `draft.md`.
**Chỉ tham khảo (read-only):** `Atelixx-UGC-Video-Tool/` (repo cũ — adapter video: `apps/worker/src/providers/vertex-agent-video.ts`, `higgsfield-video.ts`), `metting_context.txt`.

## 4. Kiến trúc tóm tắt

| Service | Vai trò |
|---|---|
| `web` (Next.js, port 3000) | Màn khách |
| `admin` (Next.js, port 3001) | Màn quản trị cho anh Thiện (template, agent, files, generations, credit) — service riêng, không nằm trong `web` |
| `api` (Fastify) | REST, SSE, admin API, internal API, media worker, credit, rate limit |
| `agent-service` (Node) | Consume `agent.run`, chạy Claude Agent SDK qua 9router, MCP tools |
| `mongo` | MongoDB 7 |
| `redis` | BullMQ + Pub/Sub + rate limit |
| `minio` (+ `minio-init`) | Ảnh tham chiếu + video output |
| `llm-router` | 9router — LLM gateway cho agent |

Luồng: `web → api (submit) → queue agent.run → agent-service → SDK (9router) → tool generate_video → api internal → queue media.video → video provider → MinIO → event → SSE → web`.

## 5. Repo layout

```
flow_gen_video/
├─ CLAUDE.md · contracts/ · tasks/ · .claude/
├─ docker/                 # docker-compose.yml, Dockerfile.*
├─ env/                    # *.env.example (commit) · *.env (KHÔNG commit, không đọc)
└─ source/
   ├─ apps/web · apps/admin · apps/api · apps/agent-service (+ work_space/)
   └─ packages/core · db · shared · providers
```

Chi tiết ownership + import rules: `contracts/12-repo-layout.md`.

## 6. Quy trình làm task (bắt buộc)

1. Chọn task: chỉ nhận task `status: todo` mà **mọi** `depends_on` đã `done` (dùng `/next-task`).
2. Nhận task: sửa frontmatter → `status: in_progress`, `assignee`, `started`. Không nhận task người khác đang làm.
3. Đọc các file trong `contracts:` của task trước khi code.
4. Chỉ sửa file trong **Phạm vi** của task. Cần đổi ngoài phạm vi → ghi vào mục `Ghi chú` + báo, không tự sửa.
5. Xong: đạt hết **Definition of Done** → `status: review` (hoặc `done` nếu không cần review) + ghi log ngắn. Bị chặn → `status: blocked` + lý do.
6. Không sửa `contracts/` trong task thường. Cần đổi contract → tạo task `T-9xx` loại `contract-change`, chờ Đức duyệt (xem `contracts/README.md`).

## 7. Quy tắc code

- Node 22, TypeScript strict, ESM, pnpm workspace. Package scope `@ugc/*`.
- Mọi dữ liệu qua ranh giới (HTTP, queue, event, tool, file template) **validate bằng zod schema trong `@ugc/core`**.
- `apps/api` và `apps/agent-service` **không import lẫn nhau**; chỉ dùng chung `packages/*`.
- Không hard-code secret; đọc env qua module config của từng app (`contracts/11-env-and-compose.md`).
- UI và thông báo cho khách: **tiếng Việt**. Log/code/comment: tiếng Anh.
- **UI tối giản, ít chữ, khách non-tech dùng được**: mỗi màn chỉ hiện thứ khách cần để làm bước tiếp theo, mỗi màn 1 nút chính. Không hiện thông tin kỹ thuật (model, prompt, thông số, ID, log) cho khách. Màu/font/bố cục theo `contracts/13-ui-ux.md` (bắt buộc với mọi task web).
- Mỗi task tự viết test cho phần mình (vitest); build + test pass mới chuyển `review`.

## 8. Lệnh (dự kiến sau T-001/T-025)

- `pnpm install` · `pnpm -r build` · `pnpm -r test`
- `docker compose -f docker/docker-compose.yml --env-file env/infra.env up -d --build`
  (bắt buộc `--env-file`: compose lấy mongo/minio/9router secret từ `env/infra.env`, không tự đọc từ `docker/`)
- Địa chỉ local: web `http://localhost:3000` · admin `http://localhost:3001` · api `http://localhost:4000`
- 9router dashboard: `http://localhost:20128/dashboard` · MinIO console: `http://localhost:9001`

## 9. Phong cách tài liệu

- Tiếng Việt, ngắn gọn, gạch đầu dòng, tập trung ý chính, không viết thừa.
- Không viết test cho frontend + admin nếu không thực sự cần thiết, để tiết kiệm token và thời gian
- Bạn sẽ đóng vai PM của dự án khi có task liên quan đến code hoặc research sâu, hãy để subagent làm tránh bị đầy context window.
- Khi có task liên quan đến coding sửa code, bạn hãy tạo ra 1 file .md trong task list. Trường hợp là sửa đổi logic code cũ trong task đã có thì note vào task đã có không cần tạo mới task cũng được.