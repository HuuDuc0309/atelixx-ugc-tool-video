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
- Consumer luôn "chốt" run trong `finally` (kể cả crash bắt được) để project không kẹt `running`: **đã có job media được nhận** → `POST /internal/runs/:runId/handoff` (run vẫn `running`, worker `media.video` chốt; v8, T-920), **chưa có job** → `POST /internal/runs/:runId/finish` (`failed`).
- v8: job `agent.run` kết thúc ngay sau khi `generate_video` được nhận (phiên SDK bị cắt bằng hook `PostToolUse`, 09), nên worker (concurrency `WORKER_CONCURRENCY`) được giải phóng trong vài giây thay vì giữ tới khi video xong — các run kế tiếp không chờ nhau.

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
- **v8 (T-920): worker chốt run.** Khi generation kết thúc **cuối cùng** — `succeeded`, hoặc `failed` không retry (kể cả nhánh `UnrecoverableError` + hoàn credit) — worker gọi hàm chốt run dùng chung (`createRunFinalizer`, 06): run `completed|failed`, project (`expectedStatus:'running'`), lưu tin nhắn assistant mặc định (thành công: `RUN_COMPLETED_MESSAGE`; lỗi: `error.message` chuẩn), phát `run.completed`\|`run.error` + `run.locked`. Thứ tự: `status video done` → `artifact.created` → `run.completed` → `run.locked` (lỗi: `status video error` → `run.error` → `run.locked`). **Không** chốt khi lỗi tạm sẽ retry (job quay lại `queued`). Credit/event lỗi sau khi video đã giao vẫn chốt run `completed` (rồi mới báo lỗi đối soát). Hàm chốt idempotent: run đã đóng bởi watchdog/agent → no-op (không phát lại); generation bị watchdog giành trước (`markSucceeded/markFailed` = null) → worker không đụng run.
- **v8 debug:** với project `debug`, worker ghi `debug_events` (+ publish `debug:<runId>`, cùng seq/collection với agent-service): `step media_job_status` mỗi lần đổi trạng thái (`running`, `queued` + `retry:true`, `succeeded` kèm `durationSec`/`actualCost`/`providerCost`, `failed` kèm `error`) và cuối cùng `step run_finished {status, error, generation:{id,status}, source:'media_worker', closedByWorker}` (`closedByWorker:false` = run đã được bên khác đóng).
- **v5 (T-911):** generation có `stub: true` (chỉ tạo bởi project debug) → worker dùng `FakeVideoProvider` (`getStubVideoProvider`, mặc định fake cho provider đó), `actualCost = 0`, **không reserve/deduct/refund credit**, vẫn lưu MinIO + emit `status`/`artifact.created` như thường. `stub` trên job payload chỉ mang tính thông tin — worker đọc `generation.stub` từ Mongo nên message cũ/giả không thể biến lượt trả tiền thành lượt miễn phí.

## Watchdog (api, mỗi 60s)

- Run `running` quá `RUN_STALE_MS` (mặc định 20', tính từ `startedAt`) → set `failed` + `TIMEOUT`, project `failed`, refund generation chưa xong.
- v8: áp dụng **cả run đã bàn giao** (`agentFinishedAt` đã ghi nhưng job không bao giờ xong — vd worker chết/kẹt hàng đợi). Run đã được worker đóng thì không bị đụng (điều kiện `queued|running`). Project debug: watchdog ghi thêm `media_job_status failed` + `run_finished {source:'watchdog'}` để console admin dừng. Không đổi `MEDIA_JOB_TIMEOUT_MS`.
