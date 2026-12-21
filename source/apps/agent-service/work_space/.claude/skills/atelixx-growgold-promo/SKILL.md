---
name: atelixx-growgold-promo
description: Writes the script and then the ONE video prompt for a 12s vertical oneshot Promo video for Abbott Grow Gold 180ml - one continuous shot, one gen, the lốc 4 - in two branches - A gift (one shot around the child's gift, the child uses it while the lốc 4 stands beside it) and B voucher (one shot at the store counter, the staff holds the pack, a plain blank voucher card, a hand-over to a mother). Shop VO closing on the cart, every beat sized to its line. Never invents the gift, voucher amount, condition or stock; TikTok claim wording; brand written as spoken (gờ râu gôn); scale and oneshot continuity checked; the prompt, the product lock and the "Negative prompt:" line are merged into one string. Use for "kịch bản promo", "video tặng quà", "tặng voucher", "oneshot quà tặng", "voucher tại cửa hàng". Not for store advice videos (atelixx-growgold-retailer) or UGC (atelixx-growgold-ugc).
---

# Atelixx Grow Gold · Promo oneshot (gift or voucher, 12s): script, then one prompt

Produces a 12-second, one-shot script built around one promo, then the single video prompt for it: a gift (reveal, use, milk moment, packshot) or a voucher at the store (assistant lifts the product, voucher card, hand-over, packshot), all in a single camera move. The milk is in frame from the first second and ends front-on next to the gift or the voucher. **One clip, one gen, the lốc 4.**

Replies and spoken lines are Vietnamese; the video prompt is English (Vietnamese only inside the quoted spoken lines and printed packaging text).

**Read before writing:** `references/core-rules.md` (rules shared by all Grow Gold templates; in the tool the same text is already in the user prompt as "Quy tắc", so you may skip reading the file) and `references/format.md` (this template, both branches). When they disagree, the stricter rule wins.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-promo/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (names like `script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args (gift, condition, deal, shop) must not contain `/` or `\`; rewrite them ("mua 2/4 hộp" → "mua 2 4 hộp", numbers as words in the VO anyway). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.
- The audio lines (music, voice, mix) stay in the prompt as the standard prompt has them; no subtitles, no on-screen text, no edit instructions (supers / "dựng" notes, the voucher amount and the gift condition on screen are for the human only, never in the prompt).

## Step 0: Mode and branch

The customer note reads as spoken lines, a caption or a slogan → **mode A, the note is the VO**. No note, or a plain preference → **mode B**. The branch comes from the template instructions: **gift** (`--gift`) or **voucher** (`--deal`, no gift). Say mode and branch in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt. **Format:** `4pack` always (the fixed reference is a lốc; the lốc stands beside the gift or the voucher, nobody drinks from it). **Duration / platform:** 12s, TikTok.
2. **Gift branch:** `--gift "<gift name as typed>"`, the name goes into the VO exactly as typed (lower-case it mid-sentence). The gift is "tặng kèm khi mua" or a "cơ hội nhận trên live" (the field says which): pass `--condition "<the typed condition> <that choice>"`; a live / draw gift is a chance ("săn quà", "cơ hội nhận"), never "tặng". Never invent a condition, a deadline or "quà có hạn".
3. **Voucher branch:** `--deal "<amount as typed, in words>"`, e.g. `giảm năm mươi nghìn`; no amount typed → `--deal "ưu đãi"` (the voucher is "voucher ưu đãi", no number). Voucher text on the card is never in the prompt.
4. **Shop name:** only the one the customer typed (field `Tên cửa hàng`) → `--shop "<name>"`; none → "shop em". Never read a name from an image you cannot see.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order; build the beats around them (`references/format.md`). Fit-to-duration edits only. Keep the oneshot: four beats in one camera move.

**Mode B:**
```
python3 scripts/compose.py --duration 12 --format 4pack --date <today> --gift "<gift>" --condition "<condition + choice>" [--shop "<name>"] [--variants 1] [--seed N]     # gift branch
python3 scripts/compose.py --duration 12 --format 4pack --date <today> --deal "<amount or ưu đãi>" [--shop "<name>"] [--seed N]                                    # voucher branch
```
The gift picks the scenario (balo, xe, xephinh, tomau; anything else → goiqua with the gift's name in the actions: adjust them to how that gift is used). `--deal` without `--gift` → the voucher scenario at the counter. The composer sizes each beat to its line and condenses the VO until it fits.

Write the result (header from `assets/script_template.md` + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken in the VO column
python3 scripts/check_script.py script.md --type promo --format 4pack --duration 12 --date <today> [--deal "<deal>"]
```
Fix every ERROR (edit `script.md`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on. Use "gói quà", never "hộp quà" (the checker and the model read "hộp" as the product).

## Step 3: Rules that never bend

1. **Scale and count first:** exactly four cartons in one lốc, a scale anchor (a whole hand) in every product beat, front only, no macro, no orbit, no product at the lens. The gift must be clearly bigger than the pack or kept at a clear distance from it.
2. **Platform layer:** TikTok wording (core-rules §3), buying only in the app. "Quà có hạn" and any condition only when the customer typed it.
3. **Two different claims** from the menus, in two beats, plus **one specific promo**: the gift (quà tặng / tặng kèm + its name, or săn quà / cơ hội nhận for a live gift), the voucher, or the customer's deal. "Đang có ưu đãi" alone does not count.
4. **Commercial standard:** brand spoken early, product on screen ≥ 60%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, gift, voucher amount, sales number, offer, trend or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **VO fits every beat** (`scripts/pace.py` counts DHA = 3, Canxi = 2), 0.5s silent at the end.

## Step 4: Write the prompt (`prompt.md`)

The prompt sent to the video model is **one string** = the creative prompt + the product lock + one line "Negative prompt: …". You write the creative prompt and the negative list; the product lock is rendered by the script (never retype or paraphrase it).

1. `Read` the example for the branch: `assets/standard_prompt_qua-tang.md` (gift) or `assets/standard_prompt_voucher.md` (voucher). It is an **example**, not a file to copy. Keep its block order and its fixed phrases ("The product (Image N)", "Size, identical in every shot", "never grows", `Beat N (a–bs)` labels that cover the whole 12 seconds, Look / Music / Voice / Mix). Replace the beat content with this run's script: camera move, action with the scale anchor, the VO line in Vietnamese in quotes, and for the last beat the closing state.
2. **Image numbering.** The references table at the top of `prompt.md` has one row per image you will send: `| Image N | <id> | <role> |`, N = 1..K = **the exact order of `referenceImageIds`** you pass to `generate_video`. Gift branch: Image 1 = the customer's gift image, Image 2 = `fixed:product_pack` ("the 4-pack: design only"), Image 3 = `fixed:hand_pack` ("size reference: …"), Image 4 = the child (only if uploaded). Voucher branch: Image 1 = the store, Image 2 = the staff, Image 3 = `fixed:product_pack`, Image 4 = `fixed:hand_pack`, Image 5 = the mother (only if uploaded). Use the ids exactly as in the user prompt, and for fixed ids the `role` given there. Keep the role words "design only" and "size reference": the script binds the product lock to them. Every image in the table must get a sentence in the prompt that says what it is for.
3. **Customer images you cannot see** (gift, store, staff, child, mother): never describe their looks, colours, prints, characters, signs or uniforms. The gift is named by its plain category and the customer's own words ("a child's backpack", "a ride-on bike") plus "exactly as in Image 1 in every moment"; people and the store are "exactly as in Image N". Without a child / mother image: the generic description from the standard prompt, the same words in every beat. Skip optional images that were not uploaded and renumber the table.
4. **Length.** The final string must be ≤ the limit in the user prompt (`Giới hạn: prompt tối đa N ký tự`; if absent use 15000). Typical size: creative 4,800–5,300 + lock 3,500 + negative 1,700–1,900 ≈ 10,000–10,700 characters.
5. Write it: `write_scratch { path: "prompt.md", content: ... }`. Required headings: `## PROMPT` (one fenced block), `## NEGATIVE PROMPT` (one fenced block), the references table.

Then assemble and check:
```
python3 scripts/assemble_prompt_json.py prompt.md --product 4pack --final --duration 12 --limit <N>
```
It prints `REFERENCE ORDER`, WARN / ERROR lines and, when there is no ERROR, the final string between `===== BEGIN FINAL PROMPT =====` and `===== END FINAL PROMPT =====`. Fix every ERROR in `prompt.md` and rerun (typical ERRORs: no size anchor in a beat, a banned term such as "two" / "pair" / "case", timeline not adding up to 12, over the limit).

## Step 5: Hand-off

Call `generate_video` **once**: `prompt` = the text between the BEGIN / END markers, verbatim (no edits, no extra lines), `referenceImageIds` = the ids in the `REFERENCE ORDER` line, in that order. Do not pass duration or ratio (the template sets them). Then 1–2 Vietnamese sentences to the customer; never show the prompt, ids, file names or model names.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates |
| `references/format.md` | this template: both branches, beats, oneshot rules, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: gift scenarios × 4 beats, the voucher scenario, lines |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/assemble_prompt_json.py` + `assets/prompt_presets/` | checks the prompt and builds the single final string (`--final`) with the product lock from the preset |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/standard_prompt_qua-tang.md` / `assets/standard_prompt_voucher.md` | example prompts (gift / voucher, 12s) |
| `assets/reference_guide.md` | which reference images each branch uses, in order |
| `assets/examples/` | checked example scripts |
