---
name: atelixx-growgold-nhac-nen
description: Writes the ONE MUSIC-ONLY video prompt for the Abbott Grow Gold 180ml voice-over templates (V2 - UGC, Retailer, Promo gift, Promo voucher) - no VO, no dialogue, no sound effects, only instrumental background music, and the people never speak on camera. The spoken words are a separate voice-over (generate_voice) laid over the finished video, so the prompt keeps the script table's exact cut seconds. Builds the prompt from a script table and the template's reference images, keeps the lốc 4 count and hand scale, natural silent acting, and merges the prompt, the product lock and the "Negative prompt:" line into one string with scripts/assemble_prompt_json.py (--silent --final). Use for "không VO", "không thoại", "chỉ nhạc nền", "không SFX", "VO ghép ngoài", "gen hình trước ghép thoại sau", and for every V2 template after its script is written by atelixx-growgold-ugc-v2 / -retailer-v2 / -promo-v2. Not for writing the script or the VO text itself.
---

# Atelixx Grow Gold · Music-only video prompt (V2: no VO, no SFX, no dialogue)

Produces the single video prompt for a clip that carries **only instrumental background music**. Nobody speaks, nobody mouths words, no voice-over, no sound effects, no ambience. The words are generated elsewhere (`generate_voice`) and laid over the video by the system, so every cut lands on the same second as in the script. The system lowers the music under the voice. The voice is made asynchronously after `generate_voice` accepts the lines (it returns no duration), so this prompt never depends on the voice length: it only keeps the script's cut seconds.

Replies are Vietnamese; the video prompt is English (Vietnamese only inside printed packaging text, never a spoken line).

**Read before writing:** `references/rules.md` (music-only rules, silent acting) and, for the type you are writing, `references/format_<ugc|retailer|promo>.md` (shot roles). `references/core-rules.md` has the shared scale / count / commercial rules.

## Running this skill inside the Atelixx tool

- You have no shell. `python3 scripts/<x>.py ...` below = the `run_script` tool with `script: "atelixx-growgold-nhac-nen/scripts/<x>.py"` and `args: [...]` (an argv array: no quotes, no `;`, no `&&`). Files you write (`prompt.md`) go to the run's scratch folder with `write_scratch` and are passed as a bare name. Nothing is ever written into the skill folder.
- **Never ask the customer anything.** Everything comes from the script you just wrote (`script.md`) and the user prompt (image ids and roles, limits).

## Step 1: Choose the sample

| Template | Sample to `Read` | `--product` | Duration |
|---|---|---|---|
| UGC V2 | `assets/nhac-nen_ugc.md` | `4pack-drink` | 15 |
| Retailer V2 | `assets/nhac-nen_retailer.md` | `4pack-drink` | 15 |
| Promo V2 · gift | `assets/nhac-nen_promo_qua-tang.md` | `4pack` | 12 |
| Promo V2 · voucher | `assets/nhac-nen_promo_voucher.md` | `4pack` | 12 |

The sample is an **example**, not a file to copy: keep its block order and fixed phrases ("The product (Image N)", "Size, identical in every shot", "never grows", `Shot N (a–bs)` / `Beat N (a–bs)` labels, Look / Audio), and replace the shot content with this run's script.

## Step 2: Write `prompt.md`

1. **Cuts = the script's rows.** One `Shot N (a–bs)` per row of `script.md` (a oneshot uses `Beat N (a–bs)`), with exactly the seconds of the table, ending at the template's duration. Per shot: size, camera move, the action with its scale anchor (a whole adult hand under or beside the pack, "about as long as her hand"), the framing from the "Cú máy" / "Hành động" cells, and an "End:" state. **Drop the VO column**: no quoted Vietnamese, no "says", no "line"; the VO stays in the script and in `generate_voice`.
2. **Silent acting.** Every "nói / giới thiệu / tư vấn / chào" in the script becomes behaviour (`references/rules.md` §3): a glance, a hand on a task, a soft nod while reading. A cut whose VO line is long keeps the seconds the script gave it; the picture does not hurry. The Retailer assistant may talk only as sped-up, soundless time-lapse (as the sample says); no other talking.
3. **Image numbering.** The table at the top of `prompt.md` has one row per image you will send: `| Image N | <id> | <role> |`, N = 1..K = **the exact order of `referenceImageIds`**: use the live customer and fixed-reference lists in the user prompt, preserving their template order. For each used slot/role, include every distinct runtime id as a view of the same subject, then renumber continuously. Keep the role words "design only" on every product-design row and "size reference" on the hand row: the first design row is primary; later design rows are supplementary views of that same lốc. Every image in the table must get a sentence in the prompt that says what it is for.
4. **Customer images you cannot see** (store, staff, gift, mother, child): never describe their looks. With the image: "exactly as in Image N" / "the mother from Image N" (a child is still "a kindergarten child"). Without it: the generic description from the sample, the same words in every shot. Never pass an id that is not in the list; skip optional images that were not uploaded and renumber the table.
5. **Audio.** Keep the sample's `Audio:` paragraph (music only, "No voice of any kind", "No sound effects", "Nobody's lips move as if speaking") and the negative list's no-speech / no-SFX cues; change only the genre / BPM wording if the script's "Nhạc" suggests it. No `Voice:` or `Mix:` lines, no subtitles, no on-screen text.
6. **Length.** The final string must be ≤ the limit in the user prompt (`Giới hạn: prompt tối đa N ký tự`; if absent use 15000). Typical size: creative 5,000–8,500 + lock 3,500 + negative 2,000–2,500. If over: shorten the Acting / Camera style / shot wording first, never the product, size or audio blocks.
7. Write it: `write_scratch { path: "prompt.md", content: ... }`. Required: the references table, `## PROMPT` (one fenced block), `## NEGATIVE PROMPT` (one fenced block). Mother / child / gift / store images use the sample's roles for those rows.

