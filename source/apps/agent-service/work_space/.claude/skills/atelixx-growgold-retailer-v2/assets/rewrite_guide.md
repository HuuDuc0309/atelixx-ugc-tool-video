# Rewrite guide (SKILL.md Step 2b): soft lines and the customer note

Read when the note is not trivial. All "after" lines below were run through `check_script.py` (0 ERROR) and `vo_segments.py` on a composed script of the 15s template. Brand spelling follows `core-rules.md` §5; if `compose.py` printed another accepted form, keep that form.

## 1. What is soft, what is hard

`compose.py` prints a last line (for you only, never copy it into `script.md`), for example (illustrative):
```
META: {"seed":11,"template":"A","chain":["open_restock","drink_kitchen","sell_bag","cp_palm_20","ps_counter_flat","pay_register","cta_bag_out"],"claims":["citrat_20","d3_k2"],"lines":[{"role":"hook","cuts":[1,2],"id":"1a2b3c4d","text":"Bé tuổi nhổ giò, chị thử sữa grow gold nha."},{"role":"claim","cuts":[3,4],"id":"5e6f7a8b","text":"Bản cải tiến có Canxi Citrat dễ hấp thu."},{"role":"claim2","cuts":[5,6],"id":"9c0d1e2f","text":"Bản mới thêm D3, K2 đưa Canxi đúng chỗ."},{"role":"cta","cuts":[7],"id":"3a4b5c6d","text":"Săn ngay trong giỏ hàng nha!"}]}
```
- Soft (rewrite): `hook`, `season`, `proof`, `cta`, `other` (linking phrases).
- Hard (copy word for word): `claim`, `claim2`; plus the shop name and deal the customer typed in their own fields, the brand's spoken form, every picture column, the seconds.
- No META line (older composer): a line is a claim when it states what is in the milk (Canxi, D3 K2, DHA, Tryptophan, "hai trăm chín mươi hai mi li gam", the two ids on the `- Claim:` header line); the rest is soft.
- A 15s script has 4 lines (hook, claim, claim2, cta), so the note usually lives in the hook and the cta. A line keeps its rows; a `↳` row stays under it.

## 2. Voice and budget

- Warm, short, lively shop talk: the assistant is "em", the mother "chị"; endings "nha / nè / đó / nhé"; one idea per line; no formal words ("quý khách", "kính mời"); the hook and the cta never start with the same word.
- Budget = syllables a line may hold = 3.5 × the seconds of its cuts (the last cut minus 0.5s). Aim ≤ 3.2 per second. A 4s hook ≤ 14 (aim 12 to 13), a 3s hook ≤ 10, a 3s last cut ≤ 8 (2.5s × 3.2). Each Vietnamese word is 1 syllable; Canxi, Citrat, vani, D3, K2 = 2; DHA, Tryptophan = 3; sale, shop, deal = 1.
- Numbers and dates in words: "thứ ba tuần sau", "mười phần trăm" (only when the customer wrote it). Never digits.
- The cta keeps an in-app word (giỏ hàng, săn, rinh ...). The brand is heard as a milk the first time ("sữa grow gold").

| Bad rewrite | What the checker says / why |
|---|---|
| "Mua hai lốc tặng một hộp, sữa tốt nhất cho bé nha chị!" | ERROR `hai`, `một hộp` (count words in a lốc 4 video), `tốt nhất`; no brand spoken |
| "Chị ơi, ghé cửa hàng Sữa Bé Yêu mua grow gold giảm 10% nha chị!" | ERROR digits, a made-up shop name, no "sữa" before the brand; 4.0 syllables per second |
| a claim reworded ("Canxi Citrat hấp thu hơn hẳn") | comparative; claims are hard |
| the customer's pasted paragraph as the VO | too long, rules broken; take the meaning only |
| an address or a phone number from the note | not allowed to buy outside the app; say the area only ("ở Gò Vấp") |

## 3. Four worked examples (same composed script, only the soft lines change)

Header line to add in each: `- Từ ghi chú khách: ...`.

