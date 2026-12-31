# 05 — REST API cho Admin

- Prefix `/api/admin`. **v12 (T-933): mọi route cần phiên admin** — cookie `ugc_admin_sid` (đăng nhập Google qua `/api/auth/google?app=admin`, xem `04-rest-api-public.md` §Đăng nhập), email thuộc env `ADMIN_EMAILS` và **kiểm lại ở mỗi request** (gỡ email khỏi danh sách có hiệu lực ngay): thiếu phiên → `401 UNAUTHORIZED`, có phiên nhưng không còn là admin → `403 FORBIDDEN`. Phiên khách (web) không dùng được cho admin. Guard `requireAdmin` chạy ở `onRequest` (trước khi đọc body/upload). Gọi từ admin app với `credentials: 'include'` (`EventSource` `withCredentials: true`). `/internal/*` không đổi (token nội bộ).
- Mọi thao tác ghi file trong `work_space/` đều: kiểm tra path an toàn → backup bản cũ vào `.versions/<ISO-ts>/<path>` → ghi `workspace_versions` → ghi file mới.

## Template

### `GET /api/admin/templates`
- 200: `{ templates: (Template & { version: string; valid: boolean; errors: string[] })[] }` — đọc mọi thư mục trong `templates/`, kể cả template lỗi (valid=false) để Admin sửa.

### `POST /api/admin/templates`
- Body: `{ slug: string; name: string; copyFrom?: string }` → tạo thư mục mới từ template mẫu (hoặc copy từ `copyFrom`).
- 201: `{ template: Template }` · 409 nếu slug đã có.

### `DELETE /api/admin/templates/:slug` (T-916, thêm route — không đổi `CONTRACT_VERSION`)
- Body: `{ confirmSlug: string }` — phải **trùng** `:slug`; thiếu/rỗng/sai → `400 INVALID_PARAMS`. `:slug` phải khớp `SLUG_REGEX` (cùng luật tạo template), sai → 400; chặn path traversal (slug không bao giờ là đường dẫn).
- Xoá **toàn bộ** `work_space/templates/<slug>/` (template.json, instructions, cover, preview, ảnh mẫu, mọi tệp khác) **và** bản sao lưu của chính slug đó: `.versions/<stamp>/templates/<slug>/**` + các dòng `workspace_versions` có `path` bắt đầu `templates/<slug>/`. Dọn luôn thư mục `.versions/<stamp>` nếu rỗng sau khi xoá. **Không** đụng: template khác (kể cả slug cùng tiền tố), `.claude/skills/**`, `rules/**`, `config/agent.json`, project/generation/video của khách (giữ nguyên trong Mongo/MinIO).
- **Chặn xoá** khi còn project `running` hoặc run `queued|running` của template (kể cả project debug) → `409 PROJECT_LOCKED`, message tiếng Việt ("Mẫu này đang có video chạy…"). Kiểm tra hai lần: trước và sau khi đổi tên thư mục (race với lượt submit mới → trả thư mục về chỗ cũ rồi 409).
- Xoá an toàn: đổi tên `templates/<slug>` → `templates/.trash-<8hex>-<slug>` (ẩn khỏi mọi danh sách, `GET /api/templates` hết thấy ngay vì workspace đọc đĩa mỗi lần, không có cache) rồi mới xoá. Lỗi đổi tên → `500`, không đổi gì. Nếu lần xoá trước chết giữa chừng (còn `.trash-*`/backup mồ côi) thì gọi lại DELETE cùng slug sẽ dọn nốt (thư mục không còn mà không có gì để dọn → 404).
- 200: `{ slug, removedFiles, removedBackups, sharedRefs: { skills: string[]; rules: string[] } }` — `removedFiles` = số tệp trong thư mục template; `removedBackups` = số tệp sao lưu trên đĩa; `sharedRefs` = skill/rule mà `template.json` từng tham chiếu (**không bị xoá**, để UI nhắc "còn dùng chung"; đọc được cả khi template lỗi). 404 nếu slug không tồn tại.
- Project cũ của khách: `GET /api/projects/:id` vẫn trả 200 khi template đã mất — `template` là bản thay thế dựng từ `project.title` (`name` = phần trước " – dd/mm/yyyy", không cover/preview, `inputSchema` rỗng-tối-thiểu); `/api/projects` (lịch sử) đã chịu được (nhãn "Mẫu đã lưu", không thumbnail).

