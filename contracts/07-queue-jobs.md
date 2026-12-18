# 07 — Queue & jobs (BullMQ trên Redis)

| Queue | Producer | Consumer | Concurrency |
|---|---|---|---|
| `agent.run` | api (submit) | agent-service | env `WORKER_CONCURRENCY` (M1 = 1) |
| `media.video` | api (internal media job) | api (media worker) | env `RATE_VIDEO_CONCURRENCY` (M1 = 1) + limiter `RATE_VIDEO_PER_MIN`/phút |

Tên queue export từ `@ugc/core`: `QUEUE_AGENT_RUN = 'agent.run'`, `QUEUE_MEDIA_VIDEO = 'media.video'`.

## `agent.run`

```ts
const AgentRunJobSchema = z.object({
  runId: z.string().uuid(),
  projectId: z.string().uuid(),
  trigger: z.literal('create'),
});
```
- `jobId` BullMQ = `runId` (chống enqueue trùng).
- Options: `attempts: 1` (agent không tự retry — lỗi thì run `failed`), `removeOnComplete: 1000`, `removeOnFail: 1000`.
- Consumer luôn gọi `/internal/runs/:runId/finish` trong `finally` (kể cả crash bắt được) để project không kẹt `running`.

## `media.video`

```ts
const MediaVideoJobSchema = z.object({
  generationId: z.string().uuid(),
  stub: z.boolean().optional(),   // v5 (T-911): chỉ tham khảo; worker quyết theo generation.stub
});
```
- `jobId` BullMQ = `generationId`.
- Options: `attempts: 2`, `backoff: { type: 'exponential', delay: 10000 }` — chỉ retry lỗi tạm thời (network, 5xx, timeout provider). Lỗi vĩnh viễn (400 từ provider, nội dung bị chặn) → `UnrecoverableError`.
- Worker cập nhật `generations.status` `running` → `succeeded|failed`, xử lý credit (deduct/refund) và phát event (`08-events-sse.md`).
- **v5 (T-911):** generation có `stub: true` (chỉ tạo bởi project debug) → worker dùng `FakeVideoProvider` (`getStubVideoProvider`, mặc định fake cho provider đó), `actualCost = 0`, **không reserve/deduct/refund credit**, vẫn lưu MinIO + emit `status`/`artifact.created` như thường. `stub` trên job payload chỉ mang tính thông tin — worker đọc `generation.stub` từ Mongo nên message cũ/giả không thể biến lượt trả tiền thành lượt miễn phí.

## Watchdog (api, mỗi 60s)

- Run `running` quá `RUN_STALE_MS` (mặc định 20') → set `failed` + `TIMEOUT`, project `failed`, refund generation chưa xong.
