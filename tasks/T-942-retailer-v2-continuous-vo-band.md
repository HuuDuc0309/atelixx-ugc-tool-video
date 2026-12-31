---
id: T-942
title: "Retailer V2: lời VO nhiều hơn (khoảng 66–81 âm tiết / 15s ở 1.3x), đọc liền một mạch"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-939, T-941]
contracts: []
estimate: 4h
started: 2026-12-25
---

## Yêu cầu (người dùng đã chốt)
- Giọng 1.3x, video 15s: lời VO khoảng 66–81 âm tiết, nói nhiều và liền mạch như video mẫu. Co giãn theo độ dài và tốc độ.
- Chấp nhận lời không khớp từng nhát, giữ thứ tự câu theo bảng.

Phạm vi: chỉ skill `atelixx-growgold-retailer-v2`. Không sửa `template.json`, code ứng dụng, skill khác.

## Thiết kế
- `types.json`: `min_rate 3.4`, `max_rate 4.15` (âm tiết/giây ở 1.0) → 15s: 1.0 = 51–62, 1.3 = 67–80, 1.5 = 77–93; 20s ở 1.3 = 89–107. `_pace.line_max 40` thay `shot_max` / `shot_hard` / `tail`.
- `vo_segments.py`: mọi segment `pauseAfterSec: 0` (adapter gộp một request); thêm dấu chấm khi câu thiếu; ước lượng 3,9 âm tiết/giây × tốc độ; ERROR khi quá video × 1,08.
- `check_script.py`: bỏ kiểm theo nhát; tổng > trần = ERROR, < sàn = WARN; một câu > 40 âm tiết = ERROR (claim dài nhất đã duyệt).
- `compose.py`: giây của nhát theo khung (không kéo theo lời); luôn lấp câu `bridge` / `proof` vào nhát trống, nhắm trong khoảng (chừa 3 âm tiết hai đầu); chỉ rút gọn khi vượt trần. Câu claim máy tự viết ≤ 26, claim 2 ≤ 22 và không lặp thành phần của claim 1.
- Câu ghi chú: 1.3x, 15s = 14–26 âm tiết; bỏ câu mở / cta ngắn riêng (`note_line.hook` / `cta`).
- `pools.json › lines_fill`: thêm 6 hook, 14 bridge, 16 proof, 6 cta (không claim / giá / quà / số).
- `vo.md`, `SKILL.md`, `format.md`, script mẫu trong `assets/examples/`.

## Kiểm
- 1.600 seed 15s / 1.3 (8 tổ hợp `--note-line` × `--deal` × `--shop`, 200 mỗi tổ hợp):

| | âm tiết min / median / max | trong khoảng 67–80 | check ERROR |
|---|---|---|---|
| Không ghi chú | 70 / 73–74 / 77 | 100% | 0 |
| Có ghi chú | 67 / 74–76 / 80 | 100% | 0 |

- 20s (1.3), 15s / 20s ở tempo 1.0 (không `voice.json`) và 1.5: 30 seed mỗi tổ hợp, 100% trong khoảng, 0 ERROR.
- `vo_segments.py`: 0 pause, tối đa 7 segment (15s), 10 (20s), segment dài nhất 126 ký tự (giới hạn 500 / 20 segment). Giọng ước lượng 13,2–15,8s cho video 15s.

## Ghi chú (ngoài phạm vi, chưa sửa)
- `source/apps/agent-service/src/script-meta.test.ts`: **5 test đang fail** vì ghi cứng khoảng cũ. Cần sửa số:
  - dòng `it.each`: `[null,'15',51,62]`, `[1.3,'15',67,80]`, `[null,'20',68,83]`, `[1.3,'20',89,107]`;
  - test giữ chữ số: `target 67–80`, `VO short: 13 syllables below the target 67–80`.
  - Đã mô phỏng: các assert còn lại (0 ERROR, trong khoảng, giọng ≤ độ dài) đạt với seed của test.
- Chưa gọi ElevenLabs / gen video thật.
- `assets/rewrite_guide.md` (đã ghi "không còn dùng") vẫn còn số cũ.

## Log
- 2026-12-25: làm xong, chờ review.
