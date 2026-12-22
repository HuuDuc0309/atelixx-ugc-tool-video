# 08 — Events & SSE

## Envelope

```ts
type RunEvent<T extends RunEventType = RunEventType> = {
  id: string;                 // uuid
  projectId: string;
  runId: string | null;
  seq: number;                // tăng dần theo project (counters)
  type: T;
  payload: RunEventPayloads[T];
  createdAt: string;          // ISO
};
```

## Loại event & payload

```ts
type RunEventPayloads = {
  'run.started':       { runId: string };
  'status':            { step: 'agent' | 'prompt' | 'video'; state: 'running' | 'done' | 'error'; message: string };
  'assistant.message': { text: string };
  'artifact.created':  { generationId: string; videoUrl: string; durationSec: number | null };
  'run.completed':     { runId: string };
  'run.error':         { runId: string; code: ErrorCode; message: string };
  'run.locked':        {};      // project đã khoá, UI khoá ô chat
};
```

`message` trong `status` là tiếng Việt, hiển thị thẳng cho khách. Gợi ý chuẩn:

| step / state | message |
|---|---|
| agent / running | "Đang đọc mẫu video và thông tin của bạn…" |
| prompt / running | "Đang viết kịch bản hình ảnh cho video…" |
| prompt / done | "Đã chuẩn bị xong, bắt đầu tạo video." |
| video / running | "Đang tạo video, thường mất vài phút…" |
| video / done | "Video đã sẵn sàng." |
| */error | Lý do ngắn gọn từ `error.message` |

## Ai phát event gì

| Event | Phát bởi |
|---|---|
| `run.started` | api (submit) |
| `status` agent/prompt, `assistant.message` | agent-service qua `POST /internal/events` |
| `status` video, `artifact.created` | api (internal media + media worker) |
| `run.completed` / `run.error` + `run.locked` | api: **worker `media.video`** khi generation kết thúc cuối cùng (v8), `/internal/runs/:id/finish` (agent báo lỗi, không có job), watchdog — cùng một hàm chốt run, chỉ bên thắng chuyển trạng thái mới phát |

Thứ tự khi video xong (v8, T-920): `status video done` → `artifact.created` → `run.completed` → `run.locked`; khi lỗi: `status video error` → `run.error` → `run.locked`. Web không phụ thuộc tin nhắn assistant: tin nhắn mặc định nằm trong `messages` (snapshot), không có event `assistant.message`.

## Ghi & phát

1. `seq` = `counters` atomic (`02-data-model.md`).
2. Insert `run_events`.
3. `PUBLISH project:<projectId> <JSON RunEvent>` trên Redis.

Helper duy nhất: `@ugc/shared/events.emitEvent(db, redis, {projectId, runId, type, payload})` — chỉ api gọi.

## SSE `GET /api/projects/:id/events`

- Header: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`.
- Mỗi event:
  ```
  id: <seq>
  event: <type>
  data: <JSON RunEvent>

  ```
- Client gửi `Last-Event-ID` (hoặc query `?after=<seq>`) → server replay `run_events` có `seq > after` theo thứ tự, rồi stream realtime từ Redis subscribe `project:<id>`.
- Chống trùng/thiếu: subscribe Redis **trước**, đọc replay **sau**, bỏ event realtime có `seq ≤` seq lớn nhất đã gửi.
- Heartbeat: comment `: ping` mỗi `SSE_HEARTBEAT_MS`.
- Khi đã gửi `run.locked` server vẫn giữ kết nối tới khi client đóng (đơn giản).
