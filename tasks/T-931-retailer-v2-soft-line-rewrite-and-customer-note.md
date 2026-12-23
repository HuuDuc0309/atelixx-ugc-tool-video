---
id: T-931
title: "Content: Retailer V2 — AI viết lại phần mềm của lời thoại + tận dụng ghi chú khách (phần cứng giữ nguyên)"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
estimate: 3h
started: 2026-12-23
---

## Vấn đề
PM bỏ "chế độ A" (ghi chú khách = lời VO) và ghi "ghi chú khách chỉ là dữ liệu, không bao giờ chép làm VO". Hệ quả: agent bỏ qua hầu hết ghi chú, khách phàn nàn. Cần thiết kế mới: ghi chú là **thông tin để dùng**, AI viết lại phần **mềm** của lời thoại, phần **cứng** giữ nguyên.

## Thiết kế (người dùng đã chốt)
- Sau `compose.py` (rule-based) thêm **Step 2b — Polish the soft lines**: AI được viết lại hook, season, proof, cta và câu nối; KHÔNG đổi claim, cách viết thương hiệu (+ "sữa" trước lần nhắc đầu), tên shop / ưu đãi khách gõ ở ô riêng, cột hình, mốc giây, số nhát, mọi luật core-rules.
- Mỗi câu viết lại không dài hơn nhát nó chạy qua (≤ 3,5 âm tiết/giây, nhát cuối chừa 0,5s); viết xong chạy lại `check_script` (0 ERROR, tối đa 3 vòng, câu hỏng thì trả câu gốc) rồi mới `vo_segments.py`.
- Phân loại ghi chú: có giá trị (khuyến mãi + thời hạn, sản phẩm / vị mới, sự kiện shop, khu vực, cách xưng hô, thông điệp) → PHẢI vào câu mềm, ưu tiên hơn season / proof; vô nghĩa / chào hỏi / lan man / spam → bỏ im lặng; hữu ích nhưng vướng luật → nói lại đúng luật hoặc bỏ + `[CẦN DUYỆT: ...]` ở header; lẫn lộn → lấy phần hữu ích; đoạn khách dán sẵn → lấy ý, không chép nguyên cả đoạn.
- Header thêm `- Từ ghi chú khách: <đã dùng / đã bỏ>` (không vào video / giọng).
- Phân biệt mềm / cứng dựa vào dòng cuối `META: {...}` của `compose.py` (T-930): `role` hook|season|proof|cta|other = mềm, claim|claim2 = cứng; không có META thì nhận câu claim qua header `- Claim:`. Dòng META không chép vào `script.md`.

## Phạm vi
- `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/SKILL.md` (description, Step 0, Step 2, Step 2b mới, bảng Files)
- `.../atelixx-growgold-retailer-v2/references/core-rules.md` (§1, §2, §8: bỏ câu "mode A", thêm luật mềm / cứng + ghi chú)
- `.../atelixx-growgold-retailer-v2/assets/rewrite_guide.md` (MỚI: giọng, ngân sách âm tiết, ví dụ tốt / xấu, 4 ví dụ ghi chú)
- `source/apps/agent-service/work_space/templates/retailer-tu-van-quay-v2/instructions.md` (Bước 1 mục 2, 4, 5 mới, Bước 2 mục 2)
- `docs/retailer-v2-variation/parts/03-viet-lai-loi-thoai-va-ghi-chu-khach.md` (MỚI, tài liệu cho anh Thiện)
- KHÔNG sửa: `scripts/*.py`, `assets/pools.json`, `facts.json`, `seasonal_calendar.json`, `template.json`, CLAUDE.md, contracts/, template/skill khác.

