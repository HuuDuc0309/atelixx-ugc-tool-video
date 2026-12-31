# Rewrite guide (SKILL.md Step 2b): soft lines and the customer note

> Không còn dùng: agent không đọc file này. Mọi luật về lời và giọng ở `references/vo.md`; sửa hoặc thêm luật ở đó.

Read when the note is not trivial. All "after" lines below were run through `check_script.py` (0 ERROR) and `vo_segments.py` on a composed script of the 15s template. Brand spelling follows `core-rules.md` §5; if `compose.py` printed another accepted form, keep that form.

## 1. What is soft, what is hard

`compose.py` prints a last line (for you only, never copy it into `script.md`), for example (illustrative):
```
META: {"seed":11,"template":"A","chain":["open_restock","drink_blocks","sell_turn","cp_palm_20","ps_counter_flat","pay_register","cta_bag_out"],"claims":["citrat_20","d3_k2"],"lines":[{"role":"hook","cuts":[1,2],"id":"1a2b3c4d","text":"Bé tuổi nhổ giò, chị thử sữa grow gold nha."},{"role":"claim","cuts":[3,4],"id":"5e6f7a8b","text":"Bản cải tiến có Canxi Citrat dễ hấp thu."},{"role":"claim2","cuts":[5,6],"id":"9c0d1e2f","text":"Bản mới thêm D3, K2 đưa Canxi đúng chỗ."},{"role":"cta","cuts":[7],"id":"3a4b5c6d","text":"Săn ngay trong giỏ hàng nha!"}]}
```
- Soft (rewrite): `hook`, `season`, `proof`, `cta`, `other` (linking phrases).
- Hard (copy word for word): `claim`, `claim2`; plus the shop name and deal the customer typed in their own fields, the brand's spoken form, every picture column, the seconds.
- No META line (older composer): a line is a claim when it states what is in the milk (Canxi, D3 K2, DHA, Tryptophan, "hai trăm chín mươi hai mi li gam", the two ids on the `- Claim:` header line); the rest is soft.
- A 15s script has 4 to 6 lines (hook, claim, claim2, cta, plus `season` / `proof` / `other` when the voice is fast), so the note has room in the soft ones. A line keeps its rows; a `↳` row stays under it.

## 2. Voice and budget

- Warm, short, lively shop talk: the assistant is "em", the mother "chị"; endings "nha / nè / đó / nhé"; one idea per line; no formal words ("quý khách", "kính mời"); the hook and the cta never start with the same word.
- **The voice is played faster than natural** (voice speed, default 1.3x, from `voice.json`), so a script holds more words. Two budgets, both printed by `compose.py`:
  - one line: `NGÂN SÁCH LỜI` = 3.5 × speed × the seconds of its cuts (the last cut minus 0.5s);
  - the whole video: a range = 2.8 to 3.2 (`types.json` `min_rate` / `max_rate`) × speed × duration. Stay inside it: under it the video has silent stretches, over it the voice is cut off.
- Each Vietnamese word is 1 syllable; Canxi, Citrat, vani, D3, K2 = 2; DHA, Tryptophan = 3; sale, shop, deal = 1. A number counts as it is read: "27/12" = "ngày hai mươi bảy tháng mười hai" = 7, "20%" = 4, "2" = 1.
- Digits may stay as written ("27/12", "20%", "mua 2 lốc tặng 1 lốc"): the voice reads them correctly. Only write what the customer wrote.
- **A date stays whole** (day and month), best in the opening line with the offer. Never shorten a date or a number to make it fit: leave the whole idea out and write `[CẦN DUYỆT: ...]`.
- The cta keeps an in-app word (giỏ hàng, săn, rinh ...). The brand is heard as a milk the first time ("sữa grow gold").

| Bad rewrite | What the checker says / why |
|---|---|
| "Sale sữa grow gold tới ngày 27 thôi chị!" | the month is lost: keep "27/12" or drop the idea (the checker cannot see this) |
| "Sữa tốt nhất cho bé nha chị!" | ERROR `tốt nhất` |
| "Chị ơi, ghé cửa hàng Sữa Bé Yêu mua grow gold giảm 10% nha chị!" | a made-up shop name (ERROR), no "sữa" before the brand |
| "Canxi Citrat tăng 50% khả năng hấp thu" | ERROR: only the approved 20% of Canxi Citrat (and 292mg) may be said about the milk |
| a claim reworded ("Canxi Citrat hấp thu hơn hẳn") | comparative; claims are hard |
| the customer's pasted paragraph as the VO | too long, rules broken; take the meaning only |
| an address or a phone number from the note | not allowed to buy outside the app; say the area only ("ở Gò Vấp") |

