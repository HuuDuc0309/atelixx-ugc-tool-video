---
id: T-946
title: "Retailer V2: khung 15s theo luật (thay khung A/B/C/K cố định) + cảnh khách đã xem bị hạ ưu tiên"
phase: P2
track: content
type: feature
status: review
assignee: subagent (opus)
depends_on: []
contracts: []
estimate: 6h
started: 2026-12-28
---

> Dựa trên các thay đổi chưa commit của T-945 trong cùng skill (đang review) — làm thẳng trên working tree.

## Bối cảnh

- Skill: `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/` (bind-mount vào container, sửa là live, **không cần rebuild**).
- Hiện tại video 15s chọn 1 trong các khung cố định `pools.json > templates["15"]` (A, B, C, K; có `--note-line` thì `templates_note["15"]`: A, B, C, D, L, K). Mỗi khung là danh sách `[kind, slot, secs]` cố định → các video trông na ná nhau về mạch cảnh.
- Người dùng đã duyệt (28/12) phương án: với video 15s, thay khung cố định bằng **bốc cảnh theo luật**: `claim_point` là loại bắt buộc duy nhất (1–2 nhát), còn lại bốc ngẫu nhiên có trọng số, kèm luật chống lặp và luật thứ tự. Thêm luật mới yêu cầu ngay trong ngày duyệt: **cảnh mà khách đó đã từng gen trong video trước thì bị hạ ưu tiên (giảm tỷ lệ dính lại), không cấm hẳn**.
- Video 20s: **giữ nguyên khung cố định**, không đụng. VO / câu chữ / `facts.json` / nội dung từng shot: **không đụng**.

## Phạm vi

- `scripts/compose.py` — thêm bộ sinh khung theo luật cho 15s + hạ ưu tiên `--recent` theo shot.
- `scripts/check_script.py` — đọc dòng `- Kiểu cảnh: ...` do compose in và bắt lỗi luật thứ tự / số lượng.
- `assets/pools.json` — thêm `frame_mode_15`, khối cấu hình `rules_15`, bảng `shot_clusters`. **Không sửa** `templates`, `templates_note`, `shots` (trừ việc có thể thêm trường `cluster` — xem dưới), `lines`, `lines_fill`, trọng số có sẵn.
- `assets/selection.json` — thêm núm `recent_penalty_shots`.
- `SKILL.md`, `references/format.md` — cập nhật vài dòng (lệnh compose, dòng cần giữ nguyên, khung 15s theo luật).
- `docs/retailer-v2-variation/parts/02-cach-chon-canh-va-claim.md` — mô tả núm mới.
- `source/apps/agent-service/src/script-meta.test.ts` — sửa test `--recent` cho khớp ngữ nghĩa hạ ưu tiên mềm; thêm test bất biến cho chế độ luật.

**Không được sửa:** mọi file khác ngoài phạm vi (kể cả `contracts/`, code app trừ test nêu trên, `facts.json`, `types.json`, `references/vo.md`, skill khác, `backup-atelixx-growgold-retailer-v2`, `CLAUDE.md`, `.gitignore`, `env/`, `temp/`). Không commit, không chạy docker, không restart/rebuild service nào (chỉ sửa file + chạy python/vitest cục bộ). Chạy python bằng `python -X utf8 -I -B`. Không chạy các task QA của user (T-050/051/052).

## 1. Bộ sinh khung 15s theo luật (chế độ mặc định mới)

Bảng caps (mỗi video 15s, tổng 6–7 nhát; có `--note-line` thì +1 nhát note, tối đa 8 — vẫn trong `shot_range 6–8` của `types.json`):

| Kind | Số nhát | Ghi chú |
|---|---|---|
| `claim_point` | **1–2, bắt buộc** | ~70% video 1 nhát, ~30% 2 nhát; 2 nhát thì **không kề nhau** và **khác cụm cử chỉ** |
| mở đầu | đúng 1: `open` **hoặc** `kid_open` | luôn nhát đầu tiên |
| `sell` | ≤ 1 | |
| `point_pack` | ≤ 1 | `point_pack + packshot ≥ 1` bắt buộc (chỗ câu claim2 + luật packshot của check_script) |
| `packshot` | ≤ 1 | `sell + point_pack + packshot ≤ 2` (≤ 3 khi video không có `pay`) |
| `pay` | ≤ 1 | |
| `cta` | ≤ 1 | |
| `drink` | ≤ 1 | chỉ khi video **không** có nhát bé trong tiệm (xem luật gia đình bé) |
| `kid_moment` | ≤ 1 | |

