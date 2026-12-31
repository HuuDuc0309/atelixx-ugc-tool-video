---
id: T-941
title: "Retailer V2: chừa một câu VO riêng cho ghi chú của khách; xoá sạch chế độ A và luật phiên âm"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: [T-938, T-939, T-940]
contracts: []
estimate: 4h
started: 2026-12-24
---

## Yêu cầu (người dùng đã chốt)
1. Xoá sạch "chế độ A" (ghi chú = lời VO) và mọi luật phiên âm (đã dùng giọng ElevenLabs).
2. Ghi chú vô nghĩa → kịch bản như thường. Ghi chú có ý nghĩa → có **một câu VO riêng**, viết lại cho hay, giữ đủ ý, ngày và số; vẫn đủ 2 claim.

Phạm vi: chỉ flow `retailer-tu-van-quay-v2` (skill `retailer-v2`, `nhac-nen`, `instructions.md`). Không sửa `template.json`, code ứng dụng, skill / template khác.

## Thiết kế
- `compose.py --note-line`: dùng `pools.json › templates_note` (câu mở → **câu ghi chú** → claim → claim 2 → cta; `pay` vẫn ngay trước `cta`), bỏ `season` / `proof`. Chuỗi `L` (câu mở chạy 2 nhát) cho ưu đãi dài.
- Cỡ câu: `pools.json › note_line.rate` × tốc độ giọng (15s: 11–17; 20s: 11–19). Câu mở ngắn; video 15s dùng cta ngắn để câu ghi chú được thêm 1 giây.
- Output: chỗ trống `VO (ghi chú): "[GHI CHÚ KHÁCH: lo–hi âm tiết]"` + header `- Câu ghi chú: …`. Không chừa được → in kịch bản thường + dòng `GHI CHÚ: không chừa được…`.
- `check_script.py`: ERROR khi chỗ trống chưa điền, hoặc câu đã chừa (header hay `--note-line`) bị xoá. `--note-numbers "27 12"` → WARN nếu thiếu số / ngày.
- `vo_segments.py`: ERROR nếu còn chỗ trống; câu đã điền xử lý như câu thường.
- `references/vo.md` mục 2 (xếp loại, cách viết), `SKILL.md`, `instructions.md`.
- Không có `--note-line`: output giống hệt bản trước.

## Xoá chế độ A / phiên âm
- Xoá `retailer-v2/scripts/phonetic.py`, key `spoken_phonetic`, phần kiểm phiên âm trong `check_script.py`. Giữ `brand_spoken` và luật "sữa".
- Claim "A bot …" → "Abbott …" (cùng số âm tiết).
- `nhac-nen` (dùng chung): mục 1 và 5 của `core-rules.md`, `format_*.md`, 3 preset ("Do not phonetically respell" → "Do not respell by sound"). Luật hình giữ nguyên.

| grep (không phân biệt hoa thường): `mode A`, `chế độ A`, `case A`, `note is the VO`, `gờ râu gôn`, `A bot`, `phonetic`, `phiên âm` | Trước (dòng / lần) | Sau |
|---|---|---|
| `retailer-v2` | 25 / 32 | 0 |
| `nhac-nen` | 15 / 24 | 0 |
| `instructions.md` | 0 | 0 |

## Definition of Done
- [x] grep = 0 trong phạm vi.
- [x] `assemble_prompt_json.py --silent --final` trên mẫu Retailer, UGC, Promo quà, Promo voucher: 0 ERROR, độ dài không đổi.
- [x] compose → check_script → vo_segments, 120 seed × 15s / 20s × 1.0 / 1.3 × có / không câu ghi chú: 0 "không vừa", 0 ERROR, 100% trong ngân sách; 480/480 lượt không cờ giống hệt bản trước.
- [x] 2 ghi chú mẫu (noel 27/12; vị vani + sale đến thứ 3), 100 seed × 4 cấu hình: 0 ERROR.
- [x] 16 seed × 4 cấu hình với tên shop, ưu đãi, từng claim: 0 "không vừa", 0 ERROR.
- [x] `validate:workspace`: chỉ còn 8 lỗi "video model is not available" (máy không có key); vitest script-meta / script-runner / skill-flags / tool-policy 167 pass.
- [ ] Gen 1 video thật có ghi chú để nghe.
- [ ] Anh Thiện duyệt cách dùng ghi chú và câu mở / cta ngắn (`pools.json › note_line`).

## Số đo câu ghi chú (âm tiết tối đa in ra, 120 seed)
| | 1.0 | 1.3x |
|---|---|---|
| 15s | 14–17 | 18–22 |
| 20s | 17–19 | 22–25 |

## Ghi chú / việc còn mở
- **UGC V2 và Promo V2 vẫn dùng phiên âm** ("gờ râu gôn", `phonetic.py`, `spoken_phonetic`) và còn "Case A / Mode A": ngoài phạm vi, không sửa.
- Ưu đãi rất dài ở ô riêng (khoảng trên 13 âm tiết ở 15s): câu ghi chú bị ngắn (khoảng 10 âm tiết) hoặc không chừa được.
- Ưu đãi dài hơn khoảng 8 âm tiết: kịch bản **không** có câu ghi chú đôi khi vẫn không đọc ưu đãi (có sẵn; SKILL bảo compose lại).
- `assets/rewrite_guide.md` không còn ai đọc, chưa xoá.

## Log
- 2026-12-24 (subagent, opus): soạn ở thư mục tạm, kiểm xong mới thay từng file (`os.replace`), script trước, chỉ dẫn sau. Chưa commit.
