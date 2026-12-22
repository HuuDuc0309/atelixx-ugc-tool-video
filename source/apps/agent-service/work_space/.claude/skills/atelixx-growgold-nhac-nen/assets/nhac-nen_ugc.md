# Mẫu prompt nhạc nền · UGC · 15s · 7 nhát · lốc 4 · KHÔNG VO, KHÔNG SFX, KHÔNG THOẠI

MẪU để viết prompt mới (không sao chép nguyên): giữ khung (khối sản phẩm, khối kích thước, nhà, người, Acting, Silent acting, Camera style, nhát, Look, Audio), thay nội dung từng nhát bằng đúng các dòng của bảng kịch bản của lần chạy: **đúng mốc giây, đúng hành động**; bỏ cột VO (VO nằm trong kịch bản và trong `generate_voice`, không bao giờ nằm trong prompt).
Một clip liền 15s, 7 nhát (mẫu: 0–2 · 2–4 · 4–6 · 6–8 · 8–10 · 10–12 · 12–15), tốc độ thật, máy cầm tay êm. Chỉ lốc 4; nhát bé uống chỉ có hộp bé đang uống. Nhát không lộ mặt = khung dưới cằm / chỉ thấy tay.
Gộp prompt gửi đi: `assemble_prompt_json.py prompt.md --silent --final --product 4pack-drink --duration 15 --limit <giới hạn>` (xem SKILL.md).
Cột 2 của bảng References là **id** gửi trong `referenceImageIds` (viết đúng id thật); cột 3 là vai trò (giữ nguyên chữ "design only" / "size reference"). Ảnh mẹ / bé do khách tải là Image 4 / Image 5 (bé là Image 4 nếu thiếu ảnh mẹ); **bạn không nhìn thấy ảnh khách**: chỉ viết "the mother from Image 4" / "the child from Image 5" (bé vẫn là "kindergarten child"), không tả thêm. Không có ảnh thì bỏ dòng đó và dùng câu tả chung bên dưới, y hệt ở mọi nhát.

## References

| # | Id | Role |
|---|---|---|
| Image 1 | fixed:product_pack | the 4-pack: design only |
| Image 2 | fixed:hand_pack | size reference: the 4-pack in a real adult hand |
| Image 3 | fixed:straw | the drinking carton with its straw: drink shot only, design and straw position only |

## PROMPT