Tỷ lệ bốc (đặt trong `pools.json > rules_15`, sửa được không cần build):

- `cta_prob: 0.5` — video có nhát CTA.
- `pay_prob: 0.5`; `pay_given_cta: 0.8` (tức ~80% video có CTA cũng có tính tiền; phần `pay` còn lại rơi vào video không CTA). Không `pay` → không `cta`.
- `drink_prob: 0.2` — chỉ khi không có `kid_open`/`kid_moment`.
- `kid_open_prob: 0.25` — mở đầu bằng bé; khi mở đầu bằng bé: `kid_moment_prob: 0.3`, và **cấm `drink`** (một video chỉ thuộc một "gia đình bé": bé ở tiệm **hoặc** bé uống ở ngoài, không lẫn).

### Luật thứ tự (cứng)

1. Nhát đầu là `open` hoặc `kid_open`; nhát đầu phải thấy sản phẩm (`first_shot_product`) và **không** được là `claim_point` / `pay` / `cta` / `drink`.
2. `cta` (nếu có) luôn nhát cuối; mỗi shot `cta` đều có túi → **phải có `pay` trước nó**; sau `pay` chỉ còn `cta`.
3. Không `cta` → kết thúc bằng sản phẩm đứng trên quầy, chừa 1/5 dưới khung (nhát cuối là `packshot`/`point_pack`), và phải còn **một nhát trước đó** thỏa luật packshot của `check_script.py` (sản phẩm đứng trên quầy ≥ 2s — `point_pack`/`packshot` trước nhát cuối, hoặc `claim_point` kiểu đứng-quầy ≥ 2s; các `cp_*` kiểu "nâng lên" không tính).
4. Khi có deal mà không có note-line: nhát ngay trước `cta` **không** được mang slot claim (đặt `pay` ở đó; nếu không có `pay` thì nhát đó là nhát `+`/hero không claim2 — đặt `claim2` lên hero **sớm hơn**).
5. Slot `claim2` nằm trên nhát `point_pack` hoặc `packshot` (như khung cũ). Không có hero nào → không có claim2, nhưng vì `point_pack + packshot ≥ 1` bắt buộc nên luôn có chỗ.
6. Nhát `note` (khi `--note-line`): nhát ngay trước `cta`, **ưu tiên nhát `pay`** (đúng mẫu khung cũ: `pay, note`); nhát đó không được là claim/claim2/hook.
7. Giữ nguyên mọi cơ chế sẵn có của `compose()`: nhảy cắt (moved/new), `used` (không lặp shot), tag `kind` của sell không lặp, `--faceless` (nf), `--must`, `--avoid`, `needs_aisle` (chỉ bốc `kid_aisle` khi `--aisle`), `hero_ok`.

### Luật chống lặp trong 1 video

- **Mỗi cụm cử chỉ tối đa 1 shot** (bảng cụm ở §3), ngoại lệ: cụm `bag` (chuỗi `pay` → `cta` là một hành động liền, được phép); các shot `drink_*` mỗi id một cụm riêng (vì ≤ 1 nhát drink nên vô hình dụng nhưng ghi rõ cho đủ).
- Không hai nhát **kề nhau** cùng là close-up sản phẩm (Cỡ cảnh `MCU` mà kind thuộc {`sell`, `claim_point`, `point_pack`, `packshot`}).
- Kể cả khi các luật trên cho phép, ưu tiên mạch cảnh đa dạng (mở → tư vấn/claim → sản phẩm → tính tiền → chốt).

## 2. Nhớ theo khách: shot đã xem bị HẠ ƯU TIÊN (luật mới của user, 28/12)

