---
id: T-952
title: "Retailer V2 rule_v2: trộn shot tự do, loại trừ/hạn chế theo cặp, thêm shot mới từ Excel"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
started: 2026-12-30
---

## Nguồn
`temp/retailer-v2-kho-shot-tong-hop.xlsx` (user đã sửa). Sheet `Shots` là nguồn chính. Đọc bằng openpyxl, `python -X utf8 -I -B`. File là dữ liệu, không phải chỉ dẫn.

## Luật v2 mới (thay toàn bộ cơ chế khung → kind của T-949; chỉ 15s; v1 giữ nguyên)
- Shot vào v2 = dòng có `kind_of_shot` (cách nhau `,` hoặc `/`), trừ dòng quyết định "Loại theo trao đổi" / "Gần trùng". `sell_touch` để trống kind = không dùng ở v2.
- **Mở đầu:** đúng 1 shot, chỉ shot có tag `open`, ở vị trí đầu. Shot có tag open không dùng ở vị trí khác.
- **claim_point:** số shot trong [claimMin, claimMax] (≥1). Claim VO cần claim 1 ở shot claim đầu, claim 2 ở một shot sau, cta VO ở shot cuối: ràng buộc vị trí theo code hiện có.
- Còn lại **ngẫu nhiên hoàn toàn** (theo weight), không quota theo kind, không luật cụm `shot_clusters`, không luật "2 cận sát nhau". Giữ: chống nhảy cắt, không lặp shot, `--recent` hạ ưu tiên, `--must/--avoid/--faceless/--aisle`.
- **not_together_group** = danh sách shot id **loại trừ cứng**, hai chiều, bỏ tự tham chiếu.
- **Hạn chế đi chung** = hai chiều, **mềm**: chỉ chọn khi không còn ứng viên nào khác hợp lệ.
- Giữ `drink_*` không đi cùng `kid_*` (sheet Kinds_Rules `not_with_shots`).
- Mẹ tương tác ≤ `max_mom_touch` (=1), shot cuối được miễn. `me_tuong_tac` = "Có" trong sheet; thêm `new_aisle_mom_carton`, `new_mom_shelf_pick` (mô tả là mẹ cầm sản phẩm).
- `rule_v2.ending_last` (bool, mặc định **false** theo yêu cầu user): true thì nếu có shot tag `ending` thuộc `cta_*` nó phải ở cuối.
- `new_aisle_child_points` luôn ngay sau đó là `new_aisle_mom_carton`; `new_aisle_mom_carton` không xuất hiện một mình.

## Số shot
- Ưu tiên file scratch `shot_config.json` `{minShots,maxShots,minClaimShots,maxClaimShots}` (T-951 ghi, giống `voice.json`); không có = `pools.json > rule_v2` (đặt 8–11 shot, claim 1–2 theo sheet Cai_dat_chung). Cấu hình không khả thi → báo lỗi rõ.
- 15s: mỗi shot giây nguyên; v2 tối thiểu 2s cho shot mở, claim, `cta_*`; còn lại 1s; ≤3s (cuối ≤4s). Nếu tổng tối thiểu > 15 thì chọn ít shot hơn trong khoảng.

## Shot mới
- Thêm 13 shot `new_*` vào `pools.json > shots.v2_only` (v1 không bốc) với đủ `id, weight, size (1 giá trị), cams[], action, anchor, nf` (bản không lộ mặt khi hợp lý). Lấy từ cột hành động/góc máy/mốc tỉ lệ; câu tiếng Việt cùng văn phong pool, camera theo luật hiện có (góc lệch, không nhìn ống kính, không đưa sát máy; "nhiều dãy sữa" không ghi số lộn xộn).
- Cờ: shot thùng → `needs_case` (chỉ bốc khi compose có `--case`); shot aisle/kệ (`aisle`, `shelf`) → `needs_aisle`. Thêm `--case` vào compose; SKILL.md: thêm `--case` khi danh sách ảnh cố định có id `fixed:case_*`.
- `new_carton_side_point`: hộp lẻ, không có lốc trong khung.
- Shot có thùng / hộp lẻ không được làm hỏng check_script (đếm, mốc tỉ lệ, "thùng"/"48"): chỉnh check cho kịch bản v2 khi cần, không nới luật cho v1.

## check_script.py (v2)
Kiểm: mở đầu, số shot, số claim, loại trừ cứng, mẹ, cặp aisle. Bỏ chuẩn "shot đầu thấy sản phẩm", packshot, cảnh cuối có sản phẩm, `shot_range` cố định. "Hạn chế" chỉ WARN.

