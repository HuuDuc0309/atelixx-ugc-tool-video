---
name: atelixx-growgold-ugc
description: Writes the script and then the ONE video prompt for a 15s vertical UGC (creator-style) video for Abbott Grow Gold 180ml - one clip, one product format (one loose carton with a straw by default, or the lốc 4 with --format 4pack). A mother at home talks to her phone camera, intercut with use cases (drinking, school run, outings, active play), mom VO. Case A the client note is the VO; case B a varied script composed from the references by scripts/compose.py. Covers the child's age (reads as a kindergarten child, never an age in the VO), experience lines that never claim a result, TikTok claim wording, brand written as spoken (A bot gờ râu gôn), scale and count checks, and how the prompt, the product lock and the "Negative prompt:" line are merged into one string. Use for "kịch bản UGC", "mẹ ở nhà với bé", "review kiểu creator", "use case uống sữa đi học đi chơi", "VO mẹ 15s". Not for store videos (atelixx-growgold-retailer) or gift / voucher oneshots (atelixx-growgold-promo).
---

# Atelixx Grow Gold · UGC (mom at home with her child): script, then one prompt

Produces the script for a creator-style video and then the single video prompt for it: the mother speaks to her phone, the child drinks, goes to school, plays and goes out, and the carton gets a clean packshot. It reads as real but stays a commercial: product legible and to scale, one claim pair, a cart CTA. **One clip, one gen, one product format.**

Replies and spoken lines are Vietnamese; the video prompt is English (Vietnamese only inside the quoted spoken lines and printed packaging text).

**Read before writing:** `references/core-rules.md` (rules shared by all Grow Gold templates; in the tool the same text is already in the user prompt as "Quy tắc", so you may skip reading the file) and `references/format.md` (this template). When they disagree, the stricter rule wins.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-ugc/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (names like `script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args (shop, deal) must not contain `/` or `\`; rewrite them ("24/7" → "24 7"). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.
- The audio lines (music, voice, mix) stay in the prompt as the standard prompt has them; no subtitles, no on-screen text, no edit instructions (supers / "dựng" notes are for the human only, never in the prompt).

## Step 0: Mode

The customer note (`Ghi chú thêm của khách`) reads as spoken lines, a caption or a slogan → **mode A, the note is the VO**. No note, or a plain preference ("vui hơn", "ấm áp") → **mode B**, use the preference only to pick use cases and mood. Say the mode in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt (run `season.py --date <today>` only if you want the season line).
2. **Format:** `single` (the fixed reference is one carton). A shop name only when the customer typed it; none → "shop em".
3. **Duration / platform:** the template's duration (15) and TikTok.
4. **Use case:** the field `Cảnh bé muốn có` (if the customer chose one) already holds a `--must` list of shot ids: pass it as `--must <value>`; empty → leave it to compose.py.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order; build the shots around them with this template's roles (`references/format.md`). Fit-to-duration edits only.

**Mode B:**
```
python3 scripts/compose.py --duration 15 --format single --date <today> [--claim <id>] [--must id,id] [--avoid id,id] [--template A|B|C|D] [--seed N]
```
`--format single|4pack`: one format for the whole video (default `single`). Use cases never repeat a kind. Every cut gets the whole seconds its own line needs (≤ 3.5 spoken syllables per second, 0.5s silent tail on the last cut); the VO is condensed until it fits.

Write the result (header from `assets/script_template.md` + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken in the VO column
python3 scripts/check_script.py script.md --type ugc --format single --duration 15 --date <today>
```
Fix every ERROR (edit `script.md`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly one carton in the whole video, a hand (or a backpack much taller than it) in every product shot, front only, no macro, no orbit, no product at the lens.
2. **Platform layer:** TikTok wording (see core-rules §3). The mother's experience lines stay on habit, taste and convenience; never a personal result.
3. **Two different claims** from the menus, in two lines and two cuts, worded differently from the last script. The child reads as a nursery / kindergarten child and the VO never states an age (Nghị định 100/2014).
4. **Commercial standard:** brand spoken early, product on screen ≥ 40%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, gift, sales number, offer, trend or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **VO fits every cut** (`scripts/pace.py` counts DHA = 3, Canxi = 2).

## Step 4: Write the prompt (`prompt.md`)

The prompt sent to the video model is **one string** = the creative prompt + the product lock + one line "Negative prompt: …". You write the creative prompt and the negative list; the product lock is rendered by the script (never retype or paraphrase it).

1. `Read` `assets/standard_prompt.md`: it is an **example**, not a file to copy. Keep its block order and its fixed phrases ("The product (Image N)", "Size, identical in every shot", "never grows", `Shot N (a–bs)` labels that cover the whole duration, Look / Music / Voice / Mix). Replace the shot content with this run's script, shot by shot: size, camera move, action with the scale anchor, the VO line in Vietnamese in quotes with a speaker label, and an "End:" state.
2. **Image numbering.** The references table at the top of `prompt.md` has one row per image you will send: `| Image N | <id> | <role> |`, N = 1..K = **the exact order of `referenceImageIds`** you pass to `generate_video`. Use the template's order (fixed images first, then the customer's images), the ids exactly as in the user prompt, and for fixed ids the `role` given there. Keep the role words "design only" (product row) and "size reference" (hand row): the script binds the product lock to them. Every image in the table must get a sentence in the prompt that says what it is for ("Image 4"…).
3. **Customer images you cannot see** (mother, child): never describe their looks. With the image: "the mother is the woman from Image 4: face, hair and clothing exactly as in Image 4" (same for the child, shown as a kindergarten child who walks steadily). Without the image: the generic description from the standard prompt, the same words in every shot. Never pass an id that is not in the list; skip optional images that were not uploaded and renumber the table.
4. **Length.** The final string must be ≤ the limit in the user prompt (`Giới hạn: prompt tối đa N ký tự`; if absent use 15000). Typical size: creative 5,500 + lock 3,300 + negative 1,500 ≈ 10,400 characters.
5. Write it: `write_scratch { path: "prompt.md", content: ... }`. Required headings: `## PROMPT` (one fenced block), `## NEGATIVE PROMPT` (one fenced block), the references table.

Then assemble and check:
```
python3 scripts/assemble_prompt_json.py prompt.md --product single --final --duration 15 --limit <N>
```
(`--product 4pack` for `--format 4pack`.) It prints `REFERENCE ORDER`, WARN / ERROR lines and, when there is no ERROR, the final string between `===== BEGIN FINAL PROMPT =====` and `===== END FINAL PROMPT =====`. Fix every ERROR in `prompt.md` and rerun (typical ERRORs: no size anchor in a shot, a banned term such as "lốc"/"case"/"three", timeline not adding up to 15, over the limit; if over the limit shorten the shots' wording first, then use `--lock compact` which is already the default).

## Step 5: Hand-off

Call `generate_video` **once**: `prompt` = the text between the BEGIN / END markers, verbatim (no edits, no extra lines), `referenceImageIds` = the ids in the `REFERENCE ORDER` line, in that order. Do not pass duration or ratio (the template sets them). Then 1–2 Vietnamese sentences to the customer; never show the prompt, ids, file names or model names.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: shot library (hook, use, packshot, cta), mom lines, templates; `--format single\|4pack` |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/assemble_prompt_json.py` + `assets/prompt_presets/` | checks the prompt and builds the single final string (`--final`) with the product lock from the preset |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/standard_prompt.md` | example prompt (one clip, 15s, one loose carton) |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | a checked example script |
