---
id: T-021
title: MCP tools + system prompt
phase: P1
track: agent
status: review
assignee: agent-dev
depends_on: [T-020]
contracts: [09-agent-mcp-tools, 06-internal-api, 00-glossary]
estimate: 2h
started: 2026-12-17
completed: 2026-12-17
---

## Mục tiêu
Agent có đúng 2 tool để đọc context và gen video; system prompt ép đúng hành vi 1-shot.

## Nội dung
- `mcp-tools.ts`: `createAppMcpServer(jobCtx)` với `get_project_context`, `generate_video` đúng input/output/hành vi contract 09 (poll, timeout, không throw, phát `status prompt/done`).
- `prompts.ts`: `SYSTEM_PROMPT` theo luật contract 09 (tiếng Việt cho câu trả lời khách, không lộ prompt/model).
- Đăng ký tool vào `sdk.ts` (`allowedTools`, `disallowedTools`).
- Test tool với internal-client mock: success, 402, 429, failed, timeout.
- Chạy thật 1 lần với template `counter-promo` (T-010) qua 9router — ghi master prompt sinh ra vào Log task để anh Thiện xem.

## Phạm vi
`source/apps/agent-service/src/mcp-tools.ts`, `prompts.ts`, chỉnh `sdk.ts` phần đăng ký tool.

## Definition of Done
- [x] Agent gọi `generate_video` đúng 1 lần với `referenceImageIds` hợp lệ.
- [x] Lỗi từ api được agent báo lại bằng tiếng Việt, run kết thúc `failed`.
- [x] Test pass.

## Ghi chú
- **Flag 1 lần:** chống gọi lần 2 bằng biến closure `videoRequested` trong `createAppTools`, **không** thêm field vào `JobContext` (closure sống suốt 1 run, tương đương; tránh đổi type dùng chung với worker). Lần 2 trả `GENERATION_EXISTS` như contract 09.
- **Ngoài phạm vi (đã báo):**
  - `worker.ts`: bỏ `BASE_SYSTEM_PROMPT`/`defaultSystemPrompt` placeholder, mặc định dùng `createAppMcp(...)` + `buildSystemPrompt(ctx)`. Chỉ phần nối dây, không đổi luồng.
  - `index.ts`: thêm export `createAppMcpServer/createAppTools/createAppMcp/APP_ALLOWED_TOOLS/GENERATE_VIDEO_TOOL/GET_PROJECT_CONTEXT_TOOL/SYSTEM_PROMPT/buildSystemPrompt/APP_MCP_TOOLS`.
  - `sdk.ts`: chỉ thêm `APP_MCP_TOOLS` (phần đăng ký); logic inject của T-020 giữ nguyên.
- **Không đổi contract.** `get_project_context` trả `ProjectContextDto` nguyên bản (contract cho phép "rút gọn" nhưng chưa cần).
- **Chạy thật qua 9router OK** (`chang-chanh`, model `chang-chanh`): gọi `generate_video` **đúng 1 lần**, `referenceImageIds` hợp lệ, `durationSec/aspectRatio = 8/9:16`, phát `prompt/done`, master prompt 3741 ký tự. Internal API (T-014) chưa merge nên mock `InternalClient` (trả video giả sau 2 lần poll) — harness ở `temp/t021-realrun.ts` (không commit).

