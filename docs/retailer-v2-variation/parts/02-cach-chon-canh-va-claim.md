# 02 · Cách máy chọn cảnh, claim và câu mùa vụ (Retailer V2)

> Dành cho anh Thiện. Đây là phần "máy chọn kịch bản" (`scripts/compose.py`) trong skill Retailer V2. Số liệu đo trên 300 lần chạy mỗi loại (video 15s và 20s, ngày 23/12/2026, dữ liệu cảnh/claim/mùa vụ hiện tại). Nội dung cảnh và câu do agent nội dung phụ trách; phần này chỉ nói về **cách chọn**.

## Khung 15 giây theo luật (T-946)

- Chỉnh `assets/pools.json`: `frame_mode_15: "rules"` (mặc định), đổi thành `"legacy"` để dùng lại khung cố định. `--legacy-frames` chỉ đổi một lần chạy, `--template A|B|C|K` chọn thẳng khung cũ. Video 20 giây giữ cách cũ. Các số đo trước T-946 dưới đây là dữ liệu lịch sử.
- `rules_15`: `cta_prob` và `pay_prob` cùng 0,5; `pay_given_cta` 0,8 là tỉ lệ đề xuất trước lọc. Vì cả 9 cảnh CTA đều có túi và sau thanh toán không thể quay lại lốc trên quầy, chỉ giữ hai trường hợp hợp lệ: có cả hai hoặc không có cả hai. Mặc định mỗi trường hợp khoảng 50%. Không có cảnh CTA vẫn có **lời chốt** trên cảnh sản phẩm cuối.
- `kid_open_prob` 0,25; nếu mở bằng bé thì `kid_moment_prob` 0,3. `drink_prob` 0,2 tính trên tổng video, chỉ chọn khi không có bé trong tiệm. `second_claim_point_prob` nhắm 0,3 cho hai cảnh chỉ khiên; không tính theo số câu claim. Khi không tính tiền và không có cảnh bé ở giữa, cần hai cảnh chỉ khiên mới đủ 6 nhát. **Luật cứng ưu tiên hơn tỉ lệ**.
- `shot_clusters`: mỗi id thuộc một nhóm cử chỉ. Trong một video không lặp nhóm (ngoại lệ chuỗi bỏ vào túi → trao túi), không liền hai cảnh cận sản phẩm. Mỗi biến thể in `- Kiểu cảnh: …`; giữ nguyên để máy kiểm.
- `assets/selection.json › recent_penalty_shots` = **0,3**: mỗi lần khách đã xem cảnh, nhân trọng số với 0,3 (hai lần còn 0,09; tính tối đa 8 lần). Đây là trọng số tương đối, không phải xác suất 30%. Không có `--recent` thì không giảm. Claim, câu và mã mạch `R.…` vẫn theo `recent_penalty` = 0, né hẳn khi còn lựa chọn. 20 giây và khung cũ giữ cơ chế trước T-946.

## Tóm tắt

- Trước đây máy **chọn lệch**: claim `citrat_20` chiếm 52% số video, vài cảnh chiếm 34-42% trong loại của nó (ví dụ cảnh packshot `ps_shelf_soft` 42%). Giờ không claim nào quá 24% và **không cảnh nào quá 18%** trong cùng loại.
- Mọi lựa chọn giờ là "xúc xắc có trọng số" và anh chỉnh được bằng một file nhỏ `assets/selection.json`, **không cần deploy code**: tỉ lệ từng claim, tỉ lệ nhóm canxi, trọng số từng cảnh, tỉ lệ câu mùa vụ.
- Câu mùa vụ trước đây **video 15s không bao giờ có** (mẫu 15s không có chỗ cho nó), còn video 20s thì **lúc nào cũng có**. Giờ cả hai theo tỉ lệ anh đặt (đang là 15s ≈ 37%, 20s ≈ 53% khi hôm nay có sự kiện).
- Các luật cứng không đổi và không nằm trong file chỉnh: không lặp hành động, mỗi nhát đổi thiết lập (không "nhảy cắt"), packshot trước CTA, luật claim TikTok, vừa 15s/20s.
- Đã chuẩn bị sẵn tính năng **"nhớ gần đây theo khách"** (tránh lặp lại cảnh, claim, câu đã dùng cho cùng một khách). **Chưa bật ở hệ thống**, chỉ mới là phần chuẩn bị trong máy chọn.

