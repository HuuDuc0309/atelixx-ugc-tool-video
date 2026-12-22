# Mẫu prompt nhạc nền · Promo · nhánh quà tặng · 12s oneshot · lốc 4 · KHÔNG VO, KHÔNG SFX, KHÔNG THOẠI

MẪU để viết prompt mới (không sao chép nguyên): giữ khung (khối sản phẩm, khối kích thước, khối quà, người, Acting, 4 beat, Look, Audio), thay nội dung từng beat bằng đúng các dòng của bảng kịch bản của lần chạy: **đúng mốc giây, đúng hành động**; bỏ cột VO (VO nằm trong kịch bản và trong `generate_voice`, không bao giờ nằm trong prompt).
Một cú máy liền 12 giây, 4 beat (mẫu: 0–3 · 3–6 · 6–9 · 9–12), không cắt. Mẫu viết cho quà kiểu balo (đeo và khoe); quà khác thì hành động của bé theo cách dùng tự nhiên của quà (xe → cưỡi; xếp hình → lắp; bộ tô màu → tô) đúng như bảng kịch bản. Quà là "cơ hội nhận trên live" thì chỉ là hành động của bé, VO ở ngoài nên prompt không có chữ nào về "tặng".
Gộp prompt gửi đi: `assemble_prompt_json.py prompt.md --silent --final --product 4pack --duration 12 --limit <giới hạn>` (xem SKILL.md).
Ảnh quà do khách tải, **bạn không nhìn thấy nó**: gọi quà bằng loại + tên khách gõ và "exactly as in Image 1 in every moment"; không tả màu, hoạ tiết, nhân vật trên quà. Cột 2 của bảng References là **id** gửi trong `referenceImageIds` (viết đúng id thật); cột 3 là vai trò (giữ nguyên chữ "design only" / "size reference"). Ảnh bé do khách tải là Image 4; không có ảnh bé thì bỏ dòng đó và tả chung như dưới.

## References

| # | Id | Role |
|---|---|---|
| Image 1 | <id ảnh quà của khách> | the gift: design only; ignore any printed code or caption text around it |
| Image 2 | fixed:product_pack | the 4-pack: design only |
| Image 3 | fixed:hand_pack | size reference: the 4-pack in a real adult hand |

## PROMPT

