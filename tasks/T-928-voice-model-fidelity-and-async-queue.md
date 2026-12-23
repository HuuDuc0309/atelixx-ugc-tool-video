---
id: T-928
title: "Contract-change: giọng khớp 100% (model/cấu hình đúng của giọng) + voice bất đồng bộ qua queue, không trả audio về agent"
phase: P2
track: backend+web
type: contract-change
status: in_progress
assignee: subagent (opus)
depends_on: [T-927]
contracts: [06-internal-api, 07-queue-jobs, 09-agent-mcp-tools, 14-voice-and-video-service, 05-rest-api-admin]
estimate: 8h
started: 2026-12-23
---

## Lỗi 1 — Giọng sinh ra không khớp giọng đã chọn trong template
**Nguyên nhân đã xác minh (PM, qua API ElevenLabs, chỉ đọc):**
- api dùng model mặc định `eleven_multilingual_v2`. Model này **không hỗ trợ tiếng Việt** (29 ngôn ngữ, không có `vi`). Giọng người dùng chọn (ví dụ `oDwTDN34TJi6YiaJ8uzb` "Cuong - Southern Vietnamese Cinematic") có `verified_languages` cho `vi` là các model **`eleven_v4*`**; bản nghe thử (`previewUrl`) cũng sinh từ model đó. Sinh bằng model khác → timbre/ngữ điệu khác.
- Model hỗ trợ `vi` (từ `GET /v1/models`, `can_do_text_to_speech`): `eleven_v4` (×1), `eleven_v4_turbo` (×0.5), `eleven_v3` (×1, 5000 ký tự), `eleven_v3_conversational` (×0.5), `eleven_flash_v2_5` (×0.5), `eleven_turbo_v2_5` (×0.5).
- `GET /v1/voices/{id}?with_settings=true` trả `settings` (stability/similarity_boost/style/speed/use_speaker_boost) và `verified_languages[{language, model_id, preview_url}]`.

**Yêu cầu (khớp 100%):**
1. Thứ tự chọn model khi sinh giọng: `template.voice.modelId` (nếu có) → model trong `verified_languages` của giọng cho ngôn ngữ `vi` (ưu tiên `eleven_v4`, rồi `eleven_v4_turbo`, rồi bất kỳ model nào trong danh sách hỗ trợ vi) → `ELEVENLABS_DEFAULT_MODEL`. Đổi mặc định env/code sang **`eleven_v4`**, bỏ `eleven_multilingual_v2` khỏi mặc định và gợi ý UI.
2. Cấu hình giọng: nếu template **không** ghi đè (`stability`, `similarityBoost`, `style`, `speed`) thì **không gửi `voice_settings`** (ElevenLabs dùng cấu hình đã lưu của giọng); có ghi đè thì chỉ gửi các trường được ghi đè. Gửi `language_code: 'vi'` khi model hỗ trợ (cấu hình `ELEVENLABS_LANGUAGE_CODE`, mặc định `vi`).
3. Cache thông tin giọng (voice detail) vài phút ở api để không gọi mỗi lần; lỗi tra cứu thì rơi về model mặc định mới (không fail).
4. Chi phí USD: nhân `character_cost_multiplier` của model (v4_turbo/flash/turbo ×0.5…): `costUsd = characters × multiplier × ELEVENLABS_USD_PER_1K_CHARS / 1000` (lấy multiplier từ `/v1/models` có cache, fallback bảng tĩnh).
5. Ghi vào `voice_clips`: `modelId` **thực tế đã dùng** và `voiceId`; debug step `voice_started/voice_generated` hiện model + giọng thực dùng.
6. **Admin:** `GET /api/admin/voices` trả thêm `verifiedModels` (các model `vi` của từng giọng) và model gợi ý; trong editor template, khi chọn giọng **tự điền `modelId` đúng** (cho đổi); danh sách model gợi ý chỉ gồm model hỗ trợ `vi`; nút **"Nghe thử đúng cấu hình"** (`POST /api/admin/voices/preview`, body `{ voice, text? }`, tối đa ~120 ký tự, giới hạn tần suất, dùng đúng đường sinh giọng thật — kể cả model/language/settings — trả mp3 để phát) để admin kiểm tra khớp trước khi chạy video.
7. Kiểm thử bằng fetch giả (không gọi ElevenLabs thật trong test).

## Lỗi 2 — Voice phải bất đồng bộ như video, không trả audio về agent
Hiện `generate_voice` chạy đồng bộ trong tool và trả `{audioId, durationSec, characters, costUsd}` cho agent. Người dùng muốn: **agent chỉ đẩy việc sang backend rồi xong**, không chờ, không nhận/đọc audio.