## Trước / Sau

### Claim chính (câu claim dài ở giữa video)

Tỉ lệ mỗi claim là claim chính của video:

| Claim | 15s trước | 15s sau | 20s trước | 20s sau |
|---|---|---|---|---|
| `citrat_20` (Canxi Citrat dễ hấp thu) | **52%** | 24% | **44%** | 20% |
| `d3_k2` (D3, K2 dẫn đường cho canxi) | 9% | 18% | 13% | 14% |
| `calcium_amount` (292 mg canxi mỗi hộp) | 11% | 16% | 12% | 24% |
| `tryptophan_learning` (tiếp thu, ghi nhớ) | 14% | 16% | 8% | 11% |
| `dha_tryptophan` (DHA, Tryptophan) | 8% | 14% | 14% | 17% |
| `brain_four` (Cholin, Taurin) | 7% | 12% | 9% | 14% |

Ghi chú: `calcium_amount` là câu dài nên khi video bị chật giờ máy đôi khi đổi sang claim ngắn hơn; vì vậy tỉ lệ thật hơi lệch so với tỉ lệ danh nghĩa (nhóm canxi chia đều thì mỗi claim ≈ 18%). Mẫu 300 lần nên mỗi con số sai lệch khoảng ±2,5%.

Claim thứ hai (câu ngắn ở nhát giữa-cuối), 15s:

| Claim 2 | Trước | Sau |
|---|---|---|
| `dha_tryptophan` | 39% | 34% |
| `brain_four` | 27% | 17% |
| `citrat_20` | 15% | 17% |
| `d3_k2` | 7% | 15% |
| `calcium_amount` | 11% | 14% |
| `protein` | 2% | 3% |

`dha_tryptophan` vẫn cao nhất vì nó "hợp" với nhiều claim chính nhất (máy không cho claim 2 nói trùng thành phần với claim 1). Đã hạ trọng số của nó còn 0,6; anh có thể chỉnh tiếp.

### Cảnh theo loại (video 15s)

Mỗi dòng là tỉ lệ cảnh được chọn trong loại của nó. Loại có 7-8 cảnh, chia đều lý tưởng ≈ 13%.