## Definition of Done
- [x] SKILL.md: description, Step 0 (phân loại ghi chú), Step 2b, bảng Files cập nhật; không còn câu "never the VO" / "chế độ A/B" / `phonetic.py`.
- [x] core-rules.md §1 viết lại, bỏ "mode A" ở §2 và §8; instructions.md khớp (không còn "không bao giờ chép làm lời VO").
- [x] `assets/rewrite_guide.md` có giọng, ngân sách âm tiết, bảng viết sai (lấy lỗi thật của `check_script`), 4 ví dụ (a)–(d).
- [x] Kiểm thử bằng `compose.py` + `check_script.py` + `vo_segments.py` trên 4 kịch bản (seed 11 / 22 / 33 / 44) với 4 ghi chú mẫu: cả 4 bản "sau polish" 0 ERROR, 0 WARN.
- [x] Tài liệu cho anh Thiện (tóm tắt, bảng mềm / cứng, bảng phân loại ghi chú, 4 ví dụ, rào chắn, câu hỏi có cột "Ý kiến anh Thiện" để trống).
- [ ] PM duyệt; PM chạy thử 1 lần thật với ghi chú có khuyến mãi (xem mục "Cần PM").

## Ghi chú
- Chạy một mình. Không commit, không động `env/*.env`, không docker. File LF.
- Ngân sách thực tế: kịch bản 15s luôn có 4 câu (hook, claim, claim2, cta), nên ý ghi chú thực chất đi vào **hook** (≤ 14 âm tiết trên 4s) và **cta** (≤ 8 trên nhát cuối 3s). Season / proof hầu như chỉ xuất hiện ở 20s.
- Ưu đãi gõ ở ghi chú (không phải ô Ưu đãi) mà có chữ "hai / một hộp / đôi" bị `check_script` chặn ở video lốc 4: quyết định hiện tại là không nói + `[CẦN DUYỆT]` và gợi ý khách nhập ở ô Ưu đãi (đã đưa vào câu hỏi cho anh Thiện).

## Cần PM
1. **Cách viết thương hiệu đang lệch:** `pools.json` (đang sửa) in "sữa grow gold", nhưng `check_script.py` vẫn báo ERROR ("VO spells the brand as printed ... run scripts/phonetic.py") và `core-rules.md` §5 vẫn quy định "gờ râu gôn". Skill này chỉ nói "giữ đúng dạng compose in ra / dạng ở core-rules §5"; cần chốt một dạng và đồng bộ compose, check_script, core-rules. Khi test, bản "sau polish" dùng "sữa gờ râu gôn" cho qua checker.
2. `references/format.md` (ngoài phạm vi) dòng bảng "Voice" còn câu "VO text is the customer's note (mode A) or the composer's text": nên sửa thành "the composer's text, soft lines polished (SKILL.md Step 2b)".
3. Thông báo lỗi của `check_script.py` còn nhắc `scripts/phonetic.py` (đã bỏ khỏi quy trình); agent có thể bối rối.
4. T-930: khi `compose.py` in dòng `META:`, kiểm tra agent không chép nó vào `script.md` (đã có câu cấm trong SKILL.md / instructions.md).
5. Prompt hệ thống / user prompt trong agent-service (nếu có câu "ghi chú chỉ là dữ liệu / không chép làm VO") cũng cần khớp; không nằm trong phạm vi task này.

## Log
- 23/12/2026 (subagent, opus): xong, `status: review`.
  - SKILL.md: description, Step 0 (bảng phân loại ghi chú), Step 2 (không chép dòng META, chạy check sau polish), Step 2b mới (bảng mềm / cứng, ngân sách, thứ tự ưu tiên, header), bảng Files.
  - core-rules.md: §1 viết lại, §2 và §8 bỏ "mode A".
  - instructions.md: Bước 1 mục 2 viết lại, mục 4 thêm bước polish, mục 5 mới (viết lại phần mềm), mục 6 = dựng / super; Bước 2 mục 2 làm rõ "lời đã qua check_script".
  - Tạo `assets/rewrite_guide.md` và `docs/retailer-v2-variation/parts/03-viet-lai-loi-thoai-va-ghi-chu-khach.md`.
  - Kiểm thử: 4 ghi chú mẫu (a) khuyến mãi + vị mới, (b) "hello, tôi đẹp trai...", (c) lẫn lộn vi phạm ("tốt nhất", "mua hai lốc tặng một hộp"), (d) trống; mỗi cái trên 1 kịch bản compose thật, `check_script.py` 0 ERROR + `vo_segments.py` ra `segments`; bản viết sai cố ý (ví dụ (c) nói nguyên văn) bị checker bắt đúng (hai / một hộp / tốt nhất / thiếu thương hiệu).
