# 06 — Internal API (agent-service → api)

- Base: env `API_INTERNAL_URL` (vd `http://api:4000`). Prefix `/internal`.
- Header bắt buộc: `X-Service-Token: <SERVICE_TOKEN>` → sai/thiếu: `401 UNAUTHORIZED`.
- Không expose ra ngoài (M1: cùng port 4000 nhưng chặn bằng token; M3+ tách port nội bộ).

## `GET /internal/projects/:id/context`

200:
```ts
type ProjectContextDto = {
  project: {
    id: string; status: string; inputValues: Record<string, string>; note: string;
    templateVersion: string | null;
    debug: boolean;   // v5 (T-911): lượt chạy thử của admin → phát debug event
    stub: boolean;    // v5 (T-911): xin video mẫu (fake provider, không trừ credit)
  };
  run: { id: string; status: string } | null;           // run đang active
  template: Template;                                    // đầy đủ (gồm video, agent, skills, rules)
  instructions: string;                                  // nội dung instructions.md
  rules: { name: string; content: string }[];            // nội dung các rule template khai báo
  referenceImages: { id: string; slot: string; slotLabel: string; mime: string }[];
  // v7 (T-917): ảnh cố định của template — id dùng nguyên văn trong generate_video.referenceImageIds
  fixedReferences: { id: string /* 'fixed:<key>' */; key: string; label: string; role: string; mime: string }[];  // default []
  // v7: giới hạn của model video của template; null khi không tra được model
  videoLimits: { maxPromptChars: number /* effectivePromptMaxChars */; maxRefImages: number /* effectiveMaxRefImages */ } | null;
  // v13 (T-934): nhớ ngắn hạn theo khách — các video gần nhất của CHÍNH khách này với template này (mới nhất trước), chỉ id/băm.
  // [] khi: SCRIPT_MEMORY_SIZE=0, project không có userId (legacy / AUTH_REQUIRED=false), project debug/stub, chưa có gì, hoặc đọc lỗi.
  recentScripts: ScriptMeta[];                           // default []; tối đa SCRIPT_MEMORY_SIZE, trong SCRIPT_MEMORY_TTL_DAYS ngày
  // v15 (T-939): tốc độ giọng đã áp mặc định (`template.voice.tempo ?? 1.3`), chỉ có khi template có `voice`. Agent-service ghi ra `voice.json`.
  voiceTempo?: number;
  // v18 (T-951): `template.shotConfig`, chỉ có khi template đặt. Agent-service ghi nguyên object ra `shot_config.json`.
  shotConfig?: { minShots: number; maxShots: number; minClaimShots: number; maxClaimShots: number };
  agentModel: string;                                    // đã resolve theo thứ tự ở 01-template.md
  agentConfig: AgentConfig;
};
```
Skill không trả ở đây — agent SDK tự nạp từ `work_space/.claude/skills` qua `settingSources`.

## `POST /internal/runs/:runId/start`
- Body: `{ agentModel: string }` → set run `running`, `startedAt`, `agentModel`; event `status {step:'agent', state:'running'}`.
- 200 · 409 `RUN_NOT_ACTIVE` nếu run không ở `queued`.

## `POST /internal/runs/:runId/finish`
- Body: `{ status: 'completed' | 'failed'; error?: { code; message }; assistantMessage?: string }`
- api: lưu message assistant (nếu có) → set run + project status (`completed`/`failed`), `completedAt` → event `run.completed` hoặc `run.error` + `run.locked`.
- 200.
- **v8 (T-920):** agent-service chỉ gọi khi **không có job nào được nhận** (agent lỗi / chưa gọi tool / `generate_video` bị từ chối) → `failed`. Khi đã có job được nhận, agent gọi `handoff` bên dưới; run do worker `media.video` chốt. Logic đóng run nằm trong hàm dùng chung `createRunFinalizer` (api): `runs.finish` có điều kiện `queued|running` → tin nhắn → `projects.setStatus(expectedStatus:'running')` → `run.completed|run.error` → `run.locked`; chỉ bên **thắng** chuyển trạng thái ghi/phát, bên thua trả 200 không làm gì (idempotent). Nguồn gọi hàm: endpoint này, worker `media.video`; watchdog giữ đường riêng (cùng chuyển trạng thái có điều kiện).