| Loại | Cảnh | Trước | Sau |
|---|---|---|---|
| open | `open_rush` | 17% | 17% |
|  | `open_register` | 14% | 14% |
|  | `open_wipe` | 14% | 14% |
|  | `open_shelf` | 13% | 13% |
|  | `open_lift` | 12% | 12% |
|  | `open_greet` | 11% | 11% |
|  | `open_restock` | 11% | 11% |
|  | `open_enter` | 9% | 9% |
| sell | `sell_touch` | 19% | 13% |
|  | `sell_pick` | 17% | 12% |
|  | `sell_read` | 17% | 11% |
|  | `sell_show` | 12% | 18% |
|  | `sell_explain` | 10% | 13% |
|  | `sell_listen` | 9% | 11% |
|  | `sell_bag` | 9% | 13% |
|  | `sell_fetch` | 7% | 10% |
| claim_point | `cp_lean_20` | **34%** | 16% |
|  | `cp_raise_20` | **33%** | 13% |
|  | `cp_counter_20` | 7% | 14% |
|  | `cp_tap_20` | 7% | 13% |
|  | `cp_mom_hold_20` | 7% | 15% |
|  | `cp_slide_20` | 7% | 16% |
|  | `cp_palm_20` | 4% | 14% |
| drink | `drink_desk` | 16% | 17% |
|  | `drink_kitchen` | 14% | 12% |
|  | `drink_sofa` | 13% | 12% |
|  | `drink_after_play` | 13% | 13% |
|  | `drink_schoolbag` | 12% | 13% |
|  | `drink_car` | 11% | 10% |
|  | `drink_door` | 11% | 11% |
|  | `drink_park` | 10% | 12% |
| point_pack | `pp_tap` | 18% | 8% |
|  | `pp_square` | 17% | 13% |
|  | `pp_palm_open` | 15% | 16% |
|  | `pp_pat` | 14% | 17% |
|  | `pp_present` | 14% | 16% |
|  | `pp_slide` | 12% | 18% |
|  | `pp_offer` | 10% | 13% |
| pay | `pay_qr` | 26% | 15% |
|  | `pay_scan` | 23% | 14% |
|  | `pay_receipt` | 23% | 13% |
|  | `pay_cash` | 7% | 12% |
|  | `pay_card` | 7% | 12% |
|  | `pay_total` | 5% | 13% |
|  | `pay_handbag` | 5% | 12% |
|  | `pay_register` | 4% | 10% |
| packshot | `ps_shelf_soft` | **42%** | 17% |
|  | `ps_wide_counter` | **27%** | 15% |
|  | `ps_glass_glow` | 8% | 7% |
|  | `ps_counter_rush` | 7% | 16% |
|  | `ps_slow_push` | 6% | 18% |
|  | `ps_hand_left` | 6% | 14% |
|  | `ps_counter_flat` | 5% | 15% |
| cta | `cta_palm_up` | **34%** | 15% |
|  | `cta_slide_over` | 11% | 13% |
|  | `cta_aisle_reach` | 10% | 11% |
|  | `cta_handover` | 10% | 14% |
|  | `cta_bag_out` | 10% | 14% |
|  | `cta_counter_nod` | 9% | 11% |
|  | `cta_stand_low` | 8% | 13% |
|  | `cta_bag_ready` | 8% | 9% |

Cảnh cao nhất trong mỗi loại (đây là con số cần nhìn: mục tiêu không quá ~25%):

| Loại | Số cảnh | 15s trước | 15s sau | 20s trước | 20s sau |
|---|---|---|---|---|---|
| open | 8 | 17% | 17% | 17% | 17% |
| sell | 8 | 19% | 18% | 15% | 14% |
| claim_point | 7 | 34% | 16% | 19% | 17% |
| drink | 8 | 16% | 17% | 14% | 15% |
| point_pack | 7 | 18% | 18% | 25% | 18% |
| pay | 8 | 26% | 15% | 19% | 14% |
| packshot | 7 | 42% | 18% | 18% | 18% |
| cta | 8 | 34% | 15% | 26% | 15% |

### Mức đa dạng, câu mùa vụ, tốc độ

| Chỉ số | Trước | Sau |
|---|---|---|
| Số "chuỗi cảnh" khác nhau trong 300 lần (dữ liệu hiện tại) | 300 | 300 |
| Số chuỗi khác nhau trong 300 lần, **dữ liệu cũ** (chỉ 2-3 cảnh mỗi loại) | 223 | 288 |
| Video 15s có câu mùa vụ (hôm nay có sự kiện) | 0% | 37% |
| Video 20s có câu mùa vụ | 100% | 53% |
| Video 20s có câu "proof" (vani, Hoa Kỳ...) | 35% | 35% |
| Lần "không vừa 15s" (máy bỏ cuộc) | 0 / 300 | 0 / 300 |
| Thời gian chạy trung bình một lần | 0,21 giây | 0,26 giây |

Với dữ liệu cũ (chỉ 2 cảnh claim_point) thì chênh lệch còn rõ hơn: `cp_palm_20` 84% so với `cp_counter_20` 16%, giờ là 50% / 50%.

## Vì sao trước đây `cp_palm_20` ra 84%