### `PUT /api/admin/templates/:slug/slots/:slotKey/example` (v14, T-936)
- `multipart/form-data`, part `file`: ảnh JPG/PNG/WEBP ≤ 10 MB; api kiểm mime **và** magic bytes. Ô phải có sẵn trong `template.json` đã lưu.
- Ghi `templates/<slug>/example-<slotKey>.<ext>` (thêm hậu tố `-2`… nếu ô khác đang giữ tên đó), sửa đúng `imageSlots[].example` trong `template.json` (validate như PUT), backup cả hai; ảnh cũ không còn dùng → backup rồi xoá.
- 200: `{ slug, slotKey, example }` · 400 `INVALID_PARAMS` (sai loại/quá cỡ) · 404 (không có mẫu/ô) · 422 `TEMPLATE_INVALID` (template đang lỗi; không ghi gì).

### `DELETE /api/admin/templates/:slug/slots/:slotKey/example` (v14)
- Bỏ field `example` của ô (backup `template.json`), backup rồi xoá file nếu không còn ai dùng. Ô chưa có ảnh → vẫn 200.
- 200: `{ slug, slotKey, example: null }` · 404 · 422.
- **Đồng bộ khi lưu (v14):** `PUT /api/admin/files` cho `template.json` bỏ một ô ảnh (hoặc bỏ `example`) → api backup rồi xoá file ảnh ví dụ không còn dùng. Đổi mã ô giữ nguyên ảnh; nhân bản template copy cả ảnh; xoá template xoá cả thư mục. Khôi phục bản cũ từ lịch sử không tự khôi phục file ảnh (khách chỉ không thấy ảnh ví dụ, tải lại là được).

### `GET /api/admin/templates/:slug/files`
- 200: `{ files: { path: string; size: number; updatedAt: string }[] }` (path tương đối trong thư mục template).

### `GET /api/admin/files?path=<relative>`
- Đọc 1 file bất kỳ trong `work_space/` (template, skill, rule, config).
- 200: `{ path, content: string, updatedAt }` (text) · ảnh/video trả binary (v4: video hỗ trợ `Range`).

### `PUT /api/admin/files?path=<relative>`
- Body: `{ content: string }` (text) — hoặc multipart `file` cho ảnh cover **và video preview** (v4: `templates/<slug>/preview.mp4|webm`, mime `video/mp4` | `video/webm` phải khớp đuôi, ≤ 50 MB; ảnh vẫn ≤ 10 MB). Sau khi tải lên, Admin lưu `template.json` với `preview: "preview.mp4"`.
- Nếu path là `templates/*/template.json` → validate `TemplateSchema` + refine → lỗi `422 TEMPLATE_INVALID` với `errors[]`, **không ghi**. v7: refine thêm — mỗi `fixedReferences[].file` phải tồn tại trong `templates/<slug>/` (lỗi `fixedReferences "<key>" - file "…" does not exist`), ô `select` hợp lệ (2–12 option), tổng ảnh (ô ảnh + ảnh cố định) nằm trong `[model.minRefImages, effectiveMaxRefImages(model)]` (v16: theo model, vd. Happy Wan 50, MAGI-2 10; Admin editor hiện giới hạn của model đang chọn).
- **Ảnh cố định (v7)** quản lý bằng chính API này, không route mới: tải ảnh `templates/<slug>/ref-<key>.<ext>` (multipart `file`, ≤ 10 MB, mime khớp đuôi) → rồi PUT `template.json` có `fixedReferences`; Admin editor làm 2 bước trong 1 thao tác (như cover). Xoá ảnh: PUT `template.json` bỏ mục → `DELETE` file.
- Nếu path là `config/agent.json` → validate `AgentConfigSchema`.
- 200: `{ path, updatedAt, backupPath }`.

### `DELETE /api/admin/files?path=<relative>`
- Tệp: chỉ cho skill/rule/cover/preview/ảnh cố định/ảnh ví dụ (mọi ảnh/video trong thư mục template); có backup trước khi xoá. Không cho xoá `template.json`, `instructions.md`, `config/agent.json`.
- Thư mục (T-905): chỉ thư mục **rỗng**, nằm dưới root được phép; không xoá `templates/`, `rules/`, `config/`, `.claude/`, `templates/<slug>`, `.claude/skills/<name>`. 200 `{ path, backupPath: '' }`.

