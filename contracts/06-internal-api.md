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
    referenceImageIds: string[];       // 1..min(MAX_REF_IMAGES, model.maxRefImages); mỗi id là ảnh của project HOẶC `fixed:<key>` của template (v7); không trùng; THỨ TỰ = Image 1..N gửi cho model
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

## `GET /internal/media/jobs/:jobId`

200:
```ts
type GetMediaJobRes = {
  jobId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  result: { videoUrl: string; durationSec: number | null } | null;
  error: { code: ErrorCode; message: string; retryAfterSec?: number } | null;
};
```