## `POST /internal/runs/:runId/handoff` (v8, T-920)
- Body: `HandoffRunReq = { generationId?: string; scriptMeta?: ScriptMeta }` (`generationId` uuid; với run thì chỉ để log; **v13:** nếu có `scriptMeta` thì phải khớp generation của chính run).
- Ý nghĩa: phiên agent đã kết thúc sau khi api nhận job video. api **không** đóng run, **không** đụng project/tin nhắn/event: chỉ ghi `runs.agentFinishedAt` (`runs.markAgentFinished`: điều kiện `status: 'running'` và chưa ghi). Run + project vẫn `running` tới khi worker `media.video` (hoặc watchdog) chốt.
- 200 `{ ok: true }` · idempotent: gọi lại, hoặc worker đã chốt run trước (race) → vẫn 200, không ghi gì · 400 body sai · 404 run không tồn tại.
- Agent-service gọi khi `jobCtx.generation.mediaJobId != null`, **kể cả** nếu phiên lỗi sau khi tool trả (tránh tự đánh `failed` một run mà video vẫn đang/sẽ thành công). Gọi handoff lỗi chỉ log (worker vẫn chốt run).
- **v13 (T-934) `scriptMeta`:** `ScriptMeta = { template: string; chain: string[]; claims: string[]; lineIds: string[]; seed: number | null }` (chỉ id/băm, khớp regex `^[A-Za-z0-9_.:-]{1,64}$`, có trần độ dài mảng; lời thoại không bao giờ đi qua đây). Do agent-service bắt từ stdout của lần chạy `compose.py` cuối (tool `run_script`), **không** do model khai. api ghi `script_usages` **chỉ khi**: `SCRIPT_MEMORY_SIZE > 0`, run → project có `userId` (chủ project lấy từ DB, không từ body), project không `debug`/`stub`, run có generation **không stub** thuộc đúng project, và `generationId` (nếu gửi) trùng generation đó. Idempotent theo `runId` (gọi lại không ghi thêm). `scriptMeta` sai định dạng bị bỏ qua (zod `catch`), lỗi ghi Mongo chỉ log — **không bao giờ** làm handoff thất bại. Run đã đóng bởi worker trước (race) vẫn ghi được (run còn tồn tại).
## `POST /internal/events`
- Body: `{ projectId; runId; type: 'status' | 'assistant.message'; payload }` → api ghi `run_events` (cấp seq) + publish Redis.
- Agent **không** tự ghi Mongo cho events — luôn qua endpoint này (1 nguồn cấp seq).
- 204.
- **v5 (T-911):** thêm `type: 'debug'` (payload `DebugEventPayload`) — chỉ chấp nhận khi project `debug: true` (khác → 404). Ghi collection `debug_events` (seq riêng theo run) + publish `debug:<runId>`; **không** ghi `run_events`, không publish `project:<id>`.

## `GET /internal/projects/:id/debug-events` (v5, T-911)
- 200 `{ events: DebugEventDto[] }` của run active (hoặc run mới nhất). 404 nếu project không phải debug.
- Admin route `GET /api/admin/debug/runs/:runId/events` dùng nội bộ hàm này.

## `POST /internal/media/jobs`

Body:
```ts
type CreateMediaJobReq = {
  runId: string; projectId: string; kind: 'video';
  params: {
    prompt: string;                    // master prompt, 1..MAX_PROMPT_CHARS (25 000) rồi ≤ giới hạn của model (v7): prompt.maxChars ?? 20 000
    referenceImageIds: string[];       // 1..model.maxRefImages (v16; schema chỉ chặn REF_IMAGES_HARD_CEILING = 50); mỗi id là ảnh của project HOẶC `fixed:<key>` của template (v7); không trùng; THỨ TỰ = Image 1..N gửi cho model
    durationSec?: number;              // mặc định template.video.params.durationSec
    aspectRatio?: '9:16' | '16:9';     // mặc định template
  };
  stub?: boolean;                      // v5 (T-911): chỉ có tác dụng khi project debug
};
```
Thứ tự kiểm tra: token → schema (`400`) → run `running` & khớp project (`409 RUN_NOT_ACTIVE`) → id không trùng + ảnh thuộc project / `fixed:<key>` có trong template và file còn tồn tại (`400`) → độ dài prompt so với model (`400`, message tiếng Việt nêu số ký tự hiện tại + giới hạn để agent rút gọn) → giới hạn model: duration/aspect/resolution/số ảnh (`400`) → rate limit (`429`) → reserve credit (`402`) → insert generation (`409 GENERATION_EXISTS`) → enqueue `media.video` → event `status {step:'video', state:'running'}`.