### `POST /api/admin/files/mkdir` (T-905)
- Body: `{ path: string }` → tạo thư mục (kể cả thư mục cha) dưới `templates/ rules/ config/ .claude/`.
- 201 `{ path }` · 400 nếu path không an toàn / đã tồn tại.

### `POST /api/admin/files/rename` (T-905)
- Body: `{ path: string; newPath: string }` → đổi tên tệp **hoặc** thư mục (cùng hoặc khác thư mục cha).
- Tệp được backup trước khi đổi tên. Không đổi tên `template.json`, `instructions.md`, `config/agent.json`, hay thư mục `templates/<slug>`.
- 200 `{ path, newPath }` · 400 path không an toàn/đích đã tồn tại/tệp bắt buộc · 404 không có nguồn.

### `GET /api/admin/files/tree`
- 200: `{ tree: { path: string; type: 'file' | 'dir' }[] }` (bỏ `.versions/`).

### `GET /api/admin/files/history?path=<relative>`
- 200: `{ versions: { backupPath: string; createdAt: string }[] }`.

### `POST /api/admin/files/restore`
- Body: `{ path: string; backupPath: string }` → khôi phục (cũng backup bản hiện tại trước).

## Model

### `GET /api/admin/llm-models`
- Proxy `GET ${ROUTER_INTERNAL_URL}/v1/models` (Bearer `ROUTER_API_KEY`).
- 200: `{ models: { id: string; ownedBy?: string }[] }` · 502 `PROVIDER_ERROR` nếu router lỗi.

### `GET /api/admin/video-models`
- 200: `{ models: { provider: 'gemini' | 'higgsfield' | 'tein' | 'rapidstory'; model: string; label: string; durations: number[] | { min: number; max: number }; aspectRatios: string[]; maxRefImages: number; configured: boolean }[] }` — `configured` = đã có key.

## Giọng đọc (v10, T-922)

### `GET /api/admin/voices`
- 200 `ListVoicesRes = { voices: { voiceId: string; name: string; labels?: Record<string,string>; previewUrl?: string | null; verifiedModels?: string[]; suggestedModelId?: string }[]; models?: { modelId: string; name: string; languages: string[]; costMultiplier: number; maxChars?: number }[]; defaultModelId?: string }` (v11, T-928: `verifiedModels` = model công khai mà giọng xác nhận cho `vi`; `suggestedModelId` = model api sẽ dùng; `models` **chỉ gồm model hỗ trợ `vi`**) — danh sách giọng ElevenLabs cho editor template (api cache vài phút). Chưa cấu hình `ELEVENLABS_API_KEY` / ElevenLabs lỗi → lỗi chuẩn `502 PROVIDER_ERROR` (message tiếng Việt) — UI báo ngắn và cho nhập tay `voiceId`. Chi tiết: `14-voice-and-video-service.md`.

### `GET /api/admin/voices/:voiceId` (v11, T-928)
- 200 `VoiceResolutionDto = { voiceId; name?; verifiedModels: string[]; suggestedModelId: string; source: 'voice_verified' | 'default'; settings: { stability?; similarityBoost?; style?; speed?; useSpeakerBoost? } | null }` — editor tự điền `modelId` đúng khi chọn/nhập giọng (admin vẫn sửa được). Giọng lạ / tra cứu lỗi → `source: 'default'`; `voiceId` sai định dạng → `400 INVALID_PARAMS`; chưa có khoá → `502 PROVIDER_ERROR`.

### `POST /api/admin/voices/preview` (v11, T-928) — "Nghe thử đúng cấu hình"
- Body `VoicePreviewReq = { voice: VoiceConfig; text?: string /* ≤ 120 ký tự, mặc định câu mẫu */ }` → 200 `audio/mpeg` (+ header `x-voice-model` = model thực dùng, được CORS expose). Dùng **đúng đường sinh giọng thật** (thứ tự chọn model, `language_code`, chỉ gửi `voice_settings` ghi đè). (v15) mp3 trả về ở tốc độ tự nhiên; editor phát bằng `playbackRate = voice.tempo ?? 1.3` + `preservesPitch` để nghe đúng tốc độ trong video. Giới hạn 6 lần/phút (`429 RATE_LIMITED` + `Retry-After`); text > 120 → `400`; `voiceId` placeholder → `422 TEMPLATE_INVALID`; chưa có khoá → `502`. Có tính phí ElevenLabs; không lưu gì. Chi tiết: `14-voice-and-video-service.md`.