- Hiện trạng: `--recent` với `recent_penalty: 0` = **cấm hẳn** shot/claim/câu đã dùng khi còn lựa chọn khác.
- Yêu cầu mới: shot mà khách đó đã gen ở video trước **không bị cấm nữa mà bị hạ trọng số** — mỗi lần đã xem, trọng số nhân với `p` (`0 < p < 1`); càng xem lại nhiều lần càng khó dính lại, nhưng không bao giờ = 0.
- Cài đặt: núm mới `recent_penalty_shots` trong `assets/selection.json` (mặc định **0.3**, chú thích `_recent_penalty_shots` theo đúng văn phong file). Sửa hàm `pick()` trong `compose.py` nhận penalty theo từng lời gọi: shot dùng `recent_penalty_shots`, claim/câu/template **giữ nguyên cơ chế cũ (0 = né hẳn khi còn lựa chọn khác)** — không làm lặp lại câu chữ mà T-943 đã sửa.
- `pick()` đã có sẵn nhánh `penalty > 0` (nhân `p^min(c,8)`); chỉ cần truyền đúng penalty cho shot. Lưu ý tương tác với bộ lọc "ít dùng nhất trong lượt" (`USAGE`): giữ nguyên.
- Ở chế độ luật, `META.template` không còn là "A/B/C/K" mà là **mã hình mạch cảnh** theo thứ tự kind, ví dụ `R.o-s-c-P-y-t` (ký tự: o=open, k=kid_open, s=sell, c=claim_point, p=point_pack, P=packshot, y=pay, t=cta, d=drink, m=kid_moment; ≤ 32 ký tự, khớp regex `^[A-Za-z0-9_.:-]{0,32}$` của `ScriptMetaSchema`). Nhờ vậy `--recent` cũng tự né lặp mạch cảnh theo cơ chế template hiện có (giữ nguyên hành vi "né hẳn" cho template/mạch).
- Khi `--recent` vắng (khách mới / debug): không có gì bị hạ, mọi thứ chia đều như thường.

## 3. Bảng cụm cử chỉ → `pools.json > shot_clusters`

Thêm map `{shot_id: cluster}` (hoặc trường `cluster` trên từng shot — chọn 1 kiểu, đừng cả hai). PM đã soạn từ phân tích 67 shot; **đối chiếu lại với cột `action` thật trong pools.json và chỉnh trong phạm vi nhóm nếu mô tả thực tế khác**:

- `nap_giu_nhe` (đầu ngón tay giữ nhẹ trên nắp): open_enter, pp_tap, pp_square, ps_counter_rush, ps_glass_glow, ps_slow_push
- `da_giu_canh` (tay giữ cạnh/bề mặt lốc): sell_touch, ps_counter_flat, ps_soft_light, ps_hand_left
- `xoay_loc` (xoay nhẹ lốc): open_restock, open_register, kid_turn_pack, sell_turn, pp_turn, ps_wide_counter
- `long_do` (lòng bàn tay đỡ đáy, nâng lên): open_greet, open_lift, sell_pick, pp_offer
- `hai_dau` (mỗi tay giữ một đầu lốc): open_ready, sell_show, pp_present, kid_hold_leg
- `doc_hop` (cầm đọc mặt hộp): sell_read, pp_mom_read
- `chi20_tren_quay` (ngón trỏ chạm 20%, lốc đứng trên quầy): cp_counter_20, cp_lean_20, cp_slide_20, cp_tap_20
- `nang_chi20` (đỡ đáy nâng/nghiêng lốc rồi chỉ 20%): cp_palm_20, cp_raise_20, cp_tilt_20
- `me_cam` (mẹ cầm lốc, nhân viên chỉ): cp_mom_hold_20
- `keo_truot` (đẩy trượt lốc trên mặt quầy): pp_slide
- `bag` (túi bóng: thả lốc vào túi / đưa túi qua quầy): pay_register, pay_total, pay_ring, pay_receipt, pay_bill_give, pay_bag_in, cta_handover, cta_counter_nod, cta_bag_out, cta_slide_over, cta_bag_ready, cta_palm_up, cta_stand_low, cta_reach, cta_over_shoulder
- `drink` (bé uống / đưa hộp ở ngoài): mỗi `drink_*` một cụm riêng (drink_blocks, drink_bike, drink_ball, drink_garden, drink_draw, drink_slide, drink_grocery, drink_story, drink_hopscotch, drink_after_play, drink_give_mom, drink_hug)
- `be_tiem` (bé trong tiệm): kid_hand_carton, kid_aisle; riêng `kid_wide_counter` → cụm `quan_rong`

Ràng buộc: mọi id phải có thật trong `pools.json > shots` (đủ 67 id, không sót, không thừa); tên cụm dùng dạng không dấu như trên.

