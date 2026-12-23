---
name: atelixx-growgold-retailer-v2
description: Writes the SCRIPT (a second-by-second table with a VO column) for a 15s vertical fast-cut Retailer video for Abbott Grow Gold 180ml, voice-over version (V2) - a store counter with only the shop assistant and one mother (selling, silent time-lapse advising, paying, the lốc 4, a fingertip on the 20% calcium shield, packshot) intercut with a kindergarten child drinking the milk. Nobody speaks on screen; the VO column becomes a voice with the generate_voice tool and is mixed over a music-only video. Case A the customer note is the VO; case B a varied script composed by scripts/compose.py. Keeps count and scale, observational off-angle camera, no extra customers, brand written as spoken (A bot gờ râu gôn), claims from the menus, and scripts/vo_segments.py (VO column to generate_voice segments). The prompt step is the skill atelixx-growgold-nhac-nen. Use for Retailer V2, VO ghép ngoài tại quầy. Not for the older retailer with on-screen speech (atelixx-growgold-retailer), UGC or promo oneshots.
---

# Atelixx Grow Gold · Retailer V2 (fast-cut store counter, music-only video + outside voice-over): the script

Produces the second-by-second shot plan and the VO text for a fast-cut Retailer video: about 7 cuts in 15s, energetic and professional, nobody looking into the lens, the assistant talking only silently in time-lapse. It prevents the usual generation failures: wrong count, wrong size, the pack in a drink shot, lip-sync, frontal set-ups, jump cuts (two cuts from the same spot) and made-up extra customers. **One clip, one gen, lốc 4.** The video model never speaks Vietnamese here: the words are a separate voice-over (ElevenLabs, called by the `generate_voice` tool) that the system lays over the finished video, with the music ducked under it.

Replies and spoken lines are Vietnamese; camera terms may stay in English (MS, CU, slider). Keep replies short.