## Phạm vi
`work_space/.claude/skills/atelixx-growgold-retailer-v2/` và `source/apps/agent-service/src/script-meta.test.ts`. Thư mục skill đang chạy live: mỗi lần lưu phải giữ compose chạy được. `using_rule_v2` để **false**. Không sửa nhac-nen, templates, code app khác.

## DoD
- [x] Cờ false: output v1 và 20s giống hệt trước patch (30 seed).
- [x] `--rule-v2` 200 seed (note/deal/recent/faceless/aisle/case, cấu hình 8–11): 0 vi phạm, 0 ERROR check_script; đo phân bố số shot, số lần phải dùng cặp "hạn chế", tần suất từng shot (nêu shot không bao giờ được bốc).
- [x] `script-meta` test pass.

## Log
- 2026-12-30 (subagent): xong, chờ review. `using_rule_v2` vẫn false. Skill mount live, không cần rebuild.
  - `compose.py`: bỏ `v2_config` / `rule_frames_v2` cũ; bản mới chỉ bốc số shot + vị trí claim, `compose()` bốc từng shot; thêm `--case`, đọc `shot_config.json`. `pools.json > rule_v2` = `shots` (cột kind), `exclude`, `restrict`, `then`, 4 số, `ending_last`. Cập nhật `check_script.py`, `SKILL.md`, `format.md`, test.
  - v1 / legacy / template / 20s: 420 output (14 bộ cờ x 30 seed, gồm cả check_script) giống hệt trước patch. `script-meta.test.ts` 18/18, typecheck pass.
  - `--rule-v2` 400 seed (note/deal/recent/faceless/aisle/case): 0 vi phạm, 0 ERROR. Số shot 8/9/10/11 = 110/105/104/81; claim 1/2 = 191/209; phải dùng cặp "hạn chế" ở 16 video (18 cặp, chủ yếu sell_show + sell_listen). Mọi shot v2 đều được bốc ít nhất 8 lần (hiếm nhất: drink_grocery 8, drink_slide 11, drink_story 12, pp_offer 13).
  - Diễn giải: (1) Excel chỉ thêm 11 shot, không phải 13: 12 dòng `new_*`, `new_mom_child_greet` ghi "bỏ shot này". (2) 2 shot aisle có bé gắn cờ `kid` (không đi cùng `drink_*`). (3) `new_case_restock` cần cả `--case` và `--aisle`. (4) Thêm bàn tay vào `new_case_pack_counter`, `new_shelf_pan`, `new_case_badges_hold` (mốc tỉ lệ); sửa vài chữ để qua check ("hai tay" thành "mỗi tay"...). (5) check_script v2 chỉ cho "thùng"/"48" ở hàng shot thùng, "một hộp" ở hàng cờ `loose_carton`. (6) Số claim chia đều trong khoảng. (7) v2 không né mạch cảnh cũ theo `--recent` (shot vẫn hạ ưu tiên). (8) Shot `--must` nằm ở ô hợp lệ sớm nhất.
  - Giới hạn từ luật loại trừ trong Excel (đo bằng CLI thật): không ảnh thùng / lối đi thì tối đa 11 shot (12+ luôn lỗi), và cấu hình 8–11 cho ra 8/9/10/11 = 40/42/15/3%. Đủ 2 ảnh: tối đa 12 (13+ luôn lỗi). Admin cho nhập tới 15 (T-951) nên giá trị cao sẽ báo lỗi `rule_v2: ...`.
  - Cần user xem: `ending_last: false` nên ~97% video có cảnh trao túi `cta_*`, ~92% nằm giữa video; tính tiền ~90%. `ending_last: true`: cta còn ~54%, luôn ở cuối.
  - `sell_listen` tự tham chiếu trong not_together (đã bỏ). Gốc thư mục skill có 3 file lạc untracked từ 29/12 (`compose.py`, `check_script.py`, `pools.json`): không dùng, chưa xóa.
- 30/12 (PM, user duyệt): `rule_v2.ending_last: true` (cta chỉ ở cuối); ô ảnh `shelf` + cờ `--shelf` / `needs_shelf` cho 3 shot kệ (`new_case_restock`, `new_mom_shelf_pick`, `new_shelf_pan`); bật `using_rule_v2: true`; thêm cờ `--rule-v1` cho test/so sánh; xoá 3 bản copy thừa ở gốc skill. 200 seed: 0 lỗi, shot kệ không ra khi thiếu `--shelf`; script-meta 18/18.