202:
```ts
type CreateMediaJobRes = { jobId: string /* = generationId */; estimatedCost: number };
```
- **v8:** 202 là điểm **kết thúc** của tool `generate_video` — agent không poll, phiên agent dừng ngay sau đó (09). `status {step:'video', state:'running'}` phát ở đây; `done`/`error` + `artifact.created` + chốt run do worker `media.video`.

## `POST /internal/voice` (v10, T-922)

**v11 (T-928): BẤT ĐỒNG BỘ**, giống `POST /internal/media/jobs` — api nhận + enqueue `voice.generate` rồi trả **202** ngay; worker trong api gọi ElevenLabs sau. Chi tiết: `14-voice-and-video-service.md`.

Body:
```ts
type GenerateVoiceReq = {
  runId: string; projectId: string;            // uuid; model không truyền, closure tool inject
  segments: { text: string /* 1–500 */; pauseAfterSec?: number /* 0–5 */ }[];   // 1–20
};
```
Giọng/model/thông số lấy từ `template.voice` của project (agent không chọn).

Thứ tự kiểm tra: token → schema (`400 INVALID_PARAMS`) → run `running` & khớp project (`409 RUN_NOT_ACTIVE`) → template có `voice` (không → `400 INVALID_PARAMS`) và `voiceId` không phải placeholder (`422 TEMPLATE_INVALID`) → text không rỗng/khoảng trắng (`400 INVALID_PARAMS`) → run chưa có clip (kể cả clip đang `pending`; `409 GENERATION_EXISTS`) → chưa cấu hình khoá (`502 PROVIDER_ERROR`, ghi clip `failed` để audit) → ghi `voice_clips` **`pending`** (unique `runId`) → enqueue `voice.generate` (jobId = `audioId`; enqueue lỗi → clip `failed`, `500 INTERNAL`).

**202** (v11):
```ts
type GenerateVoiceRes = { audioId: string; accepted: true };   // KHÔNG còn durationSec/characters/costUsd
```
- Sau đó (không liên quan agent): worker `voice.generate` chọn model/cấu hình khớp giọng, gọi ElevenLabs (retry ≤ `ELEVENLABS_MAX_RETRIES`), lưu MinIO `projects/<projectId>/voice/<audioId>.mp3`, chốt `voice_clips` `succeeded|failed` rồi đánh thức join. Lỗi ElevenLabs (`PROVIDER_ERROR`/`TIMEOUT`) chỉ làm clip `failed`, **không** trả về cho agent.
- `costUsd = characters × multiplier × ELEVENLABS_USD_PER_1K_CHARS / 1000` (ghi trên clip khi worker xong). Project debug có `stub` → **không gọi ElevenLabs**, mp3 giả ngắn, `characters` thật, `costUsd = 0`.
- Tool `generate_voice` (09) trả `{ ok: true, accepted: true, audioId }` hoặc `{ error }`. Không đụng credit/luồng video: cộng chi phí voice vào credit là bước join/settlement của api (14).
- Không phát `run_events` cho khách; debug event `step voice_*` khi project `debug`.

## `GET /internal/media/jobs/:jobId`

(v8: agent-service **không còn gọi** endpoint này; giữ lại cho công cụ/test và đối soát.)

200:
```ts
type GetMediaJobRes = {
  jobId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  result: { videoUrl: string; durationSec: number | null } | null;
  error: { code: ErrorCode; message: string; retryAfterSec?: number } | null;
};
```
