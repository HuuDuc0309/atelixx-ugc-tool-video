---
name: atelixx-growgold-retailer-v2
description: Writes the SCRIPT (a second-by-second table with a VO column) for a 15s vertical fast-cut Retailer video for Abbott Grow Gold 180ml, voice-over version (V2) - a store counter with only the shop assistant and one mother (selling, silent time-lapse advising, paying, the lốc 4, a fingertip on the 20% calcium shield, packshot) intercut with a kindergarten child drinking the milk. Nobody speaks on screen; the VO column becomes a voice with the generate_voice tool and is mixed over a music-only video. A varied script composed by scripts/compose.py, then the agent polishes its SOFT lines (hook, season, proof, CTA) so they sound natural and carry the useful part of the customer note (promo dates, a new flavour, the shop's place), while the HARD lines never change (claims, brand spelling, shop name and deal typed by the customer, picture, seconds, every rule). Keeps count and scale, observational off-angle camera, no extra customers, brand spoken as "sữa grow gold", claims from the menus, and scripts/vo_segments.py (VO column to generate_voice segments). The prompt step is the skill atelixx-growgold-nhac-nen. Use for Retailer V2, VO ghép ngoài tại quầy. Not for the older retailer with on-screen speech (atelixx-growgold-retailer), UGC or promo oneshots.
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

## Step 0: The customer note

One way to write the script: compose it with `scripts/compose.py` (Step 2), then polish its soft lines (Step 2b). The `Ghi chú thêm của khách` line is **information to use, not text to paste**: take its useful meaning, say it in your own natural words inside the soft lines, never copy a whole pasted paragraph or caption as the VO (the shop name and the deal typed in their own fields are the only words kept verbatim). When the note is clear it may also steer the composer (`--must` / `--avoid` / `--claim` / `--template`). Triage, silently (never ask or tell the customer):

| The note says | Do |
|---|---|
| Promo and its deadline, a new product / flavour, a shop event, the shop's area or trait, how they want to be addressed, a specific message | **Use** (must reach the VO, in a soft line) |
| Greeting, joke, rambling, nonsense, talk to the bot, spam, insults, anything not about the product | **Ignore** |
| Useful but breaks a rule ("tốt nhất", a health claim outside the menus, an age, an absolute price, a gift condition, a count word like "hai"/"đôi") | Say it legally if you can; else drop that part and write `[CẦN DUYỆT: ...]` in the header |
| Mixed | Keep only the useful part |

Never invent details or numbers beyond what the customer wrote; numbers and dates are spoken as words. Four worked examples (before / after, used / dropped): `assets/rewrite_guide.md`.

## Step 1: Intake without asking

1. **Date:** from the user prompt.
2. **Format:** `4pack` (always). **Shop name:** only the one the customer typed (`--shop "<name>"`; the VO says that name); empty → no name, the assistant says "shop em". Never guess a name from an image. **Deal:** only the exact words the customer typed (`--deal "<words>"`, numbers as words in the VO); empty → no deal line. Never invent a price, gift or offer.
3. **Duration / platform:** the template's duration (15) and TikTok. Faces: the composer mixes shots with faces and shots framed below the chin; leave `--faceless` off.
4. **Claim:** `Điểm muốn nhấn` holds a claim id → `--claim <value>`; empty → leave it out.

## Step 2: Build the script

```
python3 scripts/compose.py --duration 15 --format 4pack --date <today> [--shop "<name>"] [--deal "<exact deal>"] [--claim <id>] [--must id,id] [--avoid id,id] [--template A|B|C] [--seed N]
```
If the scratch folder has `recent.json` (the system puts it there for a returning customer), add `--recent @recent.json` to this command so the script does not repeat their latest videos; never read that file, and without it leave the flag out.
It picks the shots from `assets/pools.json` (open, sell, pay, claim_point, point_pack, packshot, drink, cta) and writes the VO (speaker `VO:`). A `↳` row carries a line across cuts. Every cut ≤ 3s, the last ≤ 4s; each line ≤ 3.5 spoken syllables per second, 0.5s silent at the end. Advising shots: "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng"; real-speed shots have no talking. Write the printed variant (its header lines + the table) to `script.md` with `write_scratch`; the last printed line `META: {...}` is for you only, never copy it into `script.md`. Then do Step 2b and only then:
```
python3 scripts/check_script.py script.md --type retailer --format 4pack --duration 15 --date <today> [--shop "<name>"] [--deal "<deal>"]
```
Fix every ERROR (edit `script.md` with `write_scratch`, rerun), read every WARN. Do not loop more than 3 times: if only claim-wording WARNs remain, go on. If a rewritten line keeps failing, put the composed line back. If the customer typed a deal and no VO line says it, compose again with another `--seed` (at most 3 tries) or rewrite one line to say exactly the customer's words.

## Step 2b: Polish the soft lines (edit `script.md` before the check)

`META.lines` lists every VO line as `{role, cuts, id, text}` (`cuts` = the cuts it runs through, 1-based). No META (older composer): the claim lines are the ones that say the two `- Claim:` ids of the header (Canxi / D3 K2 / DHA / Tryptophan / the 292mg line); everything else in the VO column is soft.

| SOFT: rewrite freely (roles `hook` `season` `proof` `cta` `other`, linking phrases) | HARD: never change |
|---|---|
| wording, rhythm, mood, warmth, who says "chị / em", the customer's note; a soft line may be dropped (empty VO cell), but keep a cta | roles `claim` `claim2`: word for word; the brand's spoken spelling (the form `compose.py` printed, `sữa` right before the first mention); the shop name and the deal typed in the customer's own fields (verbatim); every picture column (Cỡ cảnh, Cú máy, Hành động, Mốc tỉ lệ), the seconds, the number of cuts; every rule in `references/core-rules.md` |

1. **Purpose:** the voice sounds natural, repeats less from video to video, fits the mood (warm, short, energetic; "em" the shop assistant, "chị" the mother; see the composed lines and `assets/rewrite_guide.md`), and carries the useful part of the note. You may keep a composed line that is already good.
2. **Same room:** a rewritten line stays on the rows where the original was and must not be longer than its cuts allow (≤ 3.5 syllables per second, aim for ≤ 3.2; the last cut loses 0.5s; Canxi = 2, DHA = 3, D3 / K2 = 2, vani = 2; a `check_script.py` ERROR / WARN shows the exact count). A silent cut may take a new short soft line.
3. **Note first:** the useful part of the note goes into the soft lines (a 15s script has about two soft lines, hook and cta; the cta keeps its in-app words, e.g. giỏ hàng). Out of room → drop `season` / `proof` first, then by priority: promo and deadline > new product / flavour > shop event > area > how to address; never a claim.
4. **Header:** add one line `- Từ ghi chú khách: <used / dropped, short>` (the header never reaches the video or the voice); no note → `- Từ ghi chú khách: không có`. Anything you could not say legally → `[CẦN DUYỆT: ...]` on the same line.
5. Read `assets/rewrite_guide.md` when a note is not trivial (promo, new flavour, place, banned words).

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
It reads the VO column and prints the JSON between `===== BEGIN SEGMENTS =====` and `===== END SEGMENTS =====`: one segment per spoken line (a line that runs over a `↳` row, or a claim split with "…", is one segment), `pauseAfterSec` = the silence that keeps the next line on its own cut, DHA / D3 / K2 spelled the way they are read. Exit 1 = fix the VO column (a digit left, a line over 500 characters, more than 20 lines) and run `vo_segments.py` again. You may merge two short neighbouring lines or lower a pause, but never change a word of the spoken text.

## Step 5: Hand-off

Next, as the template instructions say: write the music-only prompt with the skill `atelixx-growgold-nhac-nen` (same cut seconds, no VO in it), then call `generate_voice` with the printed segments and `generate_video` with the assembled prompt, each exactly once. Never put a spoken line into the video prompt. `generate_voice` is asynchronous: it only accepts the lines and returns `{ ok: true, accepted: true, audioId }` at once (no duration or cost); do not wait for it or use its result, and if it errors still call `generate_video`.

## Files

| File | Use |
|---|---|
| `references/core-rules.md` | shared rules for all Grow Gold templates (V2 edition) |
| `references/format.md` | this template: structure, hooks, shots, CTA, mistakes |
| `scripts/compose.py` + `assets/pools.json` | the composer: shot library (open, sell, pay, claim_point, point_pack, packshot, drink, cta, each with a no-face version), VO lines, templates |
| `scripts/check_script.py` + `assets/types.json` | self-check, template-aware |
| `scripts/pace.py` | spoken-syllable count used for timing every cut |
| `scripts/season.py` + `assets/seasonal_calendar.json` | what fits today's date |
| `scripts/vo_segments.py` | VO column → `segments` for `generate_voice` |
| `assets/products/abbott-grow-gold-180ml_facts.json` | pack wording, registry, TikTok layer, claims / promo menus |
| `assets/script_template.md` | script layout |
| `assets/reference_guide.md` | which reference images this template uses, in order |
| `assets/rewrite_guide.md` | Step 2b: voice, syllable budget, good / bad rewrites, 4 worked note examples (read when the note is not trivial) |
| `assets/examples/` | a checked example script |
