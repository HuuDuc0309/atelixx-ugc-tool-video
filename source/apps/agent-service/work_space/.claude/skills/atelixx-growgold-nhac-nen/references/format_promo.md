# Promo: gift / voucher oneshot (template 05)

Two branches, chosen by the promo the client gives: **A · gift** (`--gift`, or no promo given → a random gift) and **B · voucher at the store** (`--deal`, no gift).

## A · Gift: what it is
**One continuous 12-second shot** (no cut) around **the child's gift**: the child gets the gift and uses it, and the milk is there the whole time: either **the child drinks a single carton** while using the gift, or **the intact lốc 4 stands next to the gift**. A shop voice (off screen) announces the gift and closes on the cart.

| Spec | Value |
|---|---|
| Duration | 12s, one shot (also 10s / 15s) |
| Ratio | 9:16 |
| Platform | tiktok (default) |
| Voice | the shop, off screen ("shop em … các mẹ") |
| People | the child (clearly kindergarten age) · mom only as a hand or off frame |
| Gift | **the gift the client gives** (name + reference image), never swapped. **No gift and no voucher given → the composer picks a random gift** from the ready scenarios (balo, xe chòi chân, bộ xếp hình, bút sáp màu) and marks it "khách xác nhận". The condition ("khi mua …") only comes from the client. |
| Product format | `4pack` = lốc 4 stands beside the gift, nobody drinks from it · `single` = the child drinks one carton. A lốc in the references → `4pack` by default; use `single` only when the client wants the child drinking. Never both in one frame. |
| Product on screen | ≥ 60% (in frame from the first second) |

## The oneshot: four beats in one camera move
| Beat | Seconds | Camera (continuous gimbal) | Picture | VO |
|---|---|---|---|---|
| 1 · reveal | 0–3 | opens at MS, child's eye level | the child opens the gift; the milk is already in frame (lốc on the table with mom's hand beside it, or the carton in the child's hand) | hook = the gift + the brand ("Mua sữa grow gold, tặng balo khủng long nè!") |
| 2 · use | 3–6 | eases back / follows the child | the child uses the gift (wears the backpack, rides, builds, colours) | gift line ("Bé mê balo lắm luôn.") or the claim |
| 3 · milk moment | 6–9 | lowers, moves in slowly | the child comes back to the milk: hand beside the lốc, or drinks / tucks the carton in the backpack | the claim (menu, platform wording) |
| 4 · packshot end | 9–12 | stops, settles on the table | the milk standing front-on next to the gift, the child's hand flat beside it, the child smiling at the camera behind; lower fifth clear | cart CTA ("Bấm giỏ hàng, nhận quà liền nha!") |

Scenarios ready in `assets/pools.json`: **balo**, **xe** (xe chòi chân), **xephinh** (bộ xếp hình), **tomau** (bộ tô màu), and **goiqua** (any other gift: actions use the gift's name; adjust them to how that gift is used). The composer picks the scenario from `--gift` (or at random when there is none); every scenario names the gift in at least 2 beats, and `check_script.py --gift "<name>"` errors if it is missing or swapped.

## B · Voucher at the store
One continuous shot at the counter: the camera comes in from the door, **the seller holds the product up**, sets it on the counter and rings it up, hands it to a mother customer, and the camera settles on the packshot while the seller points down to the cart. **No voucher card, coupon or slip in the picture:** the voucher is part of the sale, so it lives only in the VO and in the edit's supers (a made-up card looks fake; the checker errors on it).

| Beat | Seconds | Camera | Picture | VO |
|---|---|---|---|---|
| 1 · entry | 0–3 | gimbal in from the door to the counter | the seller lifts the lốc 4 (or one carton) on her palm, front to camera | hook = voucher + brand ("Voucher giảm năm mươi nghìn cho sữa grow gold!") |
| 2 · counter | 3–5/6 | slides along the counter | the pack set on the counter, fronts to the lens, her hand flat beside it, her other hand tapping the till | product line ("Vị vani bé mê, pha sẵn tiện lắm.") or music |
| 3 · hand-over | 5/6–9 | lowers, moves in slowly | the pack passes across the counter to the mother, on her palm | the claim (short wording) |
| 4 · packshot | 9–12 | stops at counter height | pack front-on on the counter, her hand flat beside it, the seller behind pointing down; lower fifth clear | "Lưu voucher, bấm giỏ hàng nha!" |

The voucher amount is exactly the client's (`--deal "giảm năm mươi nghìn"`), written in words. Format: lốc 4 / 1 hộp / thùng as the references show.

## Timing (both branches)
Beats are not cuts, but each beat still carries its own line at ≤ 3.5 spoken syllables per second, and the last beat keeps 0.5s of silence. The composer sizes the beats to the lines (e.g. 3 / 2 / 4 / 3): 12s ≈ 30–38 spoken syllables. Gift and voucher names count: "balo khủng long" = 4, "giảm năm mươi nghìn" = 4.

## Oneshot rules
- One camera move, no cut, no speed ramp; size changes only by moving the camera (MS → WS → MCU).
- Continuity: whatever the child holds at the end of a beat is still in hand at the start of the next. The carton the child drinks from is the one that ends on the table.
- The product never leaves the frame for more than 3 seconds.
- The gift must be clearly bigger than a carton (backpack, ride-on, block set) or set apart from it, so the model does not merge them.

## Promo content
- A Promo video **must say one specific promo**: the gift ("quà tặng / tặng kèm / tặng ngay" + the gift's name), a voucher, or the client's deal. "Đang có ưu đãi" does not count.
- Conditions, stock ("quà có hạn") and deadlines must be true → "shop xác nhận". No invented price.
- Two different claims are required: claim 1 (calcium) at beat 2, claim 2 (brain / learning) at beat 3; the gift is named in the hook and shown, not described in a separate line. A live-stream gift is a chance ("săn quà", "cơ hội nhận"), never "tặng".
- Supers (edit): QUÀ TẶNG + gift name at second 0 · claim 1 at beat 2, claim 2 at beat 3 · logo + cart button + gift condition in the lower fifth at the end.

## Mistakes to avoid
- Swapping the client's gift, or the gift changing shape mid-shot (give the model the gift's reference).
- A voucher card, coupon or printed slip on the counter: it reads as made up.
- The child drinking while the lốc stands beside them → the model takes a carton from the lốc.
- A cut, a whip or a zoom.
- "Hộp quà" in the action: "hộp" is a product word to the model and to the checker. Say "gói quà".