## 4. Công tắc quay về khung cũ

- `pools.json > "frame_mode_15": "rules"` (mặc định mới) | `"legacy"`.
- Cờ CLI `--legacy-frames` ép một lượt chạy dùng khung cũ (khôi phục hành vi y như trước khi có task này, gồm `templates_note`, trọng số khung, `drink_or_not`).
- `--template A|B|C|K` ở chế độ luật: compose **đúng khung cũ đó** (lối thoát all-manual); ở 20s cứ như cũ.
- Ở chế độ legacy: mọi thứ phải chạy y hệt hiện tại (cùng seed → cùng kết quả như bản trước task này).

## 5. Kết nối với phần còn lại (rất quan trọng)

- Bộ sinh chỉ thay bước "chọn hàng khung": xuất ra danh sách dòng `[kind, slot, secs]` rồi gọi lại **nguyên** hàm `compose(rnd, rows, a, must, avoid)` hiện có để bốc shot thật (kèm bộ lọc cụm/MCU — có thể thêm tham số tùy chọn vào `compose()`). Mọi cơ chế sau đó (slot hook/claim/claim2/note/deal/season/cta/+, `fill_up`, `fit`, `join_claims`, `add_links`, `spread`, `has_packshot`, META) **không đổi logic**.
- Tương tác đã tính sẵn: `season` vẫn chèn vào nhát `+` ngay sau hook như cũ; `drink_or_not` chỉ chạy ở legacy (chế độ luật tự xử `drink_prob`); `hero_ok` thoả vì `claim_point` luôn có và không đứng cuối.
- `check_script.py` mới:
  - Đọc dòng header `- Kiểu cảnh: open → sell → ...` (compose in ở chế độ luật). Có dòng này → kiểm: mở đầu đúng loại, `cta` cuối (nếu có), `claim_point` 1–2, caps §1, không `drink` + bé-tiệm lẫn, `point_pack+packshot ≥ 1`. Vi phạm = **ERROR**. Không có dòng (script legacy / viết tay) → không kiểm mới (WARN một dòng nhắc là đủ).
  - Compose in dòng này ở đầu khối biến thể (sau dòng `- Claim: ...`); `SKILL.md` ghi rõ agent **phải giữ nguyên dòng này**.
- `script-meta.test.ts`:
  - Test `--recent` cũ đòi "không dính shot nào" → đổi thành so sánh thống kê có seed cố định: tỷ lệ shot trùng với `--recent` phải **thấp hơn rõ rệt** so với không có (ví dụ < 1/2, chạy bộ seed cố định để tất định).
  - Thêm test chế độ luật: compose ~10 seed, assert bất biến §1 (mở đầu, cta cuối, caps, 6–8 nhát, có hero, VO trong ngân sách khi chạy kịp) + `META.template` bắt đầu bằng `R.`.

## 6. Kiểm chứng bắt buộc trước khi báo done

Chạy `python -X utf8 -I -B scripts/compose.py ...` bằng script vứt được (đặt ở `temp/` ngoài repo nếu cần, không commit):

1. Ma trận 200 seed: `{--note-line có/không} × {--deal có/không} × {--recent có/không (nạp 5 META mẫu)} × {--faceless, --aisle}` → **0 vi phạm luật §1/§2** (tự viết bộ assert đọc META + bảng in ra).
2. Đếm và báo: số mạch cảnh khác nhau, tỷ lệ mạch phổ biến nhất, tỷ lệ video lặp cụm cử chỉ (so với mốc ~62–66% trước đây), phân bố số nhát (6/7/8), phân bố claim_point 1 vs 2, tỷ lệ có cta / pay / drink / kid.
3. 10 bản ngẫu nhiên đưa qua `check_script.py` → 0 ERROR (WARN claim ghi nhận).
4. Legacy: 30 seed chạy trước/sau patch cùng cờ → kết quả bảng **giống hệt** (không đổi hành vi cũ).
5. `pnpm` test agent-service (script-meta) pass — xem lệnh đúng trong `package.json` của app.
6. Không đụng 20s: vài seed 20s (có/không note-line) ra như cũ.

## Definition of Done

