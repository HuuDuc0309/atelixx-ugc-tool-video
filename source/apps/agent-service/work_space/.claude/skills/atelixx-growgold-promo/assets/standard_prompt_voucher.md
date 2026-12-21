# Prompt chuẩn (mẫu) · Promo voucher · 12s oneshot · lốc 4 · từ script_promo_voucher-baby-mark_v1

MẪU để viết prompt mới: giữ khung (khối sản phẩm, khối kích thước, khối thẻ voucher, khối cửa hàng, người, 4 beat, Look/Music/Voice/Mix), thay nội dung beat theo kịch bản của lần chạy. Một cú máy liền 12 giây tại quầy, 4 beat: 0–3 · 3–6 · 6–9 · 9–12. 2 claim ở beat 2 và 3. Thoại mỗi beat ≤ 3,5 âm tiết/giây, beat cuối chừa 0,5 giây. Tấm voucher là thẻ trơn; chữ và mức voucher thêm ở bước dựng (không bao giờ nằm trong prompt).
Gộp prompt gửi đi: `assemble_prompt_json.py prompt.md --product 4pack --final --duration 12 --limit <giới hạn>` (xem SKILL.md bước 4).
Ảnh cửa hàng và nhân viên do khách tải, **bạn không nhìn thấy chúng**: chỉ gọi tên theo số ảnh ("exactly as in Image 1", "the staff member from Image 2"), không tả thêm biển hiệu, màu, đồng phục hay đồ vật nào mà khách không gõ. Bảng References dưới đây là thứ tự ảnh của template; cột 2 là **id** gửi trong `referenceImageIds` (viết đúng id thật), cột 3 là vai trò (giữ nguyên chữ "design only" / "size reference"). Ảnh mẹ khách do khách tải thêm là Image 5; không có thì bỏ dòng đó và tả chung như dưới.

## References

| # | Id | Role |
|---|---|---|
| Image 1 | <id ảnh cửa hàng của khách> | store counter plate: the background of the whole shot, reproduced exactly |
| Image 2 | <id ảnh nhân viên của khách> | shop assistant: face, hair and uniform only; ignore any product they hold |
| Image 3 | fixed:product_pack | the 4-pack: design only |
| Image 4 | fixed:hand_pack | size reference: the 4-pack in a real adult hand |

## PROMPT

