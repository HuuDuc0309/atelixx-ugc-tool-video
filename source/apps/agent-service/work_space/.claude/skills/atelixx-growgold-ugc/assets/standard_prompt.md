# Prompt chuẩn (mẫu) · UGC · 15s · một clip · hộp lẻ · từ script_ugc_ngay-cua-be_single_v1

MẪU để viết prompt mới: giữ khung (khối sản phẩm, khối kích thước, người, camera, shot, Look/Music/Voice/Mix), thay nội dung shot theo kịch bản của lần chạy. Một clip 15 giây, một lần gen, một dạng sản phẩm (hộp lẻ, đúng 1 hộp). 5 nhát: 0–3 · 3–6 · 6–8 · 8–12 · 12–15. Thoại mỗi nhát ≤ 3,5 âm tiết/giây, nhát cuối chừa 0,5 giây.
Gộp prompt gửi đi: `assemble_prompt_json.py prompt.md --product single --final --duration 15 --limit <giới hạn>` (xem SKILL.md bước 4).
Bảng References dưới đây là thứ tự ảnh của template UGC; cột 2 là **id** gửi trong `referenceImageIds` (viết đúng id thật của lần chạy), cột 3 là vai trò (giữ nguyên chữ "design only" / "size reference" vì script bám vào đó). Ảnh mẹ/bé do khách tải thêm là Image 4/5 (xem SKILL.md mục "ảnh khách"); không có ảnh thì tả chung như dưới.

## References

| # | Id | Role |
|---|---|---|
| Image 1 | fixed:product_single | the single 180ml carton: design only |
| Image 2 | fixed:hand_single | size reference: the carton held in a real adult hand |
| Image 3 | fixed:straw | straw reference: where and how the straw sits in the top |

## PROMPT

```
A 15-second vertical 9:16 creator-style social video for a milk brand, exactly 15 seconds long, in five hard cuts: on a school morning a mother at her front door tucks a carton into her child's backpack and talks to her phone camera, the child rides a small bike in the yard, drinks the same kind of carton in the back seat of the family car on a weekend trip, then the mother sets the carton on her kitchen shelf and shows it to the camera. It must feel like a real mother's video, warm and unscripted, yet clean, bright and steady like a commercial. The mother speaks short, relaxed lines with natural pauses.

The product (Image 1): exactly one 180ml carton, the only product in the video: a slim upright brick exactly as in Image 1, orange top, front panel with the giraffe in a graduation cap, the calcium shield and the "180 mL" band, design and every printed word reproduced letter for letter (see the PRODUCT LOCK below). It is the only carton anywhere in the video. While the child drinks, a thin white bendable straw stands in the small round hole on the top near one corner, bent over at the top, exactly as in Image 3; in every other shot there is no straw. The front always faces the camera; the carton is never turned to its side or top.
Size, identical in every shot (PRODUCT LOCK scale rules, Image 2): the carton keeps its fixed size; an adult hand easily closes around it, about as tall as the adult palm, and in the child's small hands it looks comparatively big, about as tall as the child's whole hand. Every shot with the carton shows a whole hand around it or flat beside it. The camera only moves closer; the carton never grows, and the camera never moves in on part of the carton.

People: the mother is a slim woman with shoulder-length dark hair, in a cream knit cardigan over a white T-shirt and light jeans; she speaks to the lens like a creator, natural and warm. The child is clearly a kindergarten child with short black hair, in a pale yellow T-shirt and denim shorts, a small light-blue backpack on the school morning: walks steadily, rides a small bike, holds and drinks the carton by herself; the child never speaks.

Camera style: a phone on a gimbal: steady, no jitter, gentle moves only; every cut lands on a beat.

Shot 1 (0–3s), medium shot, locked off from a low angle at the front door in soft morning light: the mother crouches beside the child, who wears the small light-blue backpack, and slides the carton upright into the backpack's side pocket with her whole hand around it, the carton about as tall as her palm and whole in frame, its front facing the camera; the backpack is clearly much bigger than the carton. She looks up into the lens and smiles. Mother, Vietnamese, warm and natural: "Gờ râu gôn lo cả chiều cao lẫn trí não." End: the carton standing in the side pocket, front to the camera.
Shot 2 (3–6s), wide shot, gimbal following at the child's eye level: in a sunny paved yard with potted plants the child pedals a small bike with training wheels in a gentle curve, then turns to look back and smile at the mother. Nothing is held and no product is in this shot. Mother, voice-over, calm and clear: "Bản mới có Canxi Citrat dễ hấp thu." End: the child smiling back over the handlebars.
Shot 3 (6–8s), medium close-up, locked off from the front seat looking back: in the back seat of the family car, buckled into a child car seat, the child holds the carton upright in both small hands, the carton about as tall as her hand and whole in frame, front facing the camera, and sips through the bendable straw while looking out of the window at passing trees. Music only, no voice. End: the child sipping, the carton front-on in her hands.
Shot 4 (8–12s), medium close-up, slow sideways slider parallel to the front: on a tidy light-wood kitchen shelf in bright morning sun from a side window, the mother sets the carton upright, its front square to the lens, and lays her whole hand flat on the shelf right beside it, clearly longer than the carton is tall; a jar of oats and a small green plant stand well apart, softly blurred. Mother, voice-over, warm and clear: "DHA, Tryptophan hỗ trợ phát triển não bộ." End: the whole carton centred beside her flat hand, held still.
Shot 5 (12–15s), medium close-up framed like a selfie from a phone propped on the kitchen counter, framed high so the lower fifth of the frame stays clear for the cart button: the mother holds the carton upright on her open left palm at chest height, the whole carton in frame and about as tall as her palm, front facing the camera, looks into the lens and points her right index finger down toward the bottom edge of the frame with a bright smile. Mother, to the lens: "Giỏ hàng góc trái nha các mẹ." Her line finishes just before the closing music button. The music lands a short button at exactly 15 seconds. Last frame: the mother smiling, the carton on her palm, her finger pointing down, the lower fifth clear.

Look: soft natural morning light, real warm colours, crisp print on the carton, natural skin, a clean phone-camera look, never shaky.
Music: warm acoustic pop at 110 BPM, instrumental only, under the voice from the first frame; cuts at 3, 6, 8 and 12 seconds land on beats, ending on a short button at 15 seconds.
Voice: only the mother's own voice, warm and relaxed, with short natural pauses; to the lens in shots 1 and 5, voice-over in shots 2 and 4, silent in shot 3.
Mix: voice on top, music soft underneath, light home ambience. The soundtrack is only the voice and the instrumental music: no sound effects of any kind. No subtitles, no added text.
```

## NEGATIVE PROMPT

```
a multi-pack, a second carton, cartons on a table or shelf, a giant carton, a carton that changes size between shots, a carton cropped by the frame edge, a close-up on part of the carton, the carton turned to its side or top, redrawn or garbled packaging text, a crushed or bent carton, a straw through the side or the front, a straw in any shot where the child is not drinking, a straight straw in the middle of the top, spilled milk, a carton on the bike, a baby, an infant, a toddler who cannot walk, a feeding bottle, a child without a car seat, the child speaking words, the child staring into the lens, a height chart, a measuring tape, a weighing scale, a doctor, a nurse, a white coat, readable signage or other brand names, rushed or rapid-fire speech, sound effects, whooshes, dings, chimes, swipes, clicks, foley hits, bike bells, car horns, subtitles, text overlays, sung vocals or lyrics, music louder than the voice, a male announcer, another voice, camera shake, handheld wobble, whip pans, crash zooms, speed ramps, motion blur smearing the carton, warped hands, extra fingers, CGI look
```
