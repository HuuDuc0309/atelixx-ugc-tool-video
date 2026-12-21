---
name: atelixx-growgold-retailer
description: Writes the script and then the ONE video prompt for a 15s vertical Retailer video for Abbott Grow Gold 180ml - one clip, one gen, the lốc 4 - a shop staff member at the counter holds the pack and advises a mother who came in to buy, intercut with a cutaway of a healthy kid playing, one staff VO. Case A the customer note is the VO; case B a varied script composed from the references by scripts/compose.py. Keeps the product count and scale right, hooks fit today's date, claims follow the TikTok layer and the brand menus, brand written as spoken (A bot gờ râu gôn), commercial standard checked, and the prompt, the product lock and the "Negative prompt:" line are merged into one string. Use for "kịch bản retailer", "brand tại cửa hàng", "nhân viên tư vấn tại quầy", "VO 15s cửa hàng". Not for UGC (atelixx-growgold-ugc) or gift / voucher oneshots (atelixx-growgold-promo).
---

# Atelixx Grow Gold · Retailer (staff at the counter + kid cutaway): script, then one prompt

Produces the second-by-second script for a Retailer video and then the single video prompt for it: the staff member advises a mother at the counter, the VO is the staff voice, and a cutaway of a healthy kid playing sits between the store shots. The script prevents the usual generation failures: wrong count, wrong size, VO too long, claims that break the platform rules, out-of-season hooks. **One clip, one gen, the lốc 4.**

Replies and spoken lines are Vietnamese; the video prompt is English (Vietnamese only inside the quoted spoken lines and printed packaging text).