Không phải do cờ `hero` trong `pools.json` (cả hai cảnh đều có cờ này nên luật hero không phân biệt được). Nguyên nhân nằm ở máy chọn:

- Máy có bộ lọc "mỗi nhát phải đổi thiết lập so với nhát trước" và **đoán địa điểm của cảnh bằng cách tìm chữ trong mô tả** (`quầy`, `kệ`, `cửa hàng`...).
- Mô tả `cp_counter_20` có chữ "quầy" nên bị coi là "ở quầy", cùng chỗ với các nhát quầy liền trước, nên **hay bị loại** (đo thực tế: còn lại sau bộ lọc chỉ còn khoảng 1 trong 5 lần, trong khi `cp_palm_20` lần nào cũng còn).
- Mô tả `cp_palm_20` không có chữ nào trong danh sách, nên bị coi là "ở nơi khác", **luôn lọt qua** bộ lọc.
- Kết quả: cảnh nào mô tả "may mắn" không có từ khoá địa điểm sẽ luôn thắng. Agent nội dung đã sửa mô tả cho các cảnh mới, nhưng lỗi gốc vẫn nằm ở máy chọn.

Đã sửa trong máy chọn:

1. Mỗi cảnh có thể ghi rõ trường `place` trong `pools.json`; nếu không ghi thì lấy theo chữ trong mô tả; nếu mô tả cũng không có thì lấy **địa điểm mặc định của loại video** (Retailer = quầy `store`). Không còn chuyện "không ghi địa điểm = luôn khác chỗ".
2. Cảnh chỉ "đổi vừa đủ" (không phải nhảy cắt, nhưng không đổi hẳn chỗ/cỡ/góc) trước đây bị loại hẳn; giờ vẫn được chọn với trọng số 0,8 (so với 1 của cảnh đổi hẳn).

Các loại video khác (UGC...) không bị ảnh hưởng: địa điểm mặc định chỉ áp cho loại có khai báo trong `selection.json`.

## Máy chọn kịch bản như thế nào

Hình dung một người dựng đang chọn cho một video 15s gồm 7 nhát:

1. **Xúc xắc có trọng số.** Mỗi lựa chọn (claim nào, cảnh nào, câu nào) giống một cuộc bốc thăm. Mỗi ứng viên có một số phiếu. Mặc định ai cũng 1 phiếu nên công bằng; anh đặt `2` thì ứng viên đó có gấp đôi cơ hội, đặt `0` thì bị loại khỏi bốc thăm.
2. **Bộ lọc luật.** Trước khi bốc thăm, ứng viên vi phạm luật bị gạt ra (không lặp hành động đã dùng, cảnh phải khác chỗ/cỡ/góc với nhát trước, claim phải đúng luật TikTok và đủ thời lượng, không dùng cảnh bị `--avoid`, nếu khách ép `--must` thì cảnh đó thắng). Anh chỉnh phiếu thế nào thì luật cứng vẫn đúng.
3. **Vừa giờ.** Sau khi chọn xong, máy tính xem lời đọc có vừa 15s/20s không. Nếu chật, nó rút gọn dần theo thứ tự cố định (claim ngắn hơn, CTA ngắn nhất...) và bỏ các câu "tuỳ chọn" (câu mùa vụ, câu proof). Phần này giờ có thêm yếu tố ngẫu nhiên: mỗi câu tuỳ chọn có một xác suất được "giữ chặt" (chỉ bỏ khi không còn cách nào khác), thay vì lúc nào cũng bị bỏ đầu tiên.
4. **Nhớ gần đây** (chưa bật, xem mục dưới). Nếu biết khách vừa xem những gì, các lựa chọn đó bị gạt xuống cuối hàng; hết lựa chọn mới cho dùng lại.
5. Cùng một `--seed` thì ra đúng cùng một kịch bản. Dùng khi cần tái hiện lỗi.

## Anh Thiện chỉnh được gì