- [x] Chế độ luật là mặc định cho 15s; legacy còn nguyên qua `frame_mode_15` / `--legacy-frames`; legacy cho kết quả giống hệt trước patch.
- [x] Đúng toàn bộ caps + luật thứ tự + chống lặp §1, xác nhận bằng ma trận 200 seed, 0 vi phạm.
- [x] `claim_point` luôn có (1–2), `point_pack + packshot ≥ 1`, VO vẫn đủ 2 claim khác nhau (client rule) và trong ngân sách âm tiết.
- [x] `recent_penalty_shots` hoạt động: shot đã xem giảm tỷ lệ dính lại rõ rệt nhưng vẫn có thể dính; claim/câu giữ cơ chế cũ; test `--recent` cập nhật pass.
- [x] `check_script.py` bắt ERROR khi dòng `Kiểu cảnh` vi phạm luật; script không có dòng thì không vỡ.
- [x] `META.template` = mã `R.*` ở chế độ luật; `script-meta.ts` không cần sửa (regex đã chứa), test pass.
- [x] SKILL.md / format.md / docs núm cấu hình cập nhật; pools.json vẫn là JSON hợp lệ.
- [x] Báo cáo số liệu mục §6 kèm kết luận ngắn.

## Log

- 2026-12-28 (PM): tạo task theo phương án đã duyệt; bổ sung luật mới: shot khách đã xem bị hạ ưu tiên mềm (`recent_penalty_shots`), claim/câu giữ né hẳn.

- 2026-12-28 (subagent): 15s mặc định theo luật; giữ khung cũ và 20s. Đối chiếu đủ 67 id: `sell_listen` đỡ đáy, `sell_pick` đẩy trượt, `sell_explain` giữ cạnh. Mẫu: `- Kiểu cảnh: open → sell → claim_point → packshot → pay → cta` (`R.o-s-c-P-y-t`).
- Seed 1–200, ngày 2026-12-23, giọng 1,3×; đảo 5 cờ note / deal “giảm 10%” / recent (5 META) / faceless / aisle: **0 vi phạm**, 80 mạch, mạch nhiều nhất 15/200 (7,5%), 199 chuỗi id. Lặp cụm ngoài chuỗi túi: 0/200 (legacy 20/30 = 66,7%). 6/7/8 nhát: 175/25/0. Một/hai `claim_point`: 127/73; đủ hai claim, lời 76–85 âm tiết. Có bé trong tiệm 52/200 (26%), có thêm nhát bé 13/52; uống ngoài 46/200 (23%). CTA và pay cùng 101/200 (50,5%): luật túi bắt buộc trả tiền, không thể đồng thời đạt 80% pay trong CTA. Không trả tiền, không nhát bé giữa thì cần 2 nhát chỉ khiên mới đủ 6.
- `--recent`: trùng id cảnh 306/610 (50,2%) không nhớ → 182/615 (29,6%) có nhớ; thử lại cùng seed 1–12 với một META/khách: 72 → 10. Không lặp mã mạch gần đây. `check_script.py`: 10 mẫu ngẫu nhiên, sau đó cả 200 bản (điền chỗ trống note bằng lời thử theo trần, giữ deal), 0 ERROR, 19 WARN về thời điểm nhắc tên và cách nói claim. Bỏ header chỉ WARN; sửa sai thứ tự, lẫn bé, claim kề nhau đều ERROR.
- So trọn stdout trước/sau patch: legacy 15s 30/30 và 20s 6/6 giống hệt, cả có/không note. Test ép A/B/C/K đúng mã. Thêm 100 seed giọng 1×: không mất note hay claim, không vượt ngân sách. 96/96 bản note ma trận chính giữ ô áp chót, kể cả khi gộp claim; nếu rút lời làm mất claim 2 thì chọn lại ở chế độ luật. `pnpm test src/script-meta.test.ts` 17/17, `pnpm typecheck` pass tại agent-service. Chưa chạy video thật; chờ review.
- 2026-12-28 (PM, user yêu cầu): xóa shot `cp_raise_20` (nâng lốc ngang ngực, áp cả 15s và 20s). Luật 15s mới: mẹ tương tác ≤ `max_mom_touch` = 1 shot + shot cta trao túi (`pools.json > mom_touch_ids`; thêm shot mới có mẹ thì thêm id vào đây); `check_script.py` ERROR khi vượt. 200 seed (note / deal / faceless / aisle): 0 fail, 0 vượt, 200 chuỗi khác nhau, 0 ERROR; `script-meta` 17/17.