## Log

### `GET /api/admin/generations?templateSlug=&model=&agentModel=&status=&limit=50&cursor=`
- 200: `{ items: GenerationLogDto[], nextCursor }`
```ts
type GenerationLogDto = {
  id: string; projectId: string; templateSlug: string; templateVersion: string | null;
  provider: string; model: string; agentModel: string | null;
  masterPrompt: string; referenceImages: { id: string; slot: string; url: string }[];
  params: { durationSec: number; aspectRatio: string; resolution?: string };
  status: string; error: { code: string; message: string } | null;
  estimatedCost: number; actualCost: number | null;
  providerCost?: { amount: number; currency: 'USD' } | null;   // v3, USD, để đối soát
  videoUrl: string | null; createdAt: string; durationMs: number | null;
  // v10 (T-922), tất cả optional:
  costs?: { videoUsd: number; voiceUsd: number; totalUsd: number };       // USD
  warnings?: { code: 'VOICE_FAILED' | 'COMPOSE_FAILED'; message: string }[];   // chỉ admin
  compose?: { status: 'pending' | 'succeeded' | 'failed' | 'skipped'; error?: { code: string; message: string }; fitApplied?: { removedSec: number; gaps: number; tempoApplied?: number; hardTrimmedSec?: number } };
};
```
- **v5 (T-911):** generation của lượt chạy thử có `stub: true`, `estimatedCost = 0`, `actualCost = 0`, không có ledger credit. (`GenerationLogDto` giữ nguyên shape; `stub` nằm trong `DebugRunStatusDto` và document Mongo.)

### `GET /api/admin/generations/:id`
- 200: `GenerationLogDto` + `inputValues`, `note`, `messages`.

## Debug E2E (v5, T-911)

Màn `/debug` của admin chạy **đúng luồng khách** (project → submit → `agent.run` → tool → `media.video` → video) và xem được agent đang làm gì. Chỉ admin; route công khai không có gì tương ứng.

### `POST /api/admin/debug/runs`
Hai dạng body:
- **JSON** (script/test): `{ templateSlug, inputValues, note?, stub }` (`stub` mặc định `true`). Ảnh tham chiếu = ảnh mẫu trong thư mục template.
- **multipart/form-data (v6, T-913 — màn `/debug` dùng dạng này):** `templateSlug`, `inputValues` (JSON string, như submit của khách), `note`, `stub` (`"true"`/`"false"`), `images[<slotKey>]` (file JPG/PNG/WEBP ≤ 10 MB, lặp lại được tới `slot.max`). Giới hạn multipart (v16): tối đa `REF_IMAGES_HARD_CEILING + 2` = 52 file (giới hạn thật theo model, kiểm khi submit). Part file không đúng `images[<slotKey>]` → 400.

Xử lý (cả hai dạng): tạo project `debug: true` (note có tiền tố `[debug-run]`), gom ảnh tham chiếu, rồi submit như khách (`validateSubmission`). **Ảnh:** mọi ảnh upload được dùng nguyên; slot **bắt buộc** (`min > 0`) không có upload → rơi về ảnh mẫu `<slotKey>.(jpg|png|webp)` trong thư mục template; slot vừa không upload vừa không có ảnh mẫu → `400 INVALID_PARAMS`, message tiếng Việt nêu **tên mọi ô thiếu** (`Thiếu ảnh cho ô "…". Tải ảnh lên hoặc thêm ảnh mẫu …`), `errors[]` mỗi ô một dòng; kiểm tra xong **trước** khi tạo project (không để lại project rác). Màn admin chặn trước khi gửi bằng cùng luật. `stub: true` → `projects.stub = true`, generation dùng fake provider, **không trừ credit**.
- 201: `{ projectId, runId }` · 400 `INVALID_PARAMS` (thiếu ảnh/input sai/part lạ/ảnh sai định dạng).
- Danh sách template + cover/preview cho lưới chọn mẫu: màn admin dùng `GET /api/admin/templates` (đã có `cover`, `preview`, `inputSchema`, template tắt vẫn chạy thử được) + `GET /api/admin/files?path=templates/<slug>/<cover|preview>` (ảnh/video; Range) + `GET /api/admin/templates/:slug/files` (phát hiện ảnh mẫu). Không cần route mới.