**Read before writing:** `references/format.md` (this template). `references/core-rules.md` (rules shared by all Grow Gold templates, V2 edition) is the stricter source when it disagrees with the "Quy tắc" text in the user prompt: read it once.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-retailer-v2/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Script files you write go to the run's scratch folder with `write_scratch` (`script.md`, `prompt.md`) and are passed as a bare name. Nothing is ever written into the skill folder.
- Free-text args (shop, deal) must not contain `/` or `\`; rewrite them ("24/7" → "24 7"). Never pass a path other than a bare scratch file name.
- **Never ask the customer anything.** Intake is already in the user prompt (fields, note, image list, limits, today's date). Missing details → the defaults below; unknown → leave out, never invent.
- Today's date = the `Hôm nay:` line; pass it as `--date YYYY-MM-DD` to every script that takes it.

## Step 0: Mode

The customer note reads as spoken lines, a caption or a slogan → **mode A, the note is the VO** (the customer's words go into the VO column in their order; only fit-to-duration edits). No note, or a plain preference → **mode B**. Say the mode in the script header.

## Step 1: Intake without asking

1. **Date:** from the user prompt.
2. **Format:** `4pack` (always). **Shop name:** only the one the customer typed (`--shop "<name>"`; the VO says that name); empty → no name, the assistant says "shop em". Never guess a name from an image. **Deal:** only the exact words the customer typed (`--deal "<words>"`, numbers as words in the VO); empty → no deal line. Never invent a price, gift or offer.
3. **Duration / platform:** the template's duration (15) and TikTok. Faces: the composer mixes shots with faces and shots framed below the chin; leave `--faceless` off.
4. **Claim:** `Điểm muốn nhấn` holds a claim id → `--claim <value>`; empty → leave it out.

## Step 2: Build the script

**Mode A:** the customer's words go into the VO column in their order (speaker `VO:`); build the shots around them with this template's roles (`references/format.md`): roughly one line per 1–2 cuts, the 20% point under the calcium line, the packshot under the second claim; the same table layout as compose.py prints.

**Mode B:**
```
python3 scripts/compose.py --duration 15 --format 4pack --date <today> [--shop "<name>"] [--deal "<exact deal>"] [--claim <id>] [--must id,id] [--avoid id,id] [--template A|B|C] [--seed N]
```
It picks the shots from `assets/pools.json` (open, sell, pay, claim_point, point_pack, packshot, drink, cta) and writes the VO (speaker `VO:`). A `↳` row carries a line across cuts. Every cut ≤ 3s, the last ≤ 4s; each line ≤ 3.5 spoken syllables per second, 0.5s silent at the end. Advising shots: "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng"; real-speed shots have no talking. Write the printed variant (its header lines + the table) to `script.md` with `write_scratch`, then:
```
python3 scripts/phonetic.py --file script.md          # brand as spoken, "sữa gờ râu gôn" first
python3 scripts/check_script.py script.md --type retailer --format 4pack --duration 15 --date <today> [--shop "<name>"] [--deal "<deal>"]
```
Fix every ERROR (edit `script.md` with `write_scratch`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on. If the customer typed a deal and no VO line says it, compose again with another `--seed` (at most 3 tries) or rewrite one line to say exactly the customer's words.

## Step 3: Rules that never bend

1. **Scale and count first:** exactly one lốc 4 in the store shots, a hand in every product shot, front only, no macro, no orbit, no product at the lens; the drink cutaway has no lốc.
2. **Platform layer:** TikTok wording (core-rules §3): buying only in the app (giỏ hàng, góc trái), no "nhất / số 1", no age.
3. **Two different claims** from the menus, in two lines and two cuts, worded differently from the last script.
4. **Commercial standard:** brand spoken early, product on screen ≥ 50%, a packshot ≥ 2s, the product in the end frame with space for the logo and CTA.
5. **Nothing invented:** no price, voucher amount, sales number, offer, trend or shop name the customer did not give. Claims outside the menus → mark [CẦN DUYỆT] in the script header (never in the prompt).
6. **People:** only the assistant and the one mother in the store, never other customers; nobody looks into the lens; no store shot is straight-on; every hard cut changes the setup (`check_script.py` errors on a jump cut).
7. **VO fits every cut** (`scripts/pace.py` counts DHA = 3, Canxi = 2). No digits in the VO: numbers as words.

## Step 4: The voice-over segments

```
python3 scripts/vo_segments.py script.md
```
It reads the VO column (after phonetic.py) and prints the JSON between `===== BEGIN SEGMENTS =====` and `===== END SEGMENTS =====`: one segment per spoken line (a line that runs over a `↳` row, or a claim split with "…", is one segment), `pauseAfterSec` = the silence that keeps the next line on its own cut, DHA / D3 / K2 spelled the way they are read. Exit 1 = fix the VO column (a digit left, a line over 500 characters, more than 20 lines) and run `phonetic.py` / `vo_segments.py` again. You may merge two short neighbouring lines or lower a pause, but never change a word of the spoken text.

## Step 5: Hand-off

Next, as the template instructions say: write the music-only prompt with the skill `atelixx-growgold-nhac-nen` (same cut seconds, no VO in it), then call `generate_voice` with the printed segments and `generate_video` with the assembled prompt, each exactly once. Never put a spoken line into the video prompt. `generate_voice` is asynchronous: it only accepts the lines and returns `{ ok: true, accepted: true, audioId }` at once (no duration or cost); do not wait for it or use its result, and if it errors still call `generate_video`.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates (V2 edition) |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `scripts/compose.py` + `assets/pools.json` | mode B composer: shot library (open, sell, pay, claim_point, point_pack, packshot, drink, cta, each with a no-face version), VO lines, templates |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/phonetic.py` | brand written as spoken in the VO |
| `scripts/vo_segments.py` | VO column → `segments` for `generate_voice` |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/examples/` | a checked example script |