## 3. Four worked examples (same composed script at 1.3x, only the soft lines change)

The composed lines: hook (giây 0–4, ≤ 18) "Chị đang tìm sữa cho bé hả? Em gợi ý sữa grow gold nha chị!" · claim "Mỗi hộp có hai trăm chín mươi hai mi li gam Canxi." · proof (giây 7–9, ≤ 9) "Nhiều mẹ Việt lựa chọn đó chị." · claim2 "Tryptophan hỗ trợ tiếp thu, ghi nhớ khi học." · cta (giây 12–15, ≤ 11) "Chị bấm giỏ hàng góc trái, săn lốc này liền nha!". Header line to add in each: `- Từ ghi chú khách: ...`.

### (a) A valuable note: promo deadline + new flavour
Note: "sale sập sàn đến hết 27/12, sữa mới có thêm vị vani"
- Used: the sale with its whole date (hook), the new flavour (proof). Dropped: nothing. Nothing invented (no percent, no price).
- Header: `- Từ ghi chú khách: dùng "sale sập sàn đến hết 27/12" (câu mở), "mới có vị vani" (câu thêm); không bỏ gì`

| Line | After (polished) |
|---|---|
| hook (4s) | Sữa grow gold sale sập sàn tới hết 27/12 nè chị! |
| proof (2s) | Có vị vani mới nữa đó chị. |
| claim, claim2, cta | unchanged |

### (b) A useless note: greeting, joke, talk to the bot
Note: "hello, tôi đẹp trai, bạn tên gì"
- Used: nothing. Ignored: all of it, silently (never answer "bạn tên gì", never mention it to the customer). The soft lines are still polished for naturalness.
- Header: `- Từ ghi chú khách: không dùng (chào hỏi, đùa, hỏi bot, không liên quan sản phẩm)`

| Line | After |
|---|---|
| hook (4s) | Bé đang tuổi ăn tuổi lớn, chị chọn sữa grow gold nha chị. |
| cta (3s) | Bấm giỏ hàng góc trái, chị rinh lốc này liền nha! |

### (c) A mixed note that breaks a rule
Note: "chào chị em, shop mình ở Gò Vấp, mua 2 lốc tặng 1 lốc, sữa tốt nhất cho bé"
- Used: the area "ở Gò Vấp" as the shop's trait, not as a name (no `--shop`), and the offer "mua 2 lốc tặng 1 lốc", word for word (both in the hook). Ignored: the greeting. Not said: "tốt nhất" (superlative, banned).
- Header: `- Từ ghi chú khách: dùng "shop ở Gò Vấp", "mua 2 lốc tặng 1 lốc" (câu mở); bỏ chào hỏi. [CẦN DUYỆT: "sữa tốt nhất cho bé" dùng "nhất": đã bỏ]`

| Line | After |
|---|---|
| hook (4s) | Shop em ở Gò Vấp, mua 2 lốc tặng 1 lốc sữa grow gold nè! |
| others | unchanged |

### (d) An empty note
Note: (empty)
- Used: nothing. Only a light polish of the hook and the cta to sound less like the library, at about the same length.
- Header: `- Từ ghi chú khách: không có`

| Line | After |
|---|---|
| hook (4s) | Chị đang chọn sữa cho bé đúng không? Em chỉ sữa grow gold nè! |
| cta (3s) | Giỏ hàng góc trái, chị săn liền lốc này nha! |

## 4. If the checker complains after a rewrite

- `line too long` / `tight`: cut words from the soft line (drop the filler: "chị ơi", "nha", a second adjective), never from a claim, and never a piece of a date or number.
- `first brand mention must be heard as milk`: put "sữa" right before the brand name.
- `VO names a shop` : you wrote a shop name the customer did not type; remove it ("shop em").
- `vo_segments.py` says the voice is longer than the video: shorten the longest soft line.
- Still failing after 2 tries: put the composed line back; keep the note's meaning in the other soft line, or list it in `[CẦN DUYỆT]`.
