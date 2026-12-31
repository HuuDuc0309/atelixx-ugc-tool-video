---
name: atelixx-growgold-promo-v2
description: Writes the SCRIPT (a beat-by-beat table with a VO column) for a 12s vertical oneshot Promo video for Abbott Grow Gold 180ml, voice-over version (V2), two branches - A gift (one continuous shot around the child's gift, the lốc 4 standing beside it) and B voucher (one continuous shot at the store counter, no voucher card in the picture). Nobody speaks on screen; the VO column becomes a voice with the generate_voice tool and is mixed over a music-only video. Uses the client's gift or voucher words exactly, never invents the gift, amount, condition or stock; a live-stream gift is a chance, never tặng; TikTok claim wording; brand written as spoken (gờ râu gôn); scale and oneshot continuity checked; scripts/vo_segments.py turns the VO column into generate_voice segments. The prompt step is the skill atelixx-growgold-nhac-nen. Use for Promo V2, quà tặng hoặc voucher giọng đọc ngoài. Not for the older promo with spoken lines (atelixx-growgold-promo), retailer or UGC.
---

# Atelixx Grow Gold · Promo V2 (gift or voucher oneshot, 12s, music-only video + outside voice-over): the script

Produces the script and the VO text for a 12-second one-shot promo: a gift (reveal, use, milk moment, packshot) or a voucher at the store (assistant lifts the pack, rings it up, hand-over, packshot), all in a single camera move, the lốc 4 in frame from the first second. **One clip, one gen, lốc 4.** The video model never speaks Vietnamese here: the words are a separate voice-over (ElevenLabs, called by the `generate_voice` tool) that the system lays over the finished video, with the music ducked under it.

Replies and spoken lines are Vietnamese; camera terms may stay in English (MS, CU, slider). Keep replies short.

**Read before writing:** `references/format.md` (this template; the branch the template instructions name). `references/core-rules.md` (rules shared by all Grow Gold templates, V2 edition) is the stricter source when it disagrees with the "Quy tắc" text in the user prompt: read it once.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-promo-v2/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (`script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args (gift, condition, deal, shop) must not contain `/` or `\`; rewrite them ("24/7" → "24 7"). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.

## Step 0: Mode and branch

The customer note reads as spoken lines, a caption or a slogan → **mode A, the note is the VO**; no note, or a plain preference → **mode B**. The template instructions name the branch: **gift** (`--gift`, the child's gift) or **voucher** (`--deal`, no `--gift`). Say mode and branch in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt. **Format:** `4pack` (the lốc 4 stands beside the gift / on the counter; nobody drinks from it).
2. **Gift branch:** the gift is the customer's exact name (`--gift "<name>"`), never swapped; the condition only from the customer (`--condition "<words>"`). A gift that is a chance on a live-stream ("cơ hội nhận trên live") is spoken as "săn / cơ hội nhận", never "tặng". Say "gói quà", never "hộp quà".
3. **Voucher branch:** the amount is the customer's words, digits kept (`--deal "giảm 50.000đ"`, or `--deal "giảm năm mươi nghìn"` when they wrote it in words); empty → `--deal "ưu đãi"` (a general "voucher ưu đãi", no number). No voucher card, coupon or slip in the picture.
4. **Shop name:** only the one the customer typed (`--shop`); empty → "shop em". Duration 12, TikTok.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order (speaker `VO:`); build the four beats around them with this template's roles (`references/format.md`), the same table layout as compose.py prints; one specific promo named (the gift or the voucher), two different claims.

**Mode B:**
```
python3 scripts/compose.py --duration 12 --format 4pack --date <today> --gift "<gift>" --condition "<condition>" [--shop "<name>"]    # gift branch
python3 scripts/compose.py --duration 12 --format 4pack --date <today> --deal "<voucher in words>" [--shop "<name>"]                  # voucher branch (no --gift)
```
The gift picks the scenario (balo, xe, xephinh, tomau; anything else → goiqua with the gift's name in the actions: adjust them to how that gift is used). `--deal` without `--gift` → the voucher scenario at the counter. The composer sizes each beat to its line and condenses the VO until it fits. Write the printed variant (its header lines + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken
python3 scripts/check_script.py script.md --type promo --format 4pack --duration 12 --date <today> [--gift "<gift>"] [--deal "<deal>"]
```
Fix every ERROR (edit `script.md` with `write_scratch`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly one lốc 4, a hand in every product shot, front only, no macro, no orbit, no product at the lens; the gift is clearly bigger than a carton or set apart from it.
2. **Platform layer:** TikTok wording (core-rules §3): buying only in the app (giỏ hàng, góc trái), no "nhất / số 1", no age. "Quà có hạn" and the condition only when the customer gave them.
3. **One specific promo** is named (the gift, or the voucher) and **two different claims** from the menus (claim 1 at beat 2, claim 2 at beat 3).
4. **Commercial standard:** brand spoken early, product on screen ≥ 60%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, voucher amount, condition, stock, sales number or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **Oneshot:** four beats in one camera move, no cut; each beat's line fits its beat (≤ 3.5 spoken syllables per second, 0.5s silent at the end). Digits are fine in the VO; a claim number stays the approved one.

## Step 4: The voice-over segments

```
python3 scripts/vo_segments.py script.md
```
It reads the VO column (after phonetic.py) and prints the JSON between `===== BEGIN SEGMENTS =====` and `===== END SEGMENTS =====`: one segment per spoken line (a claim split with "…" over two beats is one segment), `pauseAfterSec` = the silence that keeps the next line on its own beat, DHA / D3 / K2 spelled the way they are read. Digits stay as written ("27/12", "20%": the voice reads them). The template may play the voice faster than natural (`voice.json` in the scratch folder, read by the script): the pauses already allow for it, and the lines keep the lengths above, so a faster voice leaves some silence. Exit 1 = fix the VO column (a line over 500 characters, more than 20 lines, a voice that would not fit the video) and run `phonetic.py` / `vo_segments.py` again. You may merge two short neighbouring lines or lower a pause, but never change a word of the spoken text.

## Step 5: Hand-off

Next, as the template instructions say: write the music-only prompt with the skill `atelixx-growgold-nhac-nen` (same beat seconds, no VO in it), then call `generate_voice` with the printed segments and `generate_video` with the assembled prompt, each exactly once. Never put a spoken line into the video prompt. `generate_voice` is asynchronous: it only accepts the lines and returns `{ ok: true, accepted: true, audioId }` at once (no duration or cost); do not wait for it or use its result, and if it errors still call `generate_video`.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates (V2 edition) |
| `references/format.md` | this template: both branches, beats, oneshot rules, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: gift scenarios × 4 beats, the voucher scenario, lines |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every beat |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/vo_segments.py` | VO column → `segments` for `generate_voice` |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | checked example scripts (gift, voucher) |