```
A 12-second vertical 9:16 promo commercial, exactly 12 seconds long, filmed as ONE continuous shot with no cuts, at the counter of a bright baby-and-mother store: the camera glides up to the counter where a shop assistant presents the 4-pack, sets it down beside a blank voucher card, passes it to a mother, and the camera settles on a packshot of the 4-pack with the card. Bright, premium retail commercial look, one smooth gimbal move from start to end, upbeat instrumental music and a friendly shop voice off screen speaking short lines with small pauses.

The product (Image 3): exactly one 4-pack, the only product in the video: four slim 180ml cartons standing side by side in one straight row, wrapped together in clear, lightly glossy film, one rigid block exactly as in Image 3. Four separate fronts in a row, divided by thin vertical seams, each with its own giraffe, calcium shield and "180 mL" band, so four giraffes are always countable. Count first: the pack always has four cartons, each as slim as in Image 3, the pack four carton widths long and clearly wider than it is tall. It is always whole, never opened, never moved apart, never cut by the frame edge, its four fronts always facing the camera squarely. Packaging exactly as in Image 3 (see the PRODUCT LOCK below), letter for letter. The pack the assistant holds in Image 2, if any, is a different promotional sleeve: never copy it; the pack design comes only from Image 3.
Size, identical in every shot (PRODUCT LOCK scale rules, Image 4): on an open adult palm the pack is about as long as the whole hand; on the counter a whole adult hand lies flat right beside it, about as long as the pack. The camera only moves closer; the pack never grows.

The voucher card: a plain rectangular card, white with a thin orange border, about the size of a palm and clearly smaller than the pack, completely blank: no text, no numbers, no logo. It lies flat on the counter beside the pack with a clear gap and never covers the pack.

Store (Image 1), for the whole shot: the store exactly as in Image 1, nothing added, moved, recoloured or redesigned: its counter, its sign, its shelves and its colours stay exactly as pictured. The camera stays on the customer side, facing the counter as in Image 1. The products on the shelves stay soft and unreadable. The counter in front of the assistant holds nothing but the pack and the card.

People: the shop assistant is the person from Image 2: face, hair and uniform exactly as in Image 2; they stay behind the counter and do not speak. The mother is a slim woman with her dark hair in a low bun, in a light beige knit top and light jeans, clearly dressed differently from the assistant, on the customer side, seen from behind at an angle; she never speaks and never looks into the lens.

One continuous gimbal shot, four beats, no cuts, no speed ramps:
Beat 1 (0–3s), medium shot, the gimbal glides forward across the customer side up to the counter: behind the counter the assistant lifts the 4-pack upright on their open palm at chest height, the whole pack in frame and about as long as their hand, four fronts facing the camera squarely, and smiles in greeting. Shop voice, Vietnamese, bright and friendly, off screen: "Rinh gờ râu gôn, voucher ưu đãi!"
Beat 2 (3–6s), the gimbal slides sideways along the counter and widens a little: the assistant sets the 4-pack upright on the counter top, lays their whole hand flat right beside it, about as long as the pack, and with the other hand places the blank voucher card flat on the counter beside the pack with a clear gap. Shop voice, clear: "Bản mới có Canxi Citrat dễ hấp thu."
Beat 3 (6–9s), the gimbal lowers and moves slowly in: the assistant slides the 4-pack across the counter toward the mother, who lifts it upright on her open palm, the whole pack in frame and about as long as her hand, four fronts to the camera, and nods with a smile. Shop voice, bright: "Cholin, Taurin hỗ trợ phát triển não bộ."
Beat 4 (9–12s), the gimbal stops at counter height for the packshot, framed so the lower fifth stays clear for the cart button: the mother sets the 4-pack back upright on the counter, four fronts square to the lens, the whole pack in frame, the blank card beside it, the assistant's whole hand laid flat beside the pack, about as long as the pack; behind the counter the assistant smiles and points down toward the bottom edge of the frame. Shop voice: "Lưu voucher, bấm giỏ hàng nha!" The line finishes just before the closing music button. The music lands a short button at exactly 12 seconds. Last frame: the whole 4-pack front-on beside the blank card, the assistant smiling behind the counter, the lower fifth clear.

Look: the bright, even light of the store of Image 1; premium phone-commercial finish: natural colours, crisp print on the pack, soft background blur, natural skin.
Music: cheerful ukulele with claps at 115 BPM, instrumental only, from the first frame to the last, ending on a short button at 12 seconds.
Voice: only the shop's voice, off screen, warm and lively, short lines with natural pauses between them.
Mix: voice on top, music ducked under the voice, light store room tone. The soundtrack is only the voice and the instrumental music: no sound effects of any kind. No subtitles, no added text.
```

## NEGATIVE PROMPT

```
any cut, a jump cut, a speed ramp, loose cartons, cartons separated from the pack, a pack with missing cartons, a shorter or narrower pack, a pack that looks square or taller than it is wide, extra packs, a shipping case, stacked cartons, merged or fused cartons, cartons overlapping and hiding a front, a hidden giraffe, a pack that changes size or carton count, a pack cropped by the frame edge, a close-up on part of the pack, a giant pack, a pack longer than an adult hand, the pack turned to show its end panels or its top, redrawn or garbled packaging text, a promotional sleeve on the pack, a theme-park design on the pack, a straw inserted, crushed or torn cartons, text or numbers on the voucher card, a card covering the pack, a card bigger than the pack, cash or banknotes, a payment terminal in focus, the assistant speaking, the mother speaking, the mother looking at the camera, the mother and the assistant wearing matching outfits, a different uniform, the assistant stepping out from behind the counter, a camera behind the counter, a redesigned or different store, a misspelled or redrawn store sign, readable products or other brand names on the shelves, a doctor, a white coat, rushed or rapid-fire speech, sound effects, whooshes, dings, chimes, swipes, clicks, register beeps, foley hits, subtitles, text overlays, sung vocals or lyrics, music louder than the voice, an off-screen announcer, another voice, camera shake, handheld wobble, whip pans, crash zooms, motion blur smearing the pack, warped hands, extra fingers, CGI look
```