Tất cả nằm ở `source/apps/agent-service/work_space/.claude/skills/atelixx-growgold-retailer-v2/assets/selection.json`. Số lớn hơn = hay ra hơn; `0` = tắt; không ghi = 1. Thiếu cả file thì máy chạy y như trước đây.

| Núm chỉnh | Ý nghĩa | Mặc định | Tăng thì | Giảm thì | Ý kiến anh Thiện |
|---|---|---|---|---|---|
| `calcium_share` | Xác suất claim chính thuộc nhóm canxi (còn lại là nhóm dưỡng chất / não) | 0,55 | Nhiều video nói về canxi hơn | Nhiều video nói về não / dưỡng chất hơn |  |
| `claim_weights` | Trọng số từng claim **trong nhóm của nó** (bảng riêng bên dưới) | 1 cho mọi claim | Claim đó ra nhiều hơn trong nhóm | Ra ít hơn; 0 = không bao giờ ra (trừ khi khách chọn) |  |
| `hero_claim_prob` | Xác suất ép claim chính thành claim "hero" (id bắt đầu bằng `citrat`, tức `citrat_20`) | 0 (tắt) | `citrat_20` nổi hơn; trước đây là 0,5 và khiến nó chiếm 52% | Đều hơn |  |
| `claim2_weights` | Trọng số từng claim ở câu claim thứ hai | 1 (riêng `dha_tryptophan` là 0,6) | Claim đó hay làm "câu phụ" hơn | Ít hơn |  |
| `claim2_other_share` | Khi claim chính là canxi, xác suất claim thứ hai thuộc nhóm khác (não) | 0,8 | Claim 2 gần như luôn về não (đúng ý "chiều cao + não cùng nhau") | Claim 2 có thể lại là canxi |  |
| `shot_weights` | Trọng số từng cảnh theo id (21 cảnh đầu liệt kê sẵn; cảnh mới không ghi = `default_shot_weight`) | 1 cho mọi cảnh | Cảnh đó ra nhiều hơn trong loại của nó | Ít hơn; 0 = tắt cảnh |  |
| `default_shot_weight` | Trọng số cho cảnh không được liệt kê | 1 | | |  |
| `setup_soft_weight` | Cảnh chỉ "đổi vừa đủ" so với nhát trước (không nhảy cắt nhưng không đổi hẳn) được chọn với trọng số này | 0,8 | Các cảnh chia đều hơn | Ưu tiên cảnh đổi hẳn, nhưng dễ lệch về vài cảnh (0 = như cũ) |  |
| `default_place_by_type` | Cảnh không nêu địa điểm coi như ở đâu, theo loại video | `{"retailer": "store"}` | (kỹ thuật, ít khi cần chỉnh) | |  |
| `season_prob` | Xác suất **muốn** có câu mùa vụ khi hôm nay có sự kiện, theo độ dài video (`"15"`, `"20"`, `"default"`) | 15s: 0,55 · 20s: 0,5 | Câu mùa vụ xuất hiện nhiều hơn | Ít hơn; 0 = không bao giờ |  |
| `optional_keep` | Xác suất mỗi câu tuỳ chọn (`season`, `proof`) được "giữ chặt" khi video chật giờ | season 0,85 · proof 0,5 | Câu đó ít bị bỏ hơn (đổi lại các câu khác bị rút gọn hơn) | Câu đó bị bỏ sớm hơn |  |
| `recent_penalty` | Chỉ khi dùng "nhớ gần đây": 0 = bỏ hẳn cái vừa dùng nếu còn lựa chọn khác; 0,1 = vẫn có thể gặp lại nhưng chỉ còn 10% cơ hội | 0 | | |  |

Bảng tỉ lệ từng claim. **Anh điền cột cuối** là tỉ lệ anh muốn (tổng 100%); đội dev sẽ quy ra số phiếu:

| Claim | Nhóm | Phiếu hiện tại | Tỉ lệ hiện tại (15s) | Tỉ lệ anh Thiện muốn |
|---|---|---|---|---|
| `citrat_20` | canxi | 1 | 24% |  |
| `d3_k2` | canxi | 1 | 18% |  |
| `calcium_amount` | canxi | 1 | 16% |  |
| `tryptophan_learning` | dưỡng chất / não | 1 | 16% |  |
| `dha_tryptophan` | dưỡng chất / não | 1 | 14% |  |
| `brain_four` | dưỡng chất / não | 1 | 12% |  |

Cách quy đổi nhanh: tỉ lệ một claim ≈ `calcium_share` (hoặc 1 trừ nó, nếu claim thuộc nhóm não) chia theo phiếu trong nhóm. Ví dụ muốn `citrat_20` = 30% thì tăng phiếu `citrat_20` và/hoặc tăng `calcium_share`; đội dev sẽ đo lại sau mỗi lần chỉnh.

## Tính năng "nhớ gần đây" (đã chuẩn bị, chưa bật)

- Mục đích: cùng một khách làm nhiều video liên tiếp thì không thấy lặp lại cảnh, claim, câu đọc vừa dùng.
- Cách hoạt động: mỗi lần máy chọn xong, nó in thêm **một dòng cuối** `META: {...}` ghi lại video đó dùng những cảnh nào, claim nào, câu nào (mỗi câu có mã ngắn 8 ký tự). Nếu hệ thống lưu vài dòng META gần nhất của khách rồi đưa lại cho máy qua tuỳ chọn `--recent`, máy sẽ tránh những thứ đó khi còn lựa chọn khác. Nhóm nào đã dùng hết (ví dụ chỉ có 2 cảnh và cả 2 vừa dùng) thì tự cho dùng lại, không báo lỗi.
- Đo thử (30 khách giả, mỗi khách nhớ 3 video gần nhất, video 15s):

| Tỉ lệ lặp lại thứ đã xem | Không nhớ | Có nhớ |
|---|---|---|
| Cảnh | 28% | 0% |
| Câu đọc (hook, CTA, mùa vụ...) | 30% | 0% |
| Claim (chỉ có 6 claim nên 3 video đã "ăn" gần hết) | 68% | 27% |

- Hiện **hệ thống chưa lưu và chưa truyền** phần nhớ này; khách bình thường không bị ảnh hưởng gì. Việc nối vào hệ thống (lưu META theo khách, truyền `--recent`) làm ở một task riêng.

## Cần anh Thiện quyết định

1. **Tỉ lệ từng claim muốn là bao nhiêu** (bảng ở trên). Đặc biệt: nhóm canxi nên chiếm bao nhiêu % (đang 55%); `citrat_20` có cần là "claim chủ lực" nổi bật hơn các claim khác không (đang đối xử như nhau).
2. **Cảnh chỉ vào khiên "20%" canxi mà claim lại là não/DHA có chấp nhận không?** Mọi cảnh `claim_point` đều chỉ ngón tay vào khiên 20% canxi, nhưng giờ khoảng 45% video có claim chính là nhóm não. Nếu không chấp nhận được, cần thêm cảnh claim_point "không chỉ khiên canxi" cho video claim não, hoặc đẩy `calcium_share` lên.
3. **Tỉ lệ câu mùa vụ mong muốn**: video 15s ___% (đang ≈ 37%), video 20s ___% (đang ≈ 53%), câu `proof` ở video 20s ___% (đang ≈ 35%). Lưu ý video 15s chỉ vừa giờ khi câu mùa vụ ngắn: trong lịch hiện tại phần lớn câu dài 9-10 âm tiết, chỉ 5 câu dài 7 âm tiết; có thêm câu mùa vụ ≤ 6 âm tiết thì tỉ lệ ở 15s dễ đạt cao hơn mà không phải rút gọn claim.
4. **Có muốn bật "nhớ gần đây" không** và nhớ mấy video gần nhất mỗi khách (đề xuất 3).
5. **Claim `calcium_amount` (câu dài)**: ở video 15s chật giờ máy đôi khi đổi sang claim ngắn, nên tỉ lệ thật thấp hơn danh nghĩa. Có cần câu ngắn hơn cho claim này không, hay chấp nhận?