**Read before writing:** `references/core-rules.md` (rules shared by all Grow Gold templates; in the tool the same text is already in the user prompt as "Quy tắc", so you may skip reading the file) and `references/format.md` (this template). When they disagree, the stricter rule wins.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-retailer/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (names like `script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args (shop, deal) must not contain `/` or `\`; rewrite them ("24/7" → "24 7"). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.
- The audio lines (music, voice, mix) stay in the prompt as the standard prompt has them; no subtitles, no on-screen text, no edit instructions (supers / "dựng" notes are for the human only, never in the prompt).

## Step 0: Mode

The customer note reads as spoken lines, a caption or a slogan → **mode A, the note is the VO**. No note, or a plain preference → **mode B**, use the preference only to pick actions and mood. Say the mode in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt.
2. **Format:** lốc 4 (`4pack`), always for this template (the fixed reference is a lốc). **Shop name:** only the one the customer typed (field `Tên cửa hàng`) → `--shop "<name>"` and spoken exactly; none → no name, the staff says "shop em". Never read a name from an image you cannot see.
3. **Duration / platform:** 15s and TikTok.
4. **Deal:** only the customer's own wording (field `Ưu đãi`) → `--deal "<exact words, numbers as words>"`; none → no deal line, never invent one.
5. **Emphasis:** the field `Điểm nhấn` (if chosen) holds a claim id → `--claim <value>`.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order; build the shots around them with this template's roles (`references/format.md`). Fit-to-duration edits only.

**Mode B:**
```
python3 scripts/compose.py --duration 15 --format 4pack --date <today> [--shop "<name>"] [--deal "<exact deal>"] [--claim <id>] [--must id,id] [--avoid id,id] [--template A|B|C|D] [--seed N]
```
It picks the hook, the cutaway, the advice action, the packshot and the CTA from `assets/pools.json`, the claim from the menu in the platform's wording, and a season line that fits today. Shots are never a fixed chain: only the counter, the roles and the commercial standard are fixed. Every cut gets the whole seconds its own line needs (≤ 3.5 spoken syllables per second, 0.5s silent tail on the last cut); the VO is condensed until it fits.

Write the result (header from `assets/script_template.md` + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken in the VO column
python3 scripts/check_script.py script.md --type retailer --format 4pack --duration 15 --date <today> [--shop "<name>"] [--deal "<deal>"]
```
Fix every ERROR (edit `script.md`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly four cartons in one lốc, a scale anchor (a whole hand) in every product shot, front only, no macro, no orbit, no product at the lens. No product, no milk in the kid cutaway.
2. **Platform layer:** TikTok wording (core-rules §3), buying only in the app.
3. **Two different claims** from the menus, in two lines and two cuts, worded differently from the last script.
4. **Commercial standard:** brand spoken early, product on screen ≥ 50%, a packshot ≥ 2s on the counter, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, gift, sales number, offer, trend or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **VO fits every cut** (`scripts/pace.py` counts DHA = 3, Canxi = 2).

## Step 4: Write the prompt (`prompt.md`)

The prompt sent to the video model is **one string** = the creative prompt + the product lock + one line "Negative prompt: …". You write the creative prompt and the negative list; the product lock is rendered by the script (never retype or paraphrase it).

1. `Read` `assets/standard_prompt.md`: it is an **example**, not a file to copy. Keep its block order and its fixed phrases ("The product (Image 3)", "Size, identical in every shot", "never grows", `Shot N (a–bs)` labels that cover the whole duration, Look / Music / Voice / Mix). Replace the shot content with this run's script, shot by shot: size, camera move, action with the scale anchor, the VO line in Vietnamese in quotes with a speaker label, and an "End:" state.
2. **Image numbering.** The references table at the top of `prompt.md` has one row per image you will send: `| Image N | <id> | <role> |`, N = 1..K = **the exact order of `referenceImageIds`** you pass to `generate_video`. Template order: Image 1 = the customer's store image, Image 2 = the customer's staff image, Image 3 = `fixed:product_pack` (role "the 4-pack: design only"), Image 4 = `fixed:hand_pack` (role "size reference: …"), then Image 5 = the mother, Image 6 = the child only if the customer uploaded them. Use the ids exactly as in the user prompt, and for fixed ids the `role` given there. Keep the role words "design only" and "size reference": the script binds the product lock to them. Every image in the table must get a sentence in the prompt that says what it is for.
3. **Customer images you cannot see** (store, staff, mother, child): never describe their looks, signs, colours or uniforms; point at the image ("the store exactly as in Image 1", "the staff member from Image 2: face, hair and uniform exactly as in Image 2"). The only appearance words you may use are the ones the customer typed. Without a mother / child image: the generic description from the standard prompt, the same words in every shot. Skip optional images that were not uploaded and renumber the table.
4. **Length.** The final string must be ≤ the limit in the user prompt (`Giới hạn: prompt tối đa N ký tự`; if absent use 15000). Typical size: creative 6,500 + lock 3,500 + negative 2,000 ≈ 12,100 characters.
5. Write it: `write_scratch { path: "prompt.md", content: ... }`. Required headings: `## PROMPT` (one fenced block), `## NEGATIVE PROMPT` (one fenced block), the references table.

Then assemble and check:
```
python3 scripts/assemble_prompt_json.py prompt.md --product 4pack --final --duration 15 --limit <N>
```
It prints `REFERENCE ORDER`, WARN / ERROR lines and, when there is no ERROR, the final string between `===== BEGIN FINAL PROMPT =====` and `===== END FINAL PROMPT =====`. Fix every ERROR in `prompt.md` and rerun (typical ERRORs: no size anchor in a shot, a banned term such as "two" / "three" / "pair", timeline not adding up to 15, over the limit; if over the limit shorten the shots' wording first).

## Step 5: Hand-off

Call `generate_video` **once**: `prompt` = the text between the BEGIN / END markers, verbatim (no edits, no extra lines), `referenceImageIds` = the ids in the `REFERENCE ORDER` line, in that order. Do not pass duration or ratio (the template sets them). Then 1–2 Vietnamese sentences to the customer; never show the prompt, ids, file names or model names.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: shot library (open, advise, broll, packshot, cta), lines, templates |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/assemble_prompt_json.py` + `assets/prompt_presets/` | checks the prompt and builds the single final string (`--final`) with the product lock from the preset |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/standard_prompt.md` | example prompt (15s, 5 cuts, lốc 4) |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | checked example scripts |
