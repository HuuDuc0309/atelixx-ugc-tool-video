---
name: atelixx-growgold-ugc-v2
description: Writes the SCRIPT (a second-by-second table with a VO column) for a 15s vertical UGC video for Abbott Grow Gold 180ml, voice-over version (V2) - one continuous clip of real moments between a mother and her kindergarten child at home, the lốc 4 only, nobody speaks on screen. The VO column becomes a voice with the generate_voice tool and is mixed over a music-only video, so every line stays inside its own cut. Case A the customer note is the VO; case B a varied script composed by scripts/compose.py. Covers the child's age (never an age in the VO), TikTok claim wording, brand written as spoken (A bot gờ râu gôn), scale and count checks, and scripts/vo_segments.py (VO column to generate_voice segments). The prompt step is the skill atelixx-growgold-nhac-nen. Use for UGC V2, UGC giọng đọc ngoài, VO ghép ngoài. Not for the older UGC with on-screen speech (atelixx-growgold-ugc), store videos or promo oneshots.
---

# Atelixx Grow Gold · UGC V2 (mother and child, music-only video + outside voice-over): the script

Produces the shot plan and the VO text for one continuous, warm UGC clip: about 7 cuts in 15s, real speed, nobody talking or looking into the lens, the lốc 4 whole and to scale, the drink shot with only the child's carton. **One clip, one gen, lốc 4 only.** The video model never speaks Vietnamese here: the words are a separate voice-over (ElevenLabs, called by the `generate_voice` tool) that the system lays over the finished video, with the music ducked under it.

Replies and spoken lines are Vietnamese; camera terms may stay in English (MS, CU, slider). Keep replies short.

**Read before writing:** `references/format.md` (this template). `references/core-rules.md` (rules shared by all Grow Gold templates, V2 edition) is the stricter source when it disagrees with the "Quy tắc" text in the user prompt: read it once.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-ugc-v2/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (`script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args must not contain `/` or `\`; rewrite them ("24/7" → "24 7"). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.

## Step 0: Mode

The customer note (`Ghi chú thêm của khách`) reads as spoken lines, a caption or a slogan → **mode A, the note is the VO** (the customer's words go into the VO column in their order; only fit-to-duration edits). No note, or a plain preference ("vui hơn", "ấm áp") → **mode B**, use the preference only to pick use cases and mood. Say the mode in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt.
2. **Format:** `4pack` (lốc 4 only, the template's fixed reference). The drink shot shows only the child's own carton, never the lốc.
3. **Duration:** the template's duration (15) and TikTok. Faces: the composer mixes shots with faces and shots framed below the chin; leave `--faceless` off.
4. **Use case:** the field `Cảnh bé muốn có` (if chosen) already holds a `--must` list of shot ids: pass it as `--must <value>`; empty → leave it to compose.py. `Điểm muốn nhấn` holds a claim id: `--claim <value>`; empty → leave it out.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order (speaker `VO:`); build the shots around them with this template's roles (`references/format.md`), the same table layout as compose.py prints, ≥ 2 different claims, one packshot ≥ 2s, a closing CTA cut.

**Mode B:**
```
python3 scripts/compose.py --duration 15 --format 4pack --date <today> [--claim <id>] [--must id,id] [--avoid id,id] [--template A|B|C] [--seed N]
```
Every cut gets the whole seconds its own line needs (≤ 3.5 spoken syllables per second, 0.5s silent tail on the last cut); the VO is condensed until it fits. Write the printed variant (its header lines + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken, "sữa gờ râu gôn" first
python3 scripts/check_script.py script.md --type ugc --format 4pack --duration 15 --date <today>
```
Fix every ERROR (edit `script.md` with `write_scratch`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly one lốc 4 in the whole video, a hand in every product shot, front only, no macro, no orbit, no product at the lens; the drink shot has no lốc.
2. **Platform layer:** TikTok wording (core-rules §3). The mother's experience lines stay on habit, taste and convenience; never a personal result.
3. **Two different claims** from the menus, in two lines and two cuts, worded differently from the last script. The child reads as a kindergarten child and the VO never states an age (Nghị định 100/2014).
4. **Commercial standard:** brand spoken early, product on screen ≥ 40%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, gift, sales number, offer, trend or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **VO fits every cut** (`scripts/pace.py` counts DHA = 3, Canxi = 2). Digits are fine in the VO; a claim number stays the approved one.

## Step 4: The voice-over segments

```
python3 scripts/vo_segments.py script.md
```
It reads the VO column (after phonetic.py) and prints the JSON between `===== BEGIN SEGMENTS =====` and `===== END SEGMENTS =====`: one segment per spoken line (a line that runs over a `↳` row, or a claim split with "…", is one segment), `pauseAfterSec` = the silence that keeps the next line on its own cut, DHA / D3 / K2 spelled the way they are read. Digits stay as written ("27/12", "20%": the voice reads them). The template may play the voice faster than natural (`voice.json` in the scratch folder, read by the script): the pauses already allow for it, and the lines keep the lengths above, so a faster voice leaves some silence. Exit 1 = fix the VO column (a line over 500 characters, more than 20 lines, a voice that would not fit the video) and run `phonetic.py` / `vo_segments.py` again. You may merge two short neighbouring lines or lower a pause, but never change a word of the spoken text.

## Step 5: Hand-off

Next, as the template instructions say: write the music-only prompt with the skill `atelixx-growgold-nhac-nen` (same cut seconds, no VO in it), then call `generate_voice` with the printed segments and `generate_video` with the assembled prompt, each exactly once. Never put a spoken line into the video prompt. `generate_voice` is asynchronous: it only accepts the lines and returns `{ ok: true, accepted: true, audioId }` at once (no duration or cost); do not wait for it or use its result, and if it errors still call `generate_video`.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates (V2 edition) |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: shot library (hook, moment, drink, packshot, cta, each with a no-face version), VO lines, templates |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/vo_segments.py` | VO column → `segments` for `generate_voice` |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | a checked example script |