**Thiết kế:**
- Tool `generate_voice` kiểm tra đầu vào đồng bộ (placeholder, template có voice, đoạn rỗng, một lần mỗi run) rồi **trả ngay** `{ ok: true, accepted: true, audioId }` — **không** trả durationSec/characters/cost. Cập nhật schema `GenerateVoiceToolOutput` trong core (giữ nhánh cũ để test cũ nếu cần, ghi rõ).
- api tạo `voice_clips` ở trạng thái `pending` (thêm trạng thái vào core), enqueue job **`voice.generate`** (queue mới trong core: hằng + schema + options `attempts: 1`, retry nằm trong adapter tối đa 3 lần), worker trong api (concurrency cấu hình `ELEVENLABS_CONCURRENCY`, mặc định 2; có limiter an toàn) sinh giọng, lưu MinIO, cập nhật clip `succeeded|failed` (độ dài, ký tự, chi phí USD, model thực), phát debug step, rồi **kích hoạt join** của T-927.
- **Join/chờ:** clip `pending` được coi là đang chạy: video xong mà voice chưa xong → **chờ** (không chốt video gốc), hạn chờ riêng cho voice (ví dụ 3 phút kể từ lúc enqueue, cấu hình) rồi fallback video gốc + `VOICE_FAILED`. Thay điều kiện chờ cũ (`VOICE_WAIT_AFTER_VIDEO_MS`, "agent chưa handoff") bằng điều kiện dựa trên clip `pending`/chưa có clip + handoff. Watchdog xử lý clip `pending` quá hạn (đánh `failed`, không trừ tiền).
- **Hook dừng phiên (agent-service):** với template có `voice`, dừng khi `generate_video` đã được nhận **và** `generate_voice` đã được nhận (accepted) hoặc đã lỗi cuối (INVALID_PARAMS hết lượt/chưa cấu hình/placeholder). Thứ tự bất kỳ.
- Stub (debug): worker voice dùng mp3 stub, không gọi ElevenLabs thật, `costUsd = 0`.
- Chi phí/credit: giữ logic T-927 (credit voice chỉ trừ khi giọng thực sự có trong video giao; ghi `costs.voiceUsd` khi đã tốn).
- Cập nhật prompt hệ thống (khối luật VO) và `instructions.md` + SKILL của 4 template/skill V2 (do T-926 tạo — **được phép sửa**, chỉ các file V2 đó): agent **không** dùng kết quả voice nữa (không có `durationSec`), lỗi `generate_voice` vẫn không chặn `generate_video`.
- Admin UI (T-925): màn Chạy thử đã hiển thị voice qua step/route; cập nhật nhãn/đọc payload cho khớp luồng mới (clip `pending` → `succeeded`).

## Phạm vi
`contracts/{05,06,07,09,14,README}.md`, `source/packages/core/src/**` (+ test), `source/packages/db/src/**` nếu cần, `source/packages/providers/src/voice/**` (+ test), `source/packages/shared/src/config.ts` (+ test), `source/apps/api/src/**` (voice service/worker/route, join, watchdog, bootstrap, routes admin voices) (+ test), `source/apps/agent-service/src/**` (tool, hook, prompts) (+ test), `source/apps/admin/**` (editor chọn giọng/model, nút nghe thử đúng cấu hình, debug console), `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-*-v2/**` và `atelixx-growgold-nhac-nen/**` và `work_space/templates/*-v2/instructions.md` (chỉ để cập nhật mô tả tool voice bất đồng bộ), `env/api.env.example`. KHÔNG đụng skill/template/rule cũ khác, `CLAUDE.md`, `.gitignore`.

## Definition of Done
- [ ] Sinh giọng dùng đúng model/cấu hình của giọng (model theo thứ tự ưu tiên ở trên; `eleven_v4` mặc định); test chứng minh payload gửi ElevenLabs đúng (model_id, language_code, voice_settings chỉ khi ghi đè); chi phí nhân multiplier.
- [ ] Admin: chọn giọng tự điền model đúng; "Nghe thử đúng cấu hình" hoạt động.
- [ ] `generate_voice` trả ngay `accepted`, không có dữ liệu audio cho agent; worker `voice.generate` sinh giọng; join chờ clip `pending`; fallback đúng; watchdog xử lý clip treo.
- [ ] Hook dừng đúng với/không voice; template cũ không đổi hành vi.
- [ ] build + typecheck + test pass (core, db, providers, shared, api, agent-service, admin).
- [ ] Đức duyệt contract-change.

## Ghi chú
- Chạy một mình. Không commit; không đọc/sửa `env/*.env` thật; KHÔNG docker compose up/restart; **cấm gọi ElevenLabs thật** (không HTTP ra ngoài; PM đã kiểm chứng dữ liệu model/giọng ở trên). Giữ LF (file vốn CRLF giữ CRLF; kiểm bằng python). Không kill hàng loạt tiến trình. Chạy từng test runner một lúc; build core/db/providers trước khi test api/agent-service.
