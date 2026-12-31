---
name: atelixx-growgold-retailer-v2
description: Writes the SCRIPT (second-by-second table with a VO column) for a 15s vertical fast-cut Retailer video for Abbott Grow Gold 180ml, voice-over version (V2): a store counter with only the shop assistant and one mother (selling, silent time-lapse advising, paying, the lốc 4, a fingertip on the 20% calcium shield, packshot) intercut with a kindergarten child drinking the milk. Nobody speaks on screen; the VO column becomes a voice with generate_voice and is mixed over a music-only video. scripts/compose.py writes a varied script, then the agent polishes the SOFT lines (hook, season, proof, CTA); a meaningful customer note gets its own VO line (--note-line); HARD lines (claims, brand spelling, shop name, deal, picture, seconds) never change. Brand spoken as "sữa grow gold". The prompt step is the skill atelixx-growgold-nhac-nen. Use for Retailer V2, VO ghép ngoài tại quầy; not for the older atelixx-growgold-retailer, UGC or promo.
---

# Atelixx Grow Gold · Retailer V2 (fast-cut store counter, music-only video + outside voice-over): the script

Produces the second-by-second shot plan and the VO text for a fast-cut Retailer video: about 7 cuts in 15s, energetic and professional, nobody looking into the lens, the assistant talking only silently in time-lapse. It prevents the usual generation failures: wrong count, wrong size, the pack in a drink shot, lip-sync, frontal set-ups, jump cuts (two cuts from the same spot) and made-up extra customers. **One clip, one gen, lốc 4.** The video model never speaks Vietnamese here: the words are a separate voice-over (ElevenLabs, called by the `generate_voice` tool) that the system lays over the finished video, with the music ducked under it.

Spoken lines are Vietnamese; camera terms may stay in English (MS, CU, slider).

**Read before writing:** `references/format.md` (this template), `references/core-rules.md` (rules shared by all Grow Gold templates, V2 edition; the stricter source when it disagrees with the "Quy tắc" text in the user prompt) and `references/vo.md` (every rule about the words and the voice). Read each once.

## Running this skill inside the Atelixx tool

