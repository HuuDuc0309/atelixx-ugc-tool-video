---
id: T-939
title: "Contract-change: tốc độ giọng đọc cấu hình trên admin (mặc định 1.3x), VO nhiều chữ hơn theo khoảng âm tiết, VO giữ chữ số"
phase: P2
track: backend+web+content
type: contract-change
status: review
assignee: subagent (opus)
depends_on: [T-928, T-931, T-938]
contracts: [01-template, 02-data-model, 05-rest-api-admin, 06-internal-api, 07-queue-jobs, 09-agent-mcp-tools, 14-voice-and-video-service]
estimate: 8h
started: 2026-12-24
---

## Yêu cầu (người dùng đã chốt)
1. Giọng VO nhanh hơn, nhiều chữ hơn như quảng cáo thật. Tốc độ giọng chỉnh được trên admin, mặc định 1.3x.
2. Bỏ luật "số phải viết bằng chữ": giọng đọc đúng "27/12", "20%".
3. Số âm tiết phụ thuộc độ dài video và nằm trong một khoảng (có sàn và trần), tăng thời lượng không phải sửa code.
4. Luật đếm từ ("hai", "đôi"...) chỉ áp cho cột hình.

## Số đã đo (PM)
- `eleven_v4` đọc ~3,3 âm tiết/giây; `speed` của ElevenLabs gần như vô tác dụng (1.2 chỉ nhanh ~3%) → tăng tốc bằng ffmpeg `atempo` ở bước ghép.

## Thiết kế
- **Cấu hình:** `template.voice.tempo` 1.0–1.5, thiếu = 1.3 (`resolveVoiceTempo`). Admin: thanh "Tốc độ giọng"; "Nghe thử đúng cấu hình" phát bằng `playbackRate` + `preservesPitch`. Ô `speed` cũ chỉ hiện khi template đã đặt.
- **Ghép:** `voice_clips.tempo` chụp lúc nhận lời → job `video.compose.voiceTempo` → video-service `atempo` cả track **trước** `fitAudio` → `fitApplied.voiceTempo`. Tempo 1 / thiếu = như cũ.
- **Agent:** api trả `voiceTempo` trong context → agent-service ghi `voice.json` vào scratch. Không có file = 1.0.
- **Ngân sách lời (Retailer V2):** `[min_rate 2.8, max_rate 3.2]` (`types.json`) × tempo × độ dài. `compose.py` lấp bằng câu mềm (`pools.json › lines_fill`, câu claim 2 dài hơn lấy từ menu) và thử chuỗi cảnh khác khi còn thiếu. `check_script.py`: quá trần → ERROR; dưới sàn → WARN; in `INFO VO budget`.
- `pauseAfterSec` của `vo_segments.py` nhân theo tempo (cả 3 skill V2).
- **Chữ số:** `pace.py` đếm số theo cách đọc; `check_script.py` so claim số ở dạng chữ. Chặn thêm: phần trăm / mg không được duyệt trong câu claim, nêu tuổi bé. Ưu đãi giảm % của shop không còn bị coi là claim.
- **UGC / Promo V2:** chỉ bỏ luật chữ số và sửa nhịp nghỉ; **không** tăng số chữ. Ở 1.3x sẽ có khoảng lặng; muốn như cũ thì đặt tốc độ 1.0 cho template đó.

## Phạm vi (file đã sửa)
- `contracts/` 01, 02, 05, 06, 07, 09, 14, README (v15).
- `packages/core` (constants, voice, jobs, models, dto, test), `packages/db` (voice-clips).
- `apps/api` (services voice, runs, compose + test), `apps/video-service` (fit-audio, processor + test), `apps/agent-service` (script-meta, worker + test), `apps/admin` (template-voice-card, template-draft, run-outputs + test).
- Skill `atelixx-growgold-retailer-v2`, `-ugc-v2`, `-promo-v2`, `-nhac-nen`; `instructions.md` của 4 template V2.
- `docs/retailer-v2-variation/parts/05-sua-theo-comment-nhom.md` (mục 7).
- **Không** sửa `template.json`.

## Definition of Done
- [x] Admin chỉnh được tốc độ; template thiếu `tempo` = 1.3.
- [x] Ghép tua đúng tốc độ trước khi fit (test ffmpeg thật).
- [x] Retailer V2: tỉ lệ kịch bản trong khoảng ≥ 90% ở 15s / 20s × 1.0 / 1.3.
- [x] VO có "27/12", "20%", "mua 2 lốc tặng 1 lốc" không bị ERROR.
- [x] Build + typecheck + test pass (core 174, db 23+39 skip do không có Mongo, providers 135, shared 41+4 skip, api 511+1 skip, video-service 49, agent-service 315, admin 99; web typecheck sạch).
- [ ] Đức duyệt contract-change.
- [ ] Build lại api + video-service + agent-service + admin, gen 1 video thật để nghe.

## Ghi chú / rủi ro
- **api, video-service, agent-service phải build lại cùng đợt.** video-service cũ + 2 service kia mới → lời dài bị cắt cụt. api cũ → không có `voice.json` → an toàn.
- Tốc độ 1.0 nay cũng khác bản cũ: Retailer V2 lấp cho đủ sàn 42 âm tiết / 15s.
- Thời lượng sau tua là **ước tính** (3,3 âm tiết/giây × tốc độ); chưa gen thật.
- Lỗi có sẵn, chưa sửa: hiếm gặp kịch bản thiếu packshot (1/800 seed, bản cũ cũng vậy; `check_script` bắt được); `--claim citrat_d3k2` không vừa 15s.

## Log
- 2026-12-24 (subagent, opus): làm dở, tạm dừng theo người dùng, làm tiếp cùng ngày; thêm yêu cầu khoảng âm tiết. Skill soạn ở thư mục tạm, kiểm xong mới ghi một lần. Chưa commit.

## Số đo (200 seed mỗi cấu hình, Retailer V2, âm tiết: nhỏ nhất / trung vị / lớn nhất)
| | Bản cũ | 1.0 | 1.3x |
|---|---|---|---|
| 15s | 32 / 40 / 47 (250 seed) | 42 / 44 / 48 | 55 / 56 / 62 |
| 20s | chưa đo | 56 / 58 / 63 | 73 / 75 / 82 |
- 100% nằm trong khoảng ở cả 4 cấu hình; thời lượng giọng ước tính sau tua ≤ 14,8s (15s) và ≤ 19,8s (20s).
- Khung thử 30s (không commit): 20/20 trong khoảng ở 1.0 và 1.3.
- UGC V2: kịch bản giống hệt bản cũ (200/200). Promo V2: chỉ khác ở seed ưu đãi có chữ số (bản cũ ERROR, bản mới 0 ERROR).
- Lỗi có sẵn ở Promo V2 quà tặng: tên quà dài "balo hươu cao cổ" → `compose.py` luôn "không vừa 12s" (40/40, bản cũ y hệt). Chưa sửa.

