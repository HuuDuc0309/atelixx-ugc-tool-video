# 02 — Data model (MongoDB 7)

- Driver: `mongodb` (official). Không Mongoose. Validate bằng zod (`@ugc/core`) trước khi ghi.
- `_id`: string (UUID v4), trừ khi ghi chú khác. Thời gian: `Date`.
- `packages/db` export: `getDb()`, typed collections, repositories, `ensureIndexes()`, `seed()`.
- M1 chạy Mongo **standalone** → **không dùng transaction**; dùng update atomic trên 1 document + compensate.

## Collections

### `projects`
```ts
{
  _id: string; title: string;                       // title mặc định = template.name + " – " + ngày
  templateSlug: string; templateVersion: string | null;
  status: 'draft' | 'running' | 'completed' | 'failed';
  inputValues: Record<string, string>;              // key = textFields[].key
  note: string;                                     // khách gõ thêm, '' nếu không
  referenceImages: { id: string; slot: string; mime: string; size: number; key: string; createdAt: Date }[];
  creditAccountId: string;                          // v12: ví của chủ project (`user:<userId>`); 'default' = dữ liệu cũ / chạy thử admin
  userId?: string | null;                           // v12 (T-933): chủ project (`users._id`); không có/null = legacy, chỉ admin thấy
  activeRunId: string | null;
  debug: boolean;                                   // v5: lượt chạy thử admin, ẩn khỏi API khách
  stub: boolean;                                    // v5: xin video mẫu (fake provider, không trừ credit)
  createdAt: Date; updatedAt: Date; completedAt: Date | null;
}
```
Index: `{ createdAt: -1 }`, `{ status: 1 }`, `{ userId: 1, createdAt: -1 }` (v12).

### `users` (v12, T-933)
```ts
{
  _id: string;                                      // uuid
  googleSub: string;                                // định danh thật (Google subject), unique
  email: string; emailLower: string;                // chỉ để hiển thị + allow-list admin; emailLower unique
  name: string; picture: string | null;
  creditAccountId: string;                          // `user:<_id>`
  createdAt: Date; lastLoginAt: Date;
}
```
Không lưu role: admin = email ∈ env `ADMIN_EMAILS`, quyết định lúc đăng nhập admin **và** kiểm lại mỗi request. Index: `{ googleSub: 1 }` unique, `{ emailLower: 1 }` unique.

### `sessions` (v12, T-933)
```ts
{ _id: string /* HMAC-SHA256(SESSION_SECRET, token) — không lưu token */; userId: string; app: 'web' | 'admin'; createdAt: Date; expiresAt: Date }
```
Index: `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 0`), `{ userId: 1 }`.

### `messages`
```ts
{ _id: string; projectId: string; role: 'user' | 'assistant' | 'system'; text: string; runId: string | null; createdAt: Date }
```
Index: `{ projectId: 1, createdAt: 1 }`.

### `runs`
```ts
{
  _id: string; projectId: string; trigger: 'create';
  status: 'queued' | 'running' | 'completed' | 'failed';
  agentModel: string | null;                        // model thực tế đã dùng
  error: { code: ErrorCode; message: string } | null;
  createdAt: Date; startedAt: Date | null;
  agentFinishedAt?: Date | null;                    // v8 (T-920): phiên agent đã xong sau khi nhận job (bàn giao); run vẫn `running`. Thiếu/null ở run cũ
  finishedAt: Date | null;
}
```
Index: `{ projectId: 1, createdAt: -1 }`, `{ status: 1 }`.
- v8: `agentFinishedAt` chỉ ghi bằng `runs.markAgentFinished` (điều kiện `status: 'running'` + chưa ghi → idempotent, no-op khi run đã đóng). Run đóng (`completed|failed`) bởi **một** nơi thắng `runs.finish` (điều kiện `queued|running`): agent-service (`finish failed` khi không có job), worker `media.video`, hoặc watchdog.