### (a) A valuable note: promo deadline + new flavour
Note: "sale sập sàn đến hết thứ ba tuần sau, sữa mới có thêm vị vani"
- Used: the sale and its deadline (hook), the new flavour (cta). Dropped: nothing. Nothing invented (no percent, no price).
- Header: `- Từ ghi chú khách: dùng "sale sập sàn đến hết thứ ba tuần sau" (hook), "mới có vị vani" (cta); không bỏ gì`

| Line | Before (composed) | After (polished) |
|---|---|---|
| hook (4s) | Bé tuổi nhổ giò, chị thử sữa grow gold nha. | Sữa grow gold sale sập sàn tới hết thứ ba tuần sau! |
| claim, claim2 | unchanged | unchanged |
| cta (3s) | Săn ngay trong giỏ hàng nha! | Có vị vani mới, săn giỏ hàng! |

### (b) A useless note: greeting, joke, talk to the bot
Note: "hello, tôi đẹp trai, bạn tên gì"
- Used: nothing. Ignored: all of it, silently (never answer "bạn tên gì", never mention it to the customer). The soft lines are still polished for naturalness.
- Header: `- Từ ghi chú khách: không dùng (chào hỏi, đùa, hỏi bot, không liên quan sản phẩm)`

| Line | Before | After |
|---|---|---|
| hook (4s) | Bé tuổi nhổ giò, chị thử sữa grow gold nha. | Bé đang tuổi ăn tuổi lớn, chị chọn sữa grow gold nha. |
| cta (3s) | Rinh lốc này trong giỏ hàng nha! | Bấm giỏ hàng là rinh lốc này! |

### (c) A mixed note that breaks rules
Note: "chào chị em, shop mình ở Gò Vấp, mua hai lốc tặng một hộp, sữa tốt nhất cho bé"
- Used: the area "ở Gò Vấp" (hook), as the shop's trait, not as a name (no `--shop`). Ignored: the greeting. Not said: "mua hai lốc tặng một hộp" (a gift typed in the note, not in the deal field; "hai" and "một hộp" break the lốc 4 count rule; the gift condition is unconfirmed) and "tốt nhất" (superlative, banned); nothing in the menus says the same thing, so nothing replaces them. Both go to `[CẦN DUYỆT]`.
- Header: `- Từ ghi chú khách: dùng "shop ở Gò Vấp" (hook); bỏ chào hỏi. [CẦN DUYỆT: ghi chú có "mua hai lốc tặng một hộp" (quà gõ ở ghi chú, không ở ô Ưu đãi, điều kiện chưa xác nhận, chữ "hai" trái định dạng lốc 4): chưa nói trong VO, khách muốn nhắc thì nhập ở ô Ưu đãi] [CẦN DUYỆT: "sữa tốt nhất cho bé" dùng "nhất": đã bỏ]`

| Line | Before | After |
|---|---|---|
| hook (4s) | Bé hiếu động, chị thử sữa Abbott grow gold nha. | Shop em ở Gò Vấp có sữa grow gold nè chị! |
| cta | Rinh lốc này trong giỏ hàng nha! | unchanged (already natural) |

### (d) An empty note
Note: (empty)
- Used: nothing. Only a light polish of the hook and the cta to sound less like the library.
- Header: `- Từ ghi chú khách: không có`

| Line | Before | After |
|---|---|---|
| hook (3s) | Shop em có sữa grow gold bản mới nè chị! (11 syllables in 3s = 3.7, WARN) | Shop em có sữa grow gold bản mới đó! (10, no WARN) |
| cta (3s) | Săn ngay giá tốt trong giỏ hàng nha! | Giá tốt trong giỏ hàng, chị săn nha! |

## 4. If the checker complains after a rewrite

- `line too long` / `tight`: cut words from the soft line (drop the filler: "chị ơi", "nha", a second adjective), never from a claim.
- `first brand mention must be heard as milk`: put "sữa" right before the brand name.
- `VO names a shop` : you wrote a shop name the customer did not type; remove it ("shop em").
- Still failing after 2 tries: put the composed line back; keep the note's meaning in the other soft line, or list it in `[CẦN DUYỆT]`.