## Phụ lục kỹ thuật (cho dev)

- Code: `scripts/compose.py` (đọc `assets/selection.json`; thiếu file thì y như bản cũ, đã kiểm: 240 + 120 ca so với bản cũ cho kết quả y hệt).
- Chạy thử: `python -X utf8 -I scripts/compose.py --duration 15 --seed 7 --date 2026-12-23`; thêm `--recent '<json>'` (hoặc `@tên_file_trong_thư_mục_tạm_của_hệ_điều_hành`) để thử nhớ gần đây. Dòng cuối của mỗi biến thể là `META: {...}`; khi lưu bảng kịch bản ra file `script.md` nên bỏ dòng này (nhưng để nguyên cũng không làm hỏng `check_script.py` / `vo_segments.py`).
- Cách đo: script tạm ngoài repo chạy 300 seed, đếm claim và cảnh trong `chuỗi` / dòng `Claim:`, so bản cũ (bản sao `compose.py` gốc) với bản mới trên cùng dữ liệu. Xem task `tasks/T-930-retailer-v2-selection-weights-and-recent.md`.

## Nhớ gần đây theo khách (đã bật, T-934)

- **Nhớ gì:** với mỗi khách đăng nhập, hệ thống nhớ **video gần nhất** họ đã làm bằng template Retailer V2: dùng cảnh nào, claim nào, câu đọc nào. Chỉ nhớ **mã** (id cảnh, id claim, mã băm 8 ký tự của câu), **không lưu chữ lời thoại** hay thông tin khác. Mỗi khách nhớ riêng, không lẫn giữa người này với người kia.
- **Dùng để làm gì:** lần làm video kế tiếp của cùng khách, máy chọn (`compose.py`) được đưa danh sách đó qua `--recent` và tránh những thứ vừa dùng khi còn lựa chọn khác. Nhóm nào đã dùng hết (ví dụ chỉ có 7 claim mà khách đã làm 5 video, hay cả 8 cảnh mở đầu đều vừa dùng) thì tự cho dùng lại, không báo lỗi: đó là cách "hết vòng thì làm lại vòng mới".
- **Nhớ bao lâu / bao nhiêu:** mặc định nhớ **5 video gần nhất** của mỗi khách và **quên sau 7 ngày** (video cũ hơn 7 ngày không còn được tính). Dữ liệu nhớ tự xoá hẳn sau 90 ngày.
- **Khi nào mới nhớ:** chỉ khi video **thật sự được nhận** để tạo. Chạy thử của admin, video lỗi trước khi được nhận, hay khách chưa đăng nhập thì không nhớ gì.
- **Chỉnh / tắt (không cần sửa code, chỉ đổi biến môi trường của api rồi khởi động lại api):**

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SCRIPT_MEMORY_SIZE` | `5` | số video gần nhất được tránh lặp. `0` = **tắt hẳn** (không đọc, không ghi) |
| `SCRIPT_MEMORY_TTL_DAYS` | `7` | quên sau bao nhiêu ngày (1 đến 90) |

- **Lưu ý khi đọc kết quả:** câu mềm (hook, mùa vụ, proof, CTA) mà agent viết lại ở Bước 2b vẫn được tính theo **câu gốc máy chọn**, không phải câu agent viết lại; phần chắc chắn nhất là **cảnh** và **claim**. Claim chỉ có 7 nên với 5 video thì claim lặp lại sớm là bình thường; từ T-946 cảnh 15s theo luật có thể lặp với trọng số thấp hơn.
- Kỹ thuật cho dev: xem `tasks/T-934-per-customer-script-memory.md`.