## Log
- `mcp-tools.ts`: `createAppTools` / `createAppMcpServer` / `createAppMcp`; `generate_video` phát `prompt/done` → `createMediaJob` → poll `getMediaJob` mỗi `MEDIA_POLL_INTERVAL_MS` tới `MEDIA_JOB_TIMEOUT_MS`; không throw, lỗi trả `{ error: { code, message } }` (map `AppError`, TIMEOUT, INTERNAL); ghi `jobCtx.generation`.
- `prompts.ts`: `SYSTEM_PROMPT` (8 luật contract 09) + `buildSystemPrompt(ctx)` ghép `agentConfig.extraSystemPrompt`.
- Test: `mcp-tools.test.ts` 10 case (wiring, get_context ok/lỗi, success, poll queued→running→succeeded, 402, 429 retryAfterSec, failed, timeout, gọi lần 2) + `prompts.test.ts` 7 case. **Tổng 47 test pass**, build + typecheck pass.
- **Master prompt sinh ra (counter-promo, 3741 ký tự) — cho anh Thiện:**
```
Create one 8-second 9:16 vertical in-store promo video at a bright Vietnamese retail counter, cheerful mood, in this exact order:

0-2s: WIDE, locked camera on the customer side. The staff member stands behind the counter, smiling at the lens, right hand resting on the product standing upright in front of her. End: product whole, hand on it.
2-4s: MEDIUM, slow push-in. She lifts the product to chest height, right hand on its side, left palm under it, front panel square to the lens. One customer stands before the counter, back to camera. End: product steady at chest height.
4-6s: CLOSE-UP, locked camera. The product stands still for at least 1.5 seconds, whole in frame, front panel to the lens, her right hand flat on the counter beside it, background softly blurred. End: sharp hero view.
6-8s: MEDIUM-WIDE, slow lateral slide. She presents the product toward the lens with her right hand at chest height, left hand pointing down to the lower frame edge, smiling. End: product clear and whole.

References, in this order: Reference 1: the product, front view, the exact package design to reproduce. Reference 2: the same product from another angle or in an adult hand: other faces and real size only, never any person or background in it. Reference 3: the staff member, face, hair and uniform only, never her background. Reference 4: the counter and store, the only location. Use references for identity only, never as a first frame or layout to copy.

PRODUCT LOCK: one product only, same format and unit count as Reference 1; Reference 2 is the same product, not a second one. Same design, proportions, colours, artwork and print in every shot, lettering copied only as printed in Reference 1, never invented. Rigid and sealed, never bent, crushed or opened. Front panel to the lens, turning at most 30 degrees. Whole in frame, never cut by a frame edge. Always on the counter or in a hand with a contact shadow, never floating.

SCALE LOCK: one constant real size against the adult hand and the counter, matching its size against the hand in Reference 2. A close-up moves the camera closer, the product never grows. In close-up it fills about half the frame height, whole, space around it. Every product shot shows a whole adult hand on it, under it or flat beside it.

PEOPLE: the staff member from Reference 3 and one adult female customer. Only the staff member faces the lens. The customer is seen from behind, silent, in plain light cool clothes. Same faces, hair and clothes in every shot, no other people. One person touches the product at a time, every hand on a visible arm.

LOCATION LOCK: Reference 4 is the only location, rebuilt exactly, same wall colours, counter, shelving and light. Camera stays on the customer side. Other cartons, products or brand signage in Reference 4 must not appear.

CAMERA & LIGHT: four shots, hard cuts, different framing each, fast real-time rhythm, locked or slow moves only. Bright even light, true whites, vivid packaging colours, no flare or bloom.

AUDIO: the staff member says one short Vietnamese line, spoken aloud only, never shown as text: "Dạ chị ơi, sản phẩm bên em đang có ưu đãi nha." Upbeat instrumental promo music, no vocals, no booms or risers, no other speech.

TEXT: no captions, subtitles, price tags, stickers, logos or new signs; the only lettering is the packaging print from Reference 1 and real signage already in Reference 4.

Avoid: floating product, product changing size or unit count, wrong package shape, bent or opened packaging, invented lettering, product cut by frame edge, added text or signs, changing faces or clothes, extra people, extra hands, arms or fingers, slow motion, crash zooms, camera shake, infants, babies, toddlers, feeding bottles.
```
- Câu trả lời khách sinh ra: "Video của bạn đã sẵn sàng rồi ạ, không khí tại quầy tươi vui với nhân viên thân thiện đúng như shop mong. Phần ưu đãi mua tặng shop chèn thêm ở khâu hậu kỳ giúp em nhé."
