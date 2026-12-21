# Prompt chuẩn (mẫu) · Promo quà tặng · 12s oneshot · lốc 4 · từ script_promo_balo-huou-live_v1

MẪU để viết prompt mới: giữ khung (khối sản phẩm, khối kích thước, khối quà, người, 4 beat, Look/Music/Voice/Mix), thay nội dung beat theo kịch bản của lần chạy (món quà dùng thế nào thì viết hành động đó). Một cú máy liền 12 giây, 4 beat: 0–3 · 3–6 · 6–9 · 9–12. 2 claim ở beat 2 và 3. Thoại mỗi beat ≤ 3,5 âm tiết/giây, beat cuối chừa 0,5 giây. Quà "cơ hội nhận trên live" thì thoại không nói "tặng".
Gộp prompt gửi đi: `assemble_prompt_json.py prompt.md --product 4pack --final --duration 12 --limit <giới hạn>` (xem SKILL.md bước 4).
Ảnh quà (và bé) do khách tải, **bạn không nhìn thấy chúng**: chỉ gọi quà bằng loại + tên khách gõ ("a child's backpack", "a ride-on bike"…) và "exactly as in Image 1"; không tả màu, hoạ tiết, nhân vật trên quà. Bảng References dưới đây là thứ tự ảnh của template; cột 2 là **id** gửi trong `referenceImageIds` (viết đúng id thật), cột 3 là vai trò (giữ nguyên chữ "design only" / "size reference"). Ảnh bé do khách tải thêm là Image 4; không có thì bỏ dòng đó và tả chung như dưới.

## References

| # | Id | Role |
|---|---|---|
| Image 1 | <id ảnh quà của khách> | the gift: design only; ignore any printed code or caption text around it |
| Image 2 | fixed:product_pack | the 4-pack: design only |
| Image 3 | fixed:hand_pack | size reference: the 4-pack in a real adult hand |

## PROMPT

```
A 12-second vertical 9:16 promo commercial, exactly 12 seconds long, filmed as ONE continuous shot with no cuts: a child unwraps a gift parcel in a bright living room, pulls out a backpack, wears it and shows it off, runs back to the coffee table where the 4-pack stands, and the camera settles on a packshot of the 4-pack next to the backpack. Bright, warm, premium home commercial look, one smooth gimbal move from start to end, upbeat instrumental music and a friendly shop voice off screen speaking short lines with small pauses.

The product (Image 2): exactly one 4-pack, the only product in the video: four slim 180ml cartons standing side by side in one straight row, wrapped together in clear, lightly glossy film, one rigid block exactly as in Image 2. Four separate fronts in a row, divided by thin vertical seams, each with its own giraffe, calcium shield and "180 mL" band, so four giraffes are always countable. Count first: the pack always has four cartons, each as slim as in Image 2, the pack four carton widths long and clearly wider than it is tall. It stands on the coffee table for the whole shot, whole, never opened, never moved apart, never cut by the frame edge, its four fronts always facing the camera squarely. Packaging exactly as in Image 2 (see the PRODUCT LOCK below), letter for letter.
Size, identical in every shot (PRODUCT LOCK scale rules, Image 3): the pack is about as long as a whole adult hand; whenever it is in frame a hand lies flat beside it (the mother's at the start, the child's at the end). The camera only moves closer; the pack never grows.

The gift (Image 1): a child's backpack, exactly as in Image 1 in every moment: its shape, colours and every detail never change; ignore any printed code or caption text around it in the image. It is clearly much bigger than the 4-pack, comfortably child-sized, and never touches or overlaps the pack.

People: the child is clearly a kindergarten child with short black hair, in a white T-shirt and light-blue denim shorts, healthy and joyful; the child never speaks. The mother is seen only as a hand. A bright, tidy living room with a soft cream rug, a low light-wood coffee table and warm daylight from a large window; nothing else on the table.

One continuous gimbal shot, four beats, no cuts, no speed ramps:
Beat 1 (0–3s), medium shot at the child's eye level: the child sits on the cream rug in front of the low coffee table, tears open a brown paper gift parcel and pulls out the backpack with a delighted gasp, holding it up front-out; on the coffee table in front, the 4-pack stands upright, four fronts facing the camera, the mother's whole hand laid flat beside it, about as long as the pack. Shop voice, Vietnamese, bright and friendly, off screen: "Live gờ râu gôn, săn balo hươu nè!"
Beat 2 (3–6s), the camera eases back to a wider medium shot as the child stands up, slips the backpack onto the shoulders and spins round to show it off, beaming; the 4-pack stays standing on the coffee table behind, whole and fully in frame, the mother's hand still lying flat beside it, about as long as the pack. Shop voice, clear: "Bản mới: Canxi Citrat quý, dễ hấp thu."
Beat 3 (6–9s), the camera lowers and moves slowly in as the child runs back to the coffee table, swings the backpack off onto the table at a clear distance from the pack, and lays one small hand flat on the table right beside the 4-pack, the whole pack in frame and about as long as the hand, looking at the camera with a big smile. Shop voice, calm and clear: "Cholin, Taurin hỗ trợ phát triển não bộ."
Beat 4 (9–12s), the camera stops and settles at table height for the packshot, framed so the lower fifth stays clear for the cart button: the 4-pack stands upright on the coffee table, four fronts square to the lens, the whole pack in frame and about as long as the child's hand beside it, the backpack sitting next to it front-out with a clear gap, the child's smiling face peeking behind. Shop voice: "Hẹn các mẹ trên live nha!" The line finishes just before the closing music button. The music lands a short button at exactly 12 seconds. Last frame: the whole 4-pack front-on next to the backpack, the child smiling behind, the lower fifth clear.

Look: warm natural window light, bright and clean, fresh accents, crisp print on the pack, natural skin, soft background blur.
Music: upbeat bright pop at 120 BPM with light bells, instrumental only, from the first frame to the last, ending on a short button at 12 seconds.
Voice: only the shop's voice, off screen, warm and lively, short lines with natural pauses between them.
Mix: voice on top, music ducked under the voice, light room tone. The soundtrack is only the voice and the instrumental music: no sound effects of any kind. No subtitles, no added text.
```

## NEGATIVE PROMPT

```
any cut, a jump cut, a speed ramp, loose cartons, cartons separated from the pack, a pack with missing cartons, a shorter or narrower pack, a pack that looks square or taller than it is wide, extra packs, a shipping case, stacked cartons, merged or fused cartons, cartons overlapping and hiding a front, a hidden giraffe, a pack that changes size or carton count, a pack cropped by the frame edge, a close-up on part of the pack, a giant pack, a pack longer than an adult hand, the pack turned to show its end panels or its top, redrawn or garbled packaging text, a straw inserted, crushed or torn cartons, someone opening the pack, the child drinking, the gift touching or merging with the pack, a different gift, the gift changing shape or colour, the gift shrinking to the size of the pack, product codes or caption text from the reference, the child speaking words, the mother's face, a baby, a doctor, a white coat, a messy or dark room, readable signage or other brand names, rushed or rapid-fire speech, sound effects, whooshes, dings, chimes, swipes, clicks, foley hits, paper rustle accents, subtitles, text overlays, sung vocals or lyrics, music louder than the voice, a male announcer, another voice, camera shake, handheld wobble, whip pans, crash zooms, motion blur smearing the pack, warped hands, extra fingers, CGI look
```
