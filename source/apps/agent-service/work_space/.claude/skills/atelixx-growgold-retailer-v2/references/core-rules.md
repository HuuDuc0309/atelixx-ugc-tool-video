# Core rules: every Abbott Grow Gold 180ml script, every template

These rules are shared by all 7 template skills (Lead, UGC, Retailer, TVC, Promo, Animation, Trend). The template file (`references/format.md`) decides the structure; this file decides what is always true. When the two disagree, the stricter rule wins.

**Tool note (Atelixx, V2).** In the tool you have no shell. Every `python3 scripts/<x>.py <args>` in this file means the `run_script` tool: `script: "<this skill>/scripts/<x>.py"`, `args: [...]` (an argv array: no quoting, no shell). Script input files (the script table `script.md`, the prompt `prompt.md`) are written with `write_scratch` and passed as a bare file name. Free-text args must not contain `/` or `\` (rewrite "24/7" as "24 7"). Never write into the skill folder. Nothing in the tool is asked of the customer: decide with the defaults the template instructions give. **V2 = voice-over outside the video:** the video itself is music-only (skill `atelixx-growgold-nhac-nen`); the VO column of the script is turned into a voice with the `generate_voice` tool and mixed over the finished video by the system.

## 1. One mode: compose from the references, then polish the soft lines

Build a fresh script from the template's structure, rotating hooks, lines and shots (section 9). Then (SKILL.md Step 2b) the agent may rewrite the **soft** lines (hook, season, proof, cta, linking phrases) so they sound natural, repeat less and carry the useful part of the client note. The **hard** parts never change: claim lines (word for word), the brand's spoken spelling and the "sữa" before its first mention, the shop name and deal typed in the client's own fields (verbatim), the picture columns, the seconds, the number of cuts, and every rule in this file. A rewritten line is never longer than its cuts allow (section 8).

**The client note is information, not a script to paste.** Use what is valuable (promo and deadline, a new product or flavour, a shop event, the shop's area or trait, how they want to be addressed, a specific message) by saying it in your own words in a soft line, without adding any detail or number the client did not write. Ignore greetings, jokes, rambling, nonsense, talk to the bot, spam and insults without telling the client. A useful part that breaks a rule (comparatives or "nhất", a health claim outside the menus, an age, an absolute price, a gift condition, a count word such as "hai" / "đôi" in a lốc 4 video) is said legally if possible, else dropped and listed as `[CẦN DUYỆT: ...]` in the header (never in the prompt or the VO). The header gets one line `- Từ ghi chú khách: <used / dropped>`. A pasted caption or paragraph is never copied whole into the VO.

## 2. Read the date and the references first (never ask what they answer)

**Date (silent).** Take today's date from the context, or run `python3 scripts/season.py`. Use only events that are active now, or coming within 21 days ("Sắp …"). Out-of-season events (khai giảng in December, Trung thu in January) appear only as a past reference, unless the client's note itself names the event as the shop's own (then it is the client's information).

**References: answer two questions and report them in one line.**
| Question | Result |
|---|---|
| Is there a lốc (multi-pack) in any reference? | **Yes → the format is lốc 4. Always.** No asking, no single carton, no case. No → ask the format. |
| Is a shop name legible (signage, uniform, bag, brief)? | **Yes → use exactly that name.** **No → no shop name at all.** Never invent, guess, borrow from another project or write `[TÊN SHOP]`; a shop speaks as "shop em / cửa hàng em". |

Example: "Tham chiếu: có lốc → dùng lốc 4 · không thấy tên cửa hàng → xưng 'shop em'."

## 3. Platform layer: how a claim is said

| Platform | Wording source | When |
|---|---|---|
| **tiktok** (default) | `facts.json › platforms.tiktok` + `variants_tiktok` | TikTok, TikTok Shop, Reels, Shorts, in-app lead ads. Follows the client-approved wording (see the override below). |
| **registry** | `facts.json › brand_registry` + `variants` (AGG SC_01) | TV, YouTube pre-roll, or a channel where the client confirms the registry wording is cleared. |

TikTok rules, checked as ERRORs. **Client override (2026-12-21, Thiện chốt theo file Abbott Script Quality Check):** the client's approved scripts set the wording, and they are looser than AGG TIKTOK_COMPLIANCE v7.2:
- **Allowed now:** chiều cao, cao lớn, xương ("đưa Canxi vào thẳng trong xương", "hỗ trợ phát triển chiều cao hiệu quả"), não bộ / trí não ("hỗ trợ phát triển não bộ", "lo cả chiều cao lẫn trí não"), đề kháng as a mention, "giúp tăng".
- **Efficacy number allowed in one form only:** Canxi Citrat + "tăng hai mươi phần trăm khả năng hấp thu Canxi" + "so với công thức trước / bản cũ", all three together. Also allowed: "hai trăm chín mươi hai mi li gam" Canxi per hộp (super writes exactly 292mg/180ml), "nạp trăm phần, chỉ hấp thu chừng sáu mươi" (insight line), "A bot Hoa Kỳ hơn hai mươi lăm năm".
- **Still not allowed:** cân nặng / tăng cân, thần kinh, miễn dịch as a claim, any other number.
- **No "số 1 / nhất / top"** about the product, price or sales → bằng chứng xã hội (được tin dùng rộng rãi, nhiều mẹ Việt lựa chọn, bán chạy). Real sales numbers are allowed when the shop confirms them.
- **Age:** never "từ X tuổi" → "bé đi mẫu giáo".
- **Buying:** only in-app (giỏ hàng, góc trái, nhắn shop). No Zalo, Facebook, Shopee, phone, website, QR instructions.
- **No dodging:** no misspellings, emoji or abbreviations to hide a word. Say it softer, keep the meaning.
- Not cleared on TikTok yet: "ngủ ngon", "miễn dịch", tiêu hóa / FOS Inulin, "nóng bón".

## 4. Scale and count (priority one, because the video model redraws the product at every cut)

- **Count before size:** exactly N units, each as slim as the reference.
- **Every product shot has a scale anchor** written in the "Mốc tỉ lệ" column: on an open palm, a whole hand under it, a hand flat beside it, a bag or backpack much taller than it, or a character's hand.
- **Front-only views.** Never: macro or extreme close-ups on the print, a product pushed at the lens, a product alone without a hand, orbits around the pack (units overlap and the count drops), a thrown product, whip pans or crash zooms.
- **One format per video.** No word that suggests another count, VO or action: "hai", "đôi" (so "sale lớn", not "ngày đôi"), "nửa", "cả hai", "năm loại" in a 4-pack video; "lốc" for a single carton.
- Animation keeps the real pack design and proportions; the world can be stylised, the product cannot.

## 5. The brand is written as it is spoken

In every spoken line the brand is written exactly as it is said, in plain lower case, with no respelling: **"grow gold"** or **"Abbott grow gold"** (the voice is generated by ElevenLabs and reads it correctly). **The first time the brand is heard, it is heard as milk:** "sữa grow gold" / "sữa Abbott grow gold" ("sữa" within the 3 words before the name, same sentence), so a viewer who has never seen the product knows it is a milk. `compose.py` already writes the VO this way and the checker errors without it: if you edit a VO line yourself, keep this form and the "sữa" before the first mention. Packaging, supers and the handoff keep the printed "Abbott Grow Gold".

## 6. At least two claims, from the menus (plus the promo where the template needs one)

Every script says **at least 2 different claims** from `claims_menu` (counts = true), each in its own VO line and its own cut: claim 1 is usually calcium / growth (Canxi Citrat, D3 K2), claim 2 comes from another group, mostly brain / learning (DHA, Cholin, Taurin, Tryptophan) or đạm after a calcium line. The client asks promo angles to say growth and brain together. Each template may add to this (Promo also needs one specific promo). The checker errors when fewer than 2 claim lines are found.

Client review rules (Abbott Script Quality Check): no comparatives ("tốt hơn", "hiệu quả hơn" → "tốt", "hiệu quả"); "hệ chất xơ kép Synergy 1", never "Synergy 1" alone; CTAs say "săn" and feel "hời" (giá hời, giá tốt), not "đặt ngay"; kindergarten context: "cho bé đi học", "bé mẫu giáo", never "khai giảng" / "chào cờ"; get to the nutrition early.
- **Claims (counts):** Canxi Citrat + hấp thu · D3 K2 · Citrat + D3 K2 (6s+) · phức hợp năm loại Canxi (not in a 4-pack) · đạm (only after a calcium line) · DHA và Tryptophan · DHA, Cholin, Taurin, Tryptophan · Tryptophan học tập · hai mươi sáu vitamin (not in a 4-pack) · registry only: A, C, E miễn dịch, FOS Inulin, ngủ ngon, nóng bón (PS).
- **Add-ons (never enough alone):** vị vani ngọt dịu · công thức đến từ Hoa Kỳ · pha sẵn (never the opening line) · nhập từ A bot 3A, tem nhãn rõ ràng (Trust).
- **Promos:** deal độc quyền từ nhãn hàng · ưu đãi độc quyền chỉ có tại shop · chương trình riêng cho khách của shop · ba mươi deal cho khách mới · voucher hai trăm nghìn (thùng only) · voucher toàn sàn · giá sau ưu đãi (real approved price only) · quà tặng (the client's exact gift and condition) · the client's own deal.
- A vague "đang có ưu đãi" does not count. Nothing outside the menus is added by the writer; a client claim outside them stays, marked **[CẦN DUYỆT]**.
- **Vary the wording across a batch** with `claim_parts` (version phrase: bản cải tiến · bản mới · dòng nâng cấp · công thức cải tiến; Citrat descriptor: dễ hòa tan · hữu cơ cực xịn và quý · có độ hòa tan cao, dễ hấp thu) and the sentence frames. No two scripts say a claim the same way.
- Canxi Citrat, D3 K2 or năm loại Canxi carry a version phrase.

## 7. Commercial standard (every template; the template sets the numbers)

1. **Brand spoken early** (the hook for social; TVC may hold it for the reveal).
2. **Product on screen** for at least the template's share (Retailer and Promo 60%, Lead, UGC and Trend 40%, TVC 35%, Animation 30%).
3. **A packshot:** the product standing front-on, a hand flat beside it, ≥ 2s ("packshot" or "đứng trên …" in the action).
4. **The end frame keeps the product,** with space clear for the logo, CTA button and supers ("chừa 1/5 dưới").
5. **One message line per cut:** two claims in two cuts (plus the deal where needed), one CTA. The claim is spoken while its badge is shown or tapped.
6. **Commercial look:** clean and bright, steady camera, tidy set, the pack front facing the lens, fingers never covering the logo or shield (except when tapping), brand orange only on wardrobe and pack.
7. **Supers are edit notes.** The model never draws text.
8. **Acting is behaviour, not posing.** Every person has something real to do with their hands while they talk (squaring the pack, tapping a shield, tucking a carton into a backpack) and a reason for it (the saleswoman wants the mother to trust her pick, the mother is weighing the choice, the child is lost in play). Eyes keep moving between the partner, the pack and the room, with natural blinks. A look into the lens is brief and motivated (greeting a regular, passing a tip to a friend), never a held stare. Smiles come and go with the words and arrive late on the person who is listening; reactions never land in sync. Never write "nhìn ống kính cười", "giơ ngón cái", "gật đầu cười", "cả nhà vẫy tay". In the video prompt, write one short **Acting:** paragraph for the people in the clip and add the stiff-acting cues to the negative prompt (frozen smiles, posed smiles, staring into the lens, dead eyes, synchronized reactions, a thumbs-up).

## 8. VO, voice, audio

- **Pacing, cut by cut (types.json › _pace):** count syllables as spoken (`scripts/pace.py`: DHA = 3, Tryptophan = 3, Canxi = 2, D3 = 2). Each cut carries its own line at **≤ 3.5 syllables per second** (hard stop 4.0); the last cut keeps **0.5s silent** before the button. Size the cut to the line, not the line to the cut: a 10-syllable hook gets 3s, a 13-syllable one 4s, a cut longer than 5s is split. Whole-video ceiling = the template's `max_rate` (3.2 for social: 15s ≈ 35–48 syllables, 12s ≈ 30–38). Silent cuts (music only) are fine: a cutaway or a packshot can breathe.
- Condense in this order: the claim's short wording (`short_variants_<platform>` in facts.json), the shortest CTA, drop the season line, drop the proof line, the shortest hook, a shorter claim. `compose.py` does this automatically and prints the seconds per cut.
- Numbers as words, no emoji. A claim may run across two cuts with "…", each half within its own cut's budget.
- Only the person speaking to camera looks into the lens; everyone else faces away or into the scene. **Retailer and UGC: nobody looks into the lens at all; no Retailer store shot is straight-on** (types.json `lens: forbid`; see each format).
- **Voice-over is generated outside the video (V2; Retailer, UGC: types.json `voice: ref`).** Nobody speaks on screen: the video is music-only and the VO column holds the words the tool turns into a voice (`generate_voice`, ElevenLabs) and mixes over the finished video, so the script only has to keep every line inside its own cut's seconds. A VO column with speaker `VO:` is the voice-over (the composer's text, soft lines polished per section 1). The prompt step is the music-only skill (`atelixx-growgold-nhac-nen`); it keeps the script's cut seconds exactly. Nobody looks into the lens in these templates. **`generate_voice` is asynchronous (like `generate_video`):** it only accepts the lines and answers at once with `{ ok: true, accepted: true, audioId }`; the voice is made in the background and mixed in by the system. No duration, length, character count or cost comes back, so never wait for it, read it or fit the video prompt to it, and a `generate_voice` error never blocks `generate_video`.
- **Talking without sound.** A staff member who advises still talks: "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng" in the script, "talks in sped-up time-lapse with no sound of her own" in the prompt. Any other talking on screen is an error in voice-over templates.
- **Faces: `--faceless` (every template, opt-in).** Default: the composer mixes shots with faces and shots without (about one in three). Only when the user asks for "không lộ mặt" (`compose.py --faceless`): every shot of the script and the prompt hides every face (hands, from behind, framed below the chin); the header carries "Không lộ mặt", the prompt "No face is ever shown", the negative "a visible face". Check with `check_script.py --faceless` and, at the prompt step, the music-only skill's `assemble_prompt_json.py --faceless`. (The V2 templates do not offer it: leave `--faceless` off unless the template instructions say so.)
- **Every hard cut changes the setup:** the next shot moves to a new place, or to a new camera position and (where it can) a new shot size. Never the same place, size and camera position twice in a row (a jump cut); `check_script.py` errors on it. Promo oneshots have no cuts.
- **No extra people:** only the characters the script names. A store has the saleswoman and the one mother customer, never other customers, passers-by, queues or a rush-hour crowd.
- **Music is generated in the prompt, commercial in feel:** Retailer = energetic (driving commercial pop ≈ 120–124 BPM); UGC and Promo = playful and bouncy, "nhí nhảnh" (ukulele, glockenspiel, xylophone, claps ≈ 110–120 BPM). Instrumental only.
- **The child is always a kindergarten child (bé mẫu giáo)** for Grow Gold Vani 180ml: every script that shows a child says "bé mẫu giáo" in the header, every prompt says "kindergarten child"; never a toddler or a baby, never an age in the VO.
- **No SFX.** The soundtrack is the voice plus instrumental music only: no sound effects in the script (no SFX column) and none in the video prompt (sound effects go in the negative). Cuts land on whole seconds, on the music's downbeats.

## 9. Variety (batches)

Rotate across a batch: hook mechanism, opening action, camera, claim and its wording, CTA verb, setting detail. Two scripts in a batch never share a whole shot chain or the same claim sentence. The batch test: read five scripts in a row; if you can guess the sixth, change it before writing.

## 10. Legal and open items

- Claims outside the menus → **[CẦN DUYỆT]** list at the bottom.
- Sales numbers, best-seller lines, prices, gifts, vouchers, lead offers → **"shop / khách xác nhận"** list.
- Nothing is invented: no price, percentage, voucher amount, condition, sales number, offer, trend or shop name that the user did not give. **Gift (Promo):** the client's gift when given; none given → a random ready gift, listed under "khách xác nhận". Never draw a voucher card or slip: the voucher lives in the VO and the edit's supers.

## 11. Output (same table in every template)

```
| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |
```
- Giây: "0–3", continuous, whole seconds, ending at the duration.
- VO: the spoken words in quotes; a speaker label before them is fine (`Mẹ: "…"`); "(tiếp)" when a line runs on.
- Above the table: the header block from `assets/script_template.md` plus the template's own fields.
- Below the table: supers / dựng, [CẦN DUYỆT], shop / khách xác nhận, and the handoff block for the prompt step.

## 12. Self-check before delivery

```
python3 scripts/check_script.py <script.md> --type <template> --format 4pack --duration 15 \
    [--platform tiktok|registry] [--date YYYY-MM-DD] [--shop "<name>"] [--deal "<client deal>"] [--offer "<lead offer>"]
```
Fix every ERROR; read every WARN.