- `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-retailer-v2/scripts/<x>.py"` and `args: [...]` (an argv array). Script files (`script.md`, `prompt.md`) are written with `write_scratch` and passed as a bare name.
- Free-text args (shop, deal) must not contain `/` or `\`; rewrite them ("24/7" → "24 7", a date as "ngày 27 tháng 12").
- Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.

## Step 0: The customer note

One way to write the script: always compose it with `scripts/compose.py` (Step 2), then polish its soft lines (Step 2b) as `references/vo.md` says (it also covers the customer note). Judge the note **before composing** (`references/vo.md` §2): meaningful (deal / deadline, new flavour, shop event, area, a concrete message) → add `--note-line`; small talk or nonsense → no flag. When the note is clear it may also steer the composer (`--must` / `--avoid` / `--claim` / `--template`).

## Step 1: Intake without asking

1. **Date:** from the user prompt.
2. **Format:** `4pack` (always). **Shop name, deal, claim:** pass the customer's fields as the template instructions say (words: `references/vo.md`).
3. **Duration / platform:** the template's duration (15) and TikTok. Faces: the composer mixes shots with faces and shots framed below the chin; leave `--faceless` off.

## Step 2: Build the script

```
python3 scripts/compose.py --duration 15 --format 4pack --date <today> [--shop "<name>"] [--deal "<exact deal>"] [--claim <id>] [--note-line] [--must id,id] [--avoid id,id] [--template A|B|C] [--seed N]
```
If the scratch folder has `recent.json` (the system puts it there for a returning customer), add `--recent @recent.json` to this command so the script does not repeat their latest videos; never read that file, and without it leave the flag out.

**Voice speed:** `voice.json` in the scratch folder is written by the system and read by the scripts: never create or edit it, never pass `--voice-tempo`.

With `--note-line` the table has a blank `VO (ghi chú): "[GHI CHÚ KHÁCH: …]"` and the header line `- Câu ghi chú: …`; keep both lines' labels and write the sentence in place of `[...]`. If it prints `GHI CHÚ: không chừa được…` instead, work the note into a soft line and leave `--note-line` out of the check.

After the table the composer prints `NGÂN SÁCH LỜI ...` and `META: {...}`: for you only, never copy them into `script.md`.

It picks the shots from `assets/pools.json` (open, sell, pay, claim_point, point_pack, packshot, drink, cta) and writes the VO (speaker `VO:`). The voice reads it in one go: lots of words, no pauses, lines in table order but not timed to their cuts. A `↳` row carries a line across cuts. Every cut ≤ 3s, the last ≤ 4s. Advising shots: "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng"; real-speed shots have no talking. Write the printed variant (its header lines + the table) to `script.md` with `write_scratch`. Then do Step 2b and only then:
```
python3 scripts/check_script.py script.md --type retailer --format 4pack --duration 15 --date <today> [--shop "<name>"] [--deal "<deal>"] [--note-line] [--note-numbers "<dates / numbers of the note>"]
```
`--note-line` when compose reserved the line; `--note-numbers` e.g. `"27 12"` (a `/` becomes a space). Fix every ERROR (edit `script.md` with `write_scratch`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on. If a rewritten line keeps failing, put the composed line back. If the customer typed a deal and no VO line says it, compose again with another `--seed` (at most 3 tries) or rewrite one line to say exactly the customer's words.

## Step 2b: Polish the soft lines (edit `script.md` before the check)

Write the note line (when there is one), rewrite the soft VO lines and add the header lines as `references/vo.md` says. Edit only the VO column and the header: every picture column (Cỡ cảnh, Cú máy, Hành động, Mốc tỉ lệ), the seconds and the number of cuts stay, and so does every rule in `references/core-rules.md`.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly one lốc 4 in the store shots, a hand in every product shot, front only, no macro, no orbit, no product at the lens; the drink cutaway has no lốc.
2. **Words and voice** (platform wording, claims, nothing invented, pacing): `references/vo.md`.
3. **Commercial standard:** brand spoken early, product on screen ≥ 50%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
4. **People:** only the assistant and the one mother in the store, never other customers; nobody looks into the lens; no store shot is straight-on; every hard cut changes the setup (`check_script.py` errors on a jump cut).

## Step 4: The voice-over segments

```
python3 scripts/vo_segments.py script.md
```
It reads the VO column and prints the JSON between `===== BEGIN SEGMENTS =====` and `===== END SEGMENTS =====`: one segment per spoken line (a line that runs over a `↳` row, or a claim split with "…", is one segment), DHA / D3 / K2 spelled the way they are read, digits as written, and `pauseAfterSec` 0 on every segment so the whole VO is read in one go (never add a pause). Exit 1 = fix the VO column (the voice would not fit the video: shorten a soft line; a line over 500 characters; more than 20 lines) and run `vo_segments.py` again. Apart from that, never change a word of the spoken text that passed `check_script.py`; you may merge two neighbouring lines.

## Step 5: Prompt video không thoại, rồi gọi công cụ

1. Nạp skill `atelixx-growgold-nhac-nen`, `Read` `references/rules.md` và `assets/nhac-nen_retailer.md` (chỉ là **mẫu**). Viết `prompt.md` mới theo khung đó và đúng các hàng của `script.md`: **cùng mốc giây, cùng hành động**, mỗi hàng một `Shot N (a–bs)`; **bỏ cột VO** (không câu thoại nào trong prompt; "tư vấn / giới thiệu" thành hành vi: nhìn, chạm, gật nhẹ; riêng nhân viên tư vấn được "nói" tua nhanh không tiếng như mẫu). Ảnh và thứ tự ảnh: theo hướng dẫn template.
2. Giữ đoạn `Audio:` của mẫu (chỉ nhạc, "No voice of any kind", "No sound effects", "Nobody's lips move") và các cụm không thoại / không SFX trong negative. Không có dòng Voice / Mix, không phụ đề, không chữ chèn (bỏ qua mọi ghi chú dựng / super). Cảnh bé uống: không có lốc.
3. Gộp và kiểm: `run_script` với `atelixx-growgold-nhac-nen/scripts/assemble_prompt_json.py`, args `prompt.md --silent --final --product 4pack-drink --duration 15 --limit <Giới hạn trong yêu cầu>`. Sửa tới khi không còn ERROR (mẫu Retailer dài, gần sát giới hạn: nếu vượt, rút gọn các đoạn Acting / Camera style / lời tả nhát trước, không bỏ khối sản phẩm, kích thước, Audio). Script in chuỗi cuối giữa `BEGIN/END FINAL PROMPT` và dòng `REFERENCE ORDER`.
4. **`generate_voice` (gọi TRƯỚC):** `segments` = nguyên object JSON ở Step 4. Lỗi `INVALID_PARAMS` thì sửa `segments` và gọi lại (tối đa 3 lần); lỗi khác: vẫn gọi `generate_video`.
5. **`generate_video` (gọi SAU CÙNG):** `prompt` = nguyên văn chuỗi giữa `BEGIN FINAL PROMPT` và `END FINAL PROMPT` (không sửa, không thêm dòng); `referenceImageIds` = các id trong dòng `REFERENCE ORDER`, đúng thứ tự. Nếu tool báo prompt quá dài hoặc id sai: sửa rồi gọi lại (tối đa 3 lần cho lỗi tham số).

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates (V2 edition) |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `references/vo.md` | every rule about the words and the voice |
| `scripts/compose.py` + `assets/pools.json` | the composer: shot library (open, sell, pay, claim_point, point_pack, packshot, drink, cta, each with a no-face version), VO lines, templates |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut, and the voice speed (`voice.json`) |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/vo_segments.py` | VO column → `segments` for `generate_voice` |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | a checked example script |