### `GET /api/admin/debug/runs/:runId`
- 200 `DebugRunStatusDto`:
```ts
{
  projectId; runId; projectStatus; runStatus; error;
  videoUrl;   // /api/admin/debug/runs/:id/video khi succeeded (route công khai 404 project debug)
  generation: { id; status; stub; provider; model; estimatedCost; actualCost;
                providerCost; videoUrl; error;
                // v10 (T-922), optional:
                rawVideoUrl?: string | null;        // /api/admin/debug/runs/:id/video?raw=1 khi video cuối là bản đã ghép
                costs?: { videoUsd; voiceUsd; totalUsd };   // USD
                warnings?: { code: 'VOICE_FAILED' | 'COMPOSE_FAILED'; message }[];
                compose?: { status; error?; fitApplied? } } | null;
  voiceUrl?: string | null;                         // v10: /api/admin/debug/runs/:id/voice khi có clip succeeded
  voice?: { id /* audioId */; status /* v11: 'pending' | 'succeeded' | 'failed' */; durationSec; characters; costUsd; voiceId; modelId /* v11: model thực dùng */; segments; error; stub } | null;   // v10: VoiceClipDto
}
```
- 404 nếu run/project không phải debug.

### `GET /api/admin/debug/runs/:runId/video`
- 200/206 video/mp4 (HTTP `Range`) — stream object video của lượt debug từ MinIO. 404 khi chưa succeeded.
- **v10 (T-922):** trả video cuối (`generation.output`: bản đã ghép giọng nếu có). Query `?raw=1` → video **gốc** (`generation.rawOutput`); 404 nếu không có bản gốc riêng.

### `GET /api/admin/debug/runs/:runId/voice` (v10, T-922)
- 200/206 audio/mpeg (HTTP `Range`) — mp3 của voice clip `succeeded` của lượt debug. 404 khi run không phải debug / chưa có clip / clip lỗi.

### `GET /api/admin/debug/runs/:runId/events`
- 200 `{ events: DebugEventDto[] }` (theo `seq`, tối đa `DEBUG_RUN_MAX_EVENTS + 100`). `DebugEventDto = { id, projectId, runId, seq, kind, name, input, output, toolUseId, isError, createdAt }` (v6: thêm `toolUseId`, `isError`), `kind ∈ prompt|assistant|thinking|tool_call|tool_result|file|step|error|session|usage`; `input`/`output` là string đã cắt ≤ 64 KB (`DEBUG_FIELD_MAX_CHARS`, cắt thì kết thúc bằng `…[truncated]`). Ý nghĩa từng `kind` + trần tổng: xem `09-agent-mcp-tools.md` §Debug events.

### `GET /api/admin/debug/runs/:runId/stream` — SSE
- Replay timeline đã lưu rồi stream realtime (`debug:<runId>`). Mỗi frame: `event: debug`, `id: <seq>`. (v6: buffer ghi tối đa 16 MB trước khi cắt kết nối chậm — replay một run có thể ~2 MB.)
- **v8 (T-920):** server **không tự đóng** stream (chỉ client đóng/ngắt kết nối). Run debug giờ kéo dài tới khi video xong dù agent đã dừng sau vài giây, nên timeline có 2 nguồn ghi: agent-service (tới `agent_finished`) rồi worker `media.video`/watchdog (`media_job_status`…, `run_finished` cuối — xem 09 §Debug events). Màn `/debug` giữ stream mở tới khi `runStatus` terminal **và** có step `run_finished` (+2,5 s yên lặng); panel trạng thái/video vẫn poll `GET /debug/runs/:runId` như cũ. Không đổi route/DTO (`DebugRunStatusDto`, `DebugEventDto` giữ nguyên).

## Credit (M1 tối giản)

### `GET /api/admin/credit?accountId=` (v12)
- 200: `{ accountId, balance }`; `accountId` mặc định `default` (ví dùng chung của dữ liệu cũ + chạy thử). Có vì phiên admin không gọi được `GET /api/credit` của khách. 404 nếu ví không tồn tại.

### `POST /api/admin/credit/adjust`
- Body: `{ accountId: string; amount: number; note: string }` — v12: `accountId` là `default` hoặc ví người dùng `user:<userId>` (chưa có màn chọn ví; màn Credit chỉ điều chỉnh `default`) → `$inc` + ledger (type `refund` nếu dương, `deduct` nếu âm).
- 200: `{ balance }`.