### `generations`
```ts
{
  _id: string; projectId: string; runId: string;
  templateSlug: string; templateVersion: string | null;
  provider: 'gemini' | 'higgsfield' | 'tein' | 'rapidstory'; model: string; agentModel: string | null;
  masterPrompt: string; referenceImageIds: string[];   // v7: theo thứ tự gửi model; có thể chứa 'fixed:<key>' (ảnh cố định của template, không nằm trong projects.referenceImages)
  params: { durationSec: number; aspectRatio: '9:16' | '16:9'; resolution?: string }; // resolution: từ template.video.resolution, thiếu = mặc định provider
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  error: { code: ErrorCode; message: string } | null;
  estimatedCost: number; actualCost: number | null;
  providerCost?: { amount: number; currency: 'USD' } | null;   // v3: cost thật do provider trả về (đối soát); thiếu/null = provider không báo
  output: { key: string; mime: string; durationSec: number | null; sizeBytes: number } | null;
  providerJobId: string | null;
  stub: boolean;                                    // v5: fake provider, actualCost = 0, không credit
  // v10 (T-922) — tất cả OPTIONAL (generation cũ không có):
  costs?: { videoUsd: number; voiceUsd: number; totalUsd: number };   // USD (làm tròn 6 số lẻ); totalUsd = video + voice
  warnings?: { code: 'VOICE_FAILED' | 'COMPOSE_FAILED'; message: string }[];   // chỉ admin/debug; mỗi code tối đa 1 lần
  compose?: { status: 'pending' | 'succeeded' | 'failed' | 'skipped'; outputKey?: string;
              error?: { code: string; message: string }; fitApplied?: { removedSec: number; gaps: number; tempoApplied?: number; hardTrimmedSec?: number };
              startedAt?: Date; finishedAt?: Date };                  // thiếu = template không có voice
  rawOutput?: { key: string; mime: string; durationSec: number | null; sizeBytes: number } | null;   // video gốc khi `output` đã thay bằng bản ghép
  createdAt: Date; startedAt: Date | null; finishedAt: Date | null;
}
```
Index: `{ runId: 1 }` **unique**, `{ projectId: 1 }`, `{ templateSlug: 1, model: 1, createdAt: -1 }`, `{ status: 1 }`.

### `voice_clips` (v10, T-922)
```ts
{
  _id: string;                       // = audioId
  projectId: string; runId: string;
  key: string | null;                // MinIO 'projects/<projectId>/voice/<audioId>.mp3'; null khi failed
  mime: string;                      // 'audio/mpeg'
  durationSec: number | null; characters: number; costUsd: number;   // costUsd = characters × ELEVENLABS_USD_PER_1K_CHARS / 1000; 0 khi failed/stub
  voiceId: string; modelId: string;
  tempo?: number;                    // v15 (T-939): tốc độ giọng của template lúc nhận lời (đưa vào job video.compose); thiếu = 1.0
  segments: { text: string; pauseAfterSec?: number }[];
  status: 'succeeded' | 'failed';    // failed vẫn lưu để audit
  error: { code: ErrorCode; message: string } | null;
  stub: boolean;                     // lượt debug stub: không gọi ElevenLabs
  createdAt: Date;
}
```
Index: `{ runId: 1 }` **unique** (tối đa 1 clip / run, clip lỗi giữ slot), `{ projectId: 1 }`. Chi tiết: `14-voice-and-video-service.md`.

### `script_usages` (v13, T-934)
Nhớ ngắn hạn theo khách: mỗi video **thật sự được nhận** của khách đăng nhập để lại một dòng; chỉ **id / băm**, tuyệt đối không lưu lời thoại hay dữ liệu cá nhân khác.
```ts
{
  _id: string;
  userId: string;                    // users._id (lấy từ project của run, không lấy từ request)
  templateSlug: string;              // khoá nhớ = (userId, templateSlug)
  runId: string;                     // 1 dòng / run
  generationId: string | null;
  meta: {
    template: string;                // khoá mẫu nội bộ của composer ("A"…), '' nếu không có
    chain: string[];                 // id cảnh (≤ 40), vd 'open_rush'
    claims: string[];                // id claim (≤ 10)
    lineIds: string[];               // sha1(câu đọc)[:8] (≤ 24): băm, không phải chữ
    seed: number | null;
  };
  createdAt: Date;
}
```
Index: `{ runId: 1 }` **unique** (ghi idempotent: trùng → bỏ qua), `{ userId: 1, templateSlug: 1, createdAt: -1 }` (đọc N dòng mới nhất), `{ createdAt: 1 }` **TTL cố định 90 ngày** (`SCRIPT_USAGE_RETENTION_DAYS`; chỉ để dọn rác). **Vì sao TTL cố định:** Mongo không đổi `expireAfterSeconds` nếu không `collMod`; hạn nhớ thật (`SCRIPT_MEMORY_TTL_DAYS`, mặc định 7 ngày) và số video nhớ (`SCRIPT_MEMORY_SIZE`, mặc định 5) áp ở **lúc đọc** (`createdAt >= now − TTL`, `limit N`), nên đổi env có hiệu lực ngay, không đụng index. `SCRIPT_MEMORY_TTL_DAYS` ≤ 90.

### `run_events`
```ts
{ _id: string; projectId: string; runId: string | null; seq: number; type: RunEventType; payload: unknown; createdAt: Date }
```
Index: `{ projectId: 1, seq: 1 }` **unique**.