```
A 15-second vertical 9:16 real-life social video for a milk brand, exactly 15 seconds long, in seven hard cuts at real speed: an ordinary day of a mother and her kindergarten child at home, warm, close and full of small joys. It must feel like a real family's moments caught on a phone, unhurried and true, yet clean, bright and steady like a commercial.


The product (Image 1): exactly one 4-pack, the only pack in the video: four slim 180ml cartons standing side by side in one straight row, wrapped together in clear, lightly glossy film, one rigid block exactly as in Image 1. Four separate fronts sit in a row, divided by thin vertical seams, each with its own giraffe, calcium shield and "180 mL" band, so four giraffes are always countable. Count first: the pack always has four cartons, each carton as slim as in Image 1, the pack four carton widths long, clearly wider than it is tall. It always appears whole, never cut by the frame edge, never opened, only its four fronts shown, square to the lens. In the drink shot the child drinks from a carton of the same milk, exactly as in Image 3, its short straw in the round silver seal on top; that shot has no pack, and whenever the pack is in frame it is intact, four cartons in film.
Packaging: the design, colours and every printed word exactly as in Image 1 (see the PRODUCT LOCK below), letter for letter, nothing redrawn, misspelled or added.

Size, identical in every shot (PRODUCT LOCK scale rules, Image 2): standing upright on an open adult palm the pack is about as long as the whole hand, and each carton is about as tall as the palm. Every shot that shows the pack also shows a whole adult hand under it or laid flat beside it. The pack never grows in a close-up; the camera only moves closer. Free space around the pack at all times.

Home: one bright, tidy family flat in soft morning window light: a light-wood dining table, a white fridge, a beige sofa with a thin knitted throw, warm, lived-in and uncluttered, the same flat in every shot.

People: the mother is a slim woman with shoulder-length dark hair, in a cream knit cardigan over a white T-shirt and light jeans. The child is clearly a kindergarten child, steady on her feet, healthy and lively, short black hair with a small clip, a pale yellow T-shirt and denim shorts. The same mother and child in every shot.

Acting: nobody performs for the camera, nobody looks into the lens; the camera is simply there, like a family phone. Every moment has a real task and a real reason: tying a shoe, showing a drawing, a tickle fight, a sip of milk. The mother is warm and unhurried, her eyes always on her child, easy blinks, a smile that comes and goes with what the child does; the child is wholly in her own world, laughing, wriggling, proud, never posing. Reactions land a beat apart, never in sync. Each shot holds its moment long enough to feel it.

Silent acting: the video has no spoken words, so every thought shows in behaviour: what the hands do, where the eyes go and when a smile arrives. Eyes keep moving between the partner, the product and the room with natural blinks and live catchlights; nobody looks into the lens; smiles come and go, reactions never land in sync, and nobody poses.

Camera style: handheld but smooth, at the family's own eye level, real speed, no speed changes; small natural drifts, never shaky; cuts land on soft downbeats.

Shot 1 (0–2s), medium shot, smooth handheld at chest height, framed below the chins: the mother's hand takes the 4-pack from the bright fridge shelf and settles it upright on her open palm, the whole pack in frame and about as long as her hand, its four fronts square to the camera; the child's small hand reaches up from below and touches the edge of the pack. End: the pack held still on her palm, the small hand resting on its edge.
Shot 2 (2–4s), medium shot, locked off at sofa height, framed below the chins: on the sofa the mother's hands tickle the child's tummy, the child's legs kick and curl with giggling wriggles, the knitted throw sliding to the floor. End: the throw landing on the floor, the small feet still kicking.
Shot 3 (4–6s), medium shot, locked off at table height: at the dining table the child sits in a high chair holding the milk carton upright in her hands, about as tall as her whole hand, sipping through the straw, eyes on her mother; across the table the mother rests her chin on her hand, watching her, a soft smile arriving late. End: the child taking a breath from the straw, carton still in her hands.
Shot 4 (6–8s), medium close-up, smooth handheld at table height, framed below the chins: the child's hands hold out a crayon drawing, the mother's hands take it, and her index finger traces the bright yellow sun in it. End: her fingertip resting on the sun.
Shot 5 (8–10s), packshot, medium close-up, slow sideways slider at table height: the 4-pack upright on the light-wood table, four fronts square to the lens, the whole pack in frame; the mother's whole hand lies flat beside it, about as long as the pack, and the child's small hand settles on top of hers. End: the hands still beside the whole pack.
Shot 6 (10–12s), medium shot, locked off at floor level: the mother crouches tying the child's shoelace; the child keeps her balance with a hand on her mother's shoulder, head tilted, watching the knot, grinning. End: the bow pulled tight, the child's hand patting the shoulder.
Shot 7 (12–15s), medium shot, smooth handheld at table height, framed high so the lower fifth of the frame stays clear for the cart button: the 4-pack upright on the dining table, four fronts square to the camera, the whole pack in frame, the mother's whole hand flat beside it, about as long as the pack; the child sits beside it swinging her legs and looks up at her mother with a wide, easy smile. The music lands a short button at exactly 15 seconds. Last frame: the pack and the mother's hand on the table, the child smiling up at her, the lower fifth clear.

Look: soft, warm morning window light; natural, true colours; clean, uncluttered rooms; crisp packaging print, soft background blur, natural skin.
Audio: instrumental background music only, the same track from the first frame to the last, at full level with no ducking; playful, bouncy commercial instrumental at 112 BPM: ukulele, glockenspiel, finger snaps and light claps, cheerful and cute, generated with the video from the first frame to the last; cuts land on soft downbeats. No voice of any kind: no dialogue, no voice-over, no narration, no singing, no humming, no breaths or laughs on the soundtrack. No sound effects, no ambience, no room tone. Nobody's lips move as if speaking: mouths stay relaxed and closed or open only in a smile, and faces, eyes and hands carry everything. No subtitles, no added text.
```

## NEGATIVE PROMPT

```
a pack with missing cartons, a pack with a gap in its row, loose cartons lying next to the pack, a shorter or narrower pack, a pack that looks square or taller than it is wide, extra packs, a shipping case, stacked cartons, merged or fused cartons, cartons overlapping and hiding a front, a hidden giraffe, a pack that changes size or carton count between shots, a pack cropped by the frame edge, a close-up on part of the pack, a giant pack, a pack longer than an adult hand, a product close-up with no hand in frame, the pack's end panels or top, angled or corner views of the pack, redrawn or garbled packaging text, an opened pack, the pack in the drink shot, a straw entering the side of the carton, a crushed or bent carton, milk spilling, a height chart, a measuring tape, a weighing scale, a doctor, a white coat, anyone looking into the lens, posing for the camera, a selfie to the lens, talking, speaking to the camera, lip-sync to a voice-over, mouths matching a voice, children's voices, laughter on the soundtrack, sound effects, any sound effect, whooshes, dings, room tone, subtitles, text overlays, sung vocals, speed ramps, slow motion, time-lapse, camera shake, whip pans, crash zooms, warped hands, extra fingers, a toddler or baby, a teenager, CGI look, frozen smiles, posed smiles, dead eyes, synchronized reactions, a thumbs-up, presenter gestures, stiff mannequin posture, talking, speaking, moving lips, lip-sync, mouthing words, open mouth mid-word, voice-over, narration, dialogue, a presenter voice, singing, humming, vocals, any sound effect, ambience, room tone, footsteps, rustling, crowd noise
```
