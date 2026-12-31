---
id: T-953
title: "PRODUCT LOCK riêng cho thùng 48 hộp × 180 mL + chọn ảnh thùng / hộp lẻ"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
started: 2026-12-30
---

## Ảnh cố định (user sẽ thêm vào template; không sửa template.json)
`fixed:case_front, case_hand, case_scale, case_scale2, case_angle, case_open, carton_right, carton_left`. Nhận diện theo tiền tố id `fixed:case_` / `fixed:carton_` trong bảng References.

## Yêu cầu
- `assemble_prompt_json.py`: khi bảng References có `fixed:case_*` → thêm khối **CASE LOCK** (thùng vận chuyển 48 hộp × 180 mL; tổng 8,64 L; chỉ 1 thùng; artwork chính xác theo `case_front`, chữ/dung tích chỉ lấy từ đó; `case_angle` chỉ lấy hình khối/góc, bỏ mọi chữ trên đó (ảnh đó ghi 110 mL); `case_open` chỉ lấy bố cục; tỷ lệ so với tay theo `case_hand`, so với lốc theo `case_scale*`; thùng lớn hơn lốc rõ rệt; không co giãn theo cỡ cảnh) và negative tương ứng. Lốc vẫn đúng 1 lốc 4 (khối hiện có). Khi có thùng, bỏ negative mâu thuẫn như "a shipping case".
- Ảnh `case_*` / `carton_*` **không** được tính là ảnh thiết kế lốc hay ảnh mốc tỉ lệ lốc.
- Khi có `fixed:carton_*`: câu nói rõ đây là **một hộp lẻ** ở mặt bên, chỉ trong shot hộp lẻ, không có lốc trong shot đó.
- Không có các ảnh này: output **giống hệt** hiện tại.
- `templates/retailer-tu-van-quay-v2/instructions.md` + `assets/nhac-nen_retailer.md`: chỉ đưa ảnh thùng khi kịch bản có shot thùng (`case_open` chỉ shot mở thùng; `case_scale*` chỉ shot thùng+lốc), ảnh hộp lẻ chỉ khi có shot mặt bên; câu "the only pack in the video" không được cấm thùng khi kịch bản có shot thùng.
- Tôn trọng guard sẵn có (không ghi số dễ bị vẽ sai trong negative, giới hạn ký tự).

## Phạm vi
`work_space/.claude/skills/atelixx-growgold-nhac-nen/`, `templates/retailer-tu-van-quay-v2/instructions.md`. Skill đang chạy live. Không sửa retailer-v2 skill (T-952), template.json, code app.

## DoD
- [x] Test: không có ảnh thùng → như cũ; có thùng / thùng+lốc / hộp lẻ → đúng khối; 0 ERROR trên prompt mẫu; độ dài trong 25.000.

## Log
- 2026-12-30: xong, chờ review. Chưa commit, chưa gen thật.
  - `atelixx-growgold-nhac-nen`: `assets/case_lock.json` (mới), `scripts/assemble_prompt_json.py`, `tests/test_assemble_prompt_json.py`, `SKILL.md`, `assets/nhac-nen_retailer.md`; `templates/retailer-tu-van-quay-v2/instructions.md`.
  - 12/12 test pass. Prompt mẫu không có ảnh thùng: output byte-giống bản trước sửa (4pack 15.017, 4pack-drink 15.195 ký tự).
  - Mẫu đủ 8 ảnh thùng / hộp lẻ (15 ảnh): 18.225 / 25.000 ký tự, 0 ERROR, 0 WARN.
  - Có `fixed:case_*`: bỏ negative "a shipping case", cho phép từ "case" trong prompt; `case_open` bỏ thêm "extra packs"; hộp lẻ bỏ "loose cartons". Thiếu `case_front` → ERROR.

## Ghi chú
- Chỉ chế độ `--final` thêm khối khoá (tool chỉ dùng chế độ này); bản JSON cũ không thêm.
- `template.json` chưa có ảnh `case_*` / `carton_*` (user thêm, đúng id). Kịch bản có shot thùng / mặt bên phụ thuộc skill retailer-v2 (T-952); ở skill đó chưa thấy id `fixed:case_*`.
- Kích thước thùng (dài ≈ 2 bàn tay ≈ 2 lốc, cao ≈ 1 hộp, mặt ≈ 1,6:1) ước lượng từ ảnh, chưa đo thật.