### `debug_events` (v5, T-911; v6, T-913)
```ts
{ _id: string; projectId: string; runId: string; seq: number;
  kind: 'prompt'|'assistant'|'thinking'|'tool_call'|'tool_result'|'file'|'step'|'error'|'session'|'usage';
  name: string | null; input: string | null; output: string | null;   // đã cắt ≤ 64 KB/field (v6; v5 là 4 KB)
  toolUseId: string | null;   // v6: ghép tool_call ↔ tool_result (row cũ không có → đọc là null)
  isError: boolean;           // v6: tool_result lỗi (row cũ → false)
  at: Date; createdAt: Date }
```
Index: `{ runId: 1, seq: 1 }` **unique**. Chỉ đọc bởi admin; khách không bao giờ thấy.

### `counters`
```ts
{ _id: string /* 'events:<projectId>' | 'debug:<runId>' */; seq: number }
```

### `settings`
```ts
{ _id: string /* key */; value: unknown; updatedAt: Date }
```
M1 chưa bắt buộc dùng (cấu hình agent nằm ở `work_space/config/agent.json`); để sẵn cho sau.

### `credit_accounts`
```ts
{ _id: string /* 'default' hoặc `user:<userId>` (v12) */; name: string; balance: number; updatedAt: Date }
```
v12: mỗi user có ví riêng, tạo cùng lúc với user (`updateOne({_id}, {$setOnInsert: {…, balance: NEW_USER_CREDIT}}, {upsert:true})` — chỉ người tạo được mới ghi ledger `refund` ghi chú "Tặng credit khi đăng ký"; gọi lại/đồng thời không cộng thêm). Ví `default` (seed `DEFAULT_CREDIT_BALANCE`) chỉ còn cho dữ liệu cũ và chạy thử admin.

### `credit_ledger`
```ts
{
  _id: string; accountId: string; runId: string | null; generationId: string | null;
  type: 'reserve' | 'deduct' | 'refund'; amount: number;  // reserve: số âm đã trừ; refund: số dương hoàn
  balanceAfter: number; note: string; createdAt: Date;
}
```
Index: `{ accountId: 1, createdAt: -1 }`, `{ generationId: 1 }`.

### `workspace_versions`
```ts
{ _id: string; path: string /* relative trong work_space */; backupPath: string; createdAt: Date }
```
Index: `{ path: 1, createdAt: -1 }`.

## Thao tác atomic bắt buộc (dùng đúng pattern này)

| Việc | Pattern |
|---|---|
| Cấp `seq` event | `counters.findOneAndUpdate({_id:'events:'+projectId}, {$inc:{seq:1}}, {upsert:true, returnDocument:'after'})` |
| Khoá project khi submit | `projects.updateOne({_id, status:'draft'}, {$set:{status:'running', activeRunId, updatedAt}})` → `modifiedCount===0` ⇒ `409 PROJECT_LOCKED` |
| Reserve credit | `credit_accounts.findOneAndUpdate({_id, balance:{$gte:cost}}, {$inc:{balance:-cost}}, {returnDocument:'after'})` → `null` ⇒ `402 INSUFFICIENT_CREDIT`; sau đó insert ledger `reserve` |
| 1 generation / run | insert `generations` — lỗi duplicate key trên `runId` ⇒ compensate credit (`$inc:+cost` + ledger `refund`) và trả `409 GENERATION_EXISTS` |
| 1 voice clip / run (v10) | insert `voice_clips` — duplicate key trên `runId` ⇒ `409 GENERATION_EXISTS` |
| Join voice+video (v10) | `generations.setCompose(id, {status:'pending'}, ['none'])` (điều kiện `compose` chưa có) — chỉ bên trả non-null được enqueue `video.compose`; kết quả ghép: `markComposed` (`pending → succeeded`, đổi `output`/`rawOutput`) hoặc `setCompose(failed, ['pending'])` |
| Hoàn credit | `$inc:{balance:+amount}` + ledger `refund` |
| Chốt credit khi xong | ledger `deduct` (amount = 0 nếu `actualCost === estimatedCost`; nếu thực < tạm tính thì `$inc` hoàn chênh + ledger `refund`; nếu thực > tạm tính thì **không trừ thêm** — chỉ giữ khoản đã reserve, ghi chú `over estimate, not charged` vào ledger; `generation.actualCost`/`providerCost` lưu số thật không bị cắt) |

## Seed (api chạy khi khởi động, idempotent)

- `credit_accounts` `{_id:'default', name:'Default', balance: env DEFAULT_CREDIT_BALANCE}` nếu chưa có.
- `ensureIndexes()` cho mọi collection trên.