## Step 3: Assemble and check

```
python3 scripts/assemble_prompt_json.py prompt.md --silent --final --product <4pack-drink|4pack> --duration <12|15> --limit <N>
```
It prints `REFERENCE ORDER`, WARN / ERROR lines and, when there is no ERROR, the final string between `===== BEGIN FINAL PROMPT` and `===== END FINAL PROMPT =====`. Fix every ERROR in `prompt.md` and rerun (typical ERRORs: a spoken line or a missing "No voice of any kind" paragraph, no size anchor in a shot, a banned count word such as "two" / "three" / "both" / "pair" / "half" / "case" in the prompt (also "these two people": say "the assistant and the mother"), a timeline that does not end at the duration, over the limit). Optional second look for sentences that still suggest speech: `python3 scripts/to_music_only.py prompt.md --check` (exit 0 = OK; it also flags harmless words like "speaks" in "never speaks", judge them).

Only when the shot list has them: rows with ids `fixed:case_*` (48-carton shipping case; `fixed:case_front` is then required) or `fixed:carton_*` (a lone loose carton, side panel) make the script add a CASE LOCK / LOOSE CARTON LOCK from `assets/case_lock.json` and drop the negative items that contradict them. No such rows, no change. A case row is not a second lốc: the lốc 4 rules still apply.

## Step 4: Hand-off

`prompt` for `generate_video` = the text between the BEGIN / END markers, **verbatim** (no edits, no extra lines); `referenceImageIds` = the ids in the `REFERENCE ORDER` line, in that order. Do not pass duration or ratio. The one-line reminder for the system: the voice-over is mixed in afterwards by the platform; nothing to say to the customer about it.

## Hard rules

- **Audio:** instrumental music only, first frame to last. The prompt says "No voice of any kind", "No sound effects" and "Nobody's lips move"; the negative carries talking, lip-sync, voice-over, sound effect, ambience.
- **No spoken lines anywhere in the prompt.** Printed packaging text keeps its quotes.
- **Silent acting:** every person has a real task and a reason; eyes keep moving. Retailer and UGC: nobody looks into the lens; Promo: a look into the lens is brief and motivated. No thumbs-up, no posed smiles, no presenter gestures.
- **Timing:** keep the script's cut seconds exactly (the voice-over is laid by those seconds). The last cut still ends on a short music button.
- **Scale and count first:** exactly the format's count, a whole adult hand under or beside the product in every product shot, the camera only moves closer, the pack never grows. The design comes only from the product reference, the size only from the hand reference.
- **The model draws no text:** supers are edit notes, never in the prompt. No voucher card in the picture.

## Files

| File | Use |
|---|---|
| `assets/nhac-nen_ugc.md` | UGC 15s (7 cuts), one clip, lốc 4, drink shot with the child's own carton |
| `assets/nhac-nen_retailer.md` | Retailer 15s (7 cuts), store counter, assistant + one mother (sometimes with her child), drink cutaway in some runs |
| `assets/nhac-nen_promo_qua-tang.md` / `assets/nhac-nen_promo_voucher.md` | Promo 12s oneshot (gift / voucher at the counter) |
| `assets/prompt_presets/` | product presets (count + scale locks): `4pack`, `4pack-drink`, `single-drink` |
| `references/rules.md` | music-only rules, silent acting, writing from a script |
| `references/core-rules.md`, `references/format_<type>.md` | shared rules (scale, count, commercial) and each template's shot roles |
| `scripts/assemble_prompt_json.py` | prompt → one final string (`--final`) with the product lock; `--silent` fails on any spoken line, voice or SFX left |
| `scripts/to_music_only.py` | strips dialogue from an old prompt and lists sentences that still suggest speech (`--check`) |