```
A 12-second vertical 9:16 promo commercial, exactly 12 seconds long, filmed as ONE continuous shot with no cuts: a child unwraps a gift parcel in a bright living room, pulls out the gift (a backpack), wears it and shows it off, runs back to the coffee table where the 4-pack stands, and the camera settles on a packshot of the 4-pack next to the gift. Bright, warm, premium home commercial look, one smooth gimbal move from start to end, upbeat instrumental music only, no voice.

The product (Image 2): exactly one 4-pack, the only product in the video: four slim 180ml cartons standing side by side in one straight row, wrapped together in clear, lightly glossy film, one rigid block exactly as in Image 2. Four separate fronts in a row, divided by thin vertical seams, each with its own giraffe, calcium shield and "180 mL" band, so four giraffes are always countable. Count first: the pack always has four cartons, each as slim as in Image 2, the pack four carton widths long and clearly wider than it is tall. It stands on the coffee table for the whole shot, whole, never opened, never moved apart, never cut by the frame edge, its four fronts always facing the camera squarely. Packaging exactly as in Image 2 (see the PRODUCT LOCK below), letter for letter.
Size, identical in every shot (PRODUCT LOCK scale rules, Image 3): the pack is about as long as a whole adult hand; whenever it is in frame a hand lies flat beside it (the mother's at the start, the child's at the end). The camera only moves closer; the pack never grows.

The gift (Image 1): the backpack, exactly as in Image 1 in every moment: same shape, same colours, same details, never changing. It is clearly much bigger than the 4-pack, comfortably child-sized, and never touches or overlaps the pack.

People: the child is clearly a kindergarten child with short black hair, in a white T-shirt and light-blue denim shorts, healthy and joyful; the child never speaks. The mother is seen only as a hand. A bright, tidy living room with a soft cream rug, a low light-wood coffee table and warm daylight from a large window; nothing else on the table.

Acting: the child is completely inside the moment, never performing for the camera: real impatience tearing the paper, a sharp inhale and wide eyes when the gift appears, a quick hug of the backpack before showing it off, fingers fumbling a little with the straps, eyes alive and darting between the gift, the room and the table; only at the very end a glance up at the lens, a shy, proud grin.

One continuous gimbal shot, four beats, no cuts, no speed ramps:
Beat 1 (0–3s), medium shot at the child's eye level: the child sits on the cream rug in front of the low coffee table, tears open a brown paper gift parcel and pulls out the backpack with a sharp, delighted gasp, hugs it for a moment, then holds it up face-out; on the coffee table in front, the 4-pack stands upright, four fronts facing the camera, the mother's whole hand laid flat beside it, about as long as the pack.
Beat 2 (3–6s), the camera eases back to a wider medium shot as the child stands up, slips the backpack onto the shoulders and spins round to show it off, laughing, still tugging at a strap; the whole 4-pack stays standing on the coffee table behind, in frame, the mother's whole hand still laid flat beside it, about as long as the pack.
Beat 3 (6–9s), the camera lowers and moves slowly in as the child runs back to the coffee table, swings the backpack off onto the table at a clear distance from the pack, and lays one small hand flat on the table right beside the whole 4-pack, the hand about as long as the pack, catching breath, then glancing up at the camera with a shy, proud grin.
Beat 4 (9–12s), the camera stops and settles at table height for the packshot, framed so the lower fifth stays clear for the cart button: the 4-pack stands upright on the coffee table, four fronts square to the lens, the whole pack in frame, the backpack sitting beside it face-out with a clear gap, the child's whole hand flat beside the pack, about as long as the pack, the child's grinning face peeking behind. The music lands a short button at exactly 12 seconds. Last frame: the whole 4-pack front-on next to the backpack, the child smiling behind, the lower fifth clear.

Look: warm natural window light, bright and clean, crisp print on the pack, natural skin, soft background blur.
Audio: instrumental background music only, the same track from the first frame to the last, at full level with no ducking; playful, bouncy commercial instrumental at 120 BPM with light bells, glockenspiel and claps, cheerful and cute, instrumental only, generated with the video, from the first frame to the last, ending on a short button at 12 seconds. No voice of any kind: no dialogue, no voice-over, no narration, no singing, no humming, no breaths or laughs on the soundtrack. No sound effects, no ambience, no room tone. Nobody's lips move as if speaking: mouths stay relaxed and closed or open only in a smile, and faces, eyes and hands carry everything. No subtitles, no added text.
```

## NEGATIVE PROMPT

```
any cut, a jump cut, a speed ramp, loose cartons, cartons separated from the pack, a pack with missing cartons, a shorter or narrower pack, a pack that looks square or taller than it is wide, extra packs, a shipping case, stacked cartons, merged or fused cartons, cartons overlapping and hiding a front, a hidden giraffe, a pack that changes size or carton count, a pack cropped by the frame edge, a close-up on part of the pack, a giant pack, a pack longer than an adult hand, the pack turned to show its end panels or its top, redrawn or garbled packaging text, a straw inserted, crushed or torn cartons, someone opening the pack, the child drinking, the gift touching or merging with the pack, a different gift, the gift changing shape or colour, the gift shrinking to the size of the pack, product codes or caption text from the reference, the child speaking words, the mother's face, a baby, a doctor, a white coat, a messy or dark room, readable signage or other brand names, sound effects, whooshes, dings, chimes, swipes, clicks, foley hits, paper rustle accents, subtitles, text overlays, sung vocals or lyrics, another voice, camera shake, handheld wobble, whip pans, crash zooms, motion blur smearing the pack, warped hands, extra fingers, CGI look, frozen smiles, a smile held unchanged for a whole shot, posed smiles, staring into the lens, dead eyes, synchronized reactions, exaggerated nodding, a thumbs-up, presenter gestures, stiff mannequin posture, talking, speaking, moving lips, lip-sync, mouthing words, open mouth mid-word, voice-over, narration, dialogue, a presenter voice, singing, humming, vocals, any sound effect, ambience, room tone, footsteps, rustling, crowd noise
```
