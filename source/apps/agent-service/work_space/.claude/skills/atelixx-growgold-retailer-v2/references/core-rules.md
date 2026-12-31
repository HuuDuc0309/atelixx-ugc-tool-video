# Core rules: every Abbott Grow Gold 180ml script, every template

These rules are shared by all 7 template skills (Lead, UGC, Retailer, TVC, Promo, Animation, Trend). The template file (`references/format.md`) decides the structure; this file decides what is always true. When the two disagree, the stricter rule wins.

**V2 = voice-over outside the video:** the video itself is music-only (skill `atelixx-growgold-nhac-nen`); the VO column of the script is turned into a voice with the `generate_voice` tool and mixed over the finished video by the system. How to run the scripts: SKILL.md.

## 1. One mode: compose from the references, then polish the soft lines

Build a fresh script from the template's structure, rotating hooks, lines and shots (section 9). Then (SKILL.md Step 2b) the agent may rewrite VO lines. The picture columns, the seconds, the number of cuts, and every rule in this file never change.

**Which lines may change, the client note, and every rule about the words and the voice: `references/vo.md`.**

## 2. Read the date and the references first (never ask what they answer)

**Date (silent).** Take today's date from the context, or run `python3 scripts/season.py`. Which events the VO may mention: `references/vo.md`.

**References: the format.**
| Question | Result |
|---|---|
| Is there a lốc (multi-pack) in any reference? | **Yes → the format is lốc 4. Always.** No asking, no single carton, no case. No → ask the format. |

Shop name: `references/vo.md`.

Example: "Tham chiếu: có lốc → dùng lốc 4."

## 3. Platform layer: how a claim is said

This template uses **tiktok** (`facts.json › platforms.tiktok`). What the VO may and may not say: `references/vo.md`. The 292mg super is written exactly `292mg/180ml`.

## 4. Scale and count (priority one, because the video model redraws the product at every cut)

- **Count before size:** exactly N units, each as slim as the reference.
- **Every product shot has a scale anchor** written in the "Mốc tỉ lệ" column: on an open palm, a hand touching or holding it (under its base, an end in each hand, gripping a side edge, thumb and index finger turning it, fingertips on its top), a bag or backpack much taller than it, or a character's hand.
- **Front-only views.** Never: macro or extreme close-ups on the print, a product pushed at the lens, a product alone without a hand, orbits around the pack (units overlap and the count drops), a thrown product, whip pans or crash zooms.
- **One format per video, in the picture.** The "Hành động" column and the video prompt use no word that suggests another count: "hai", "đôi", "nửa", "cả hai" for the pack in a 4-pack video; "lốc" for a single carton. (Counts in the VO: `references/vo.md`.)
- Animation keeps the real pack design and proportions; the world can be stylised, the product cannot.

## 5. The brand is written as it is spoken

Spoken form and the "sữa" before the first mention: `references/vo.md`. Packaging, supers and the handoff keep the printed "Abbott Grow Gold".

## 6. At least two claims, from the menus (plus the promo where the template needs one)

Claims, add-ons, promos and the wording of the VO: `references/vo.md`.

## 7. Commercial standard (every template; the template sets the numbers)

1. **Brand spoken early** (the hook for social; TVC may hold it for the reveal).
2. **Product on screen** for at least the template's share (Retailer and Promo 60%, Lead, UGC and Trend 40%, TVC 35%, Animation 30%).
3. **A packshot:** the product standing front-on, a hand touching or holding it, ≥ 2s ("packshot" or "đứng trên …" in the action).
4. **The end frame keeps the product,** with space clear for the logo, CTA button and supers ("chừa 1/5 dưới").
5. **Two claims, one CTA.** The two claims keep their claim cuts in the picture (badge shown or tapped), but the VO is read continuously and may join them into one sentence; where the deal and the note go: `references/vo.md`.
6. **Commercial look:** clean and bright, steady camera, tidy set, the pack front facing the lens, fingers never covering the logo or shield (except when tapping), brand orange only on wardrobe and pack.
7. **Supers are edit notes.** The model never draws text.
8. **Acting is behaviour, not posing.** Every person has something real to do with their hands while they talk (squaring the pack, tapping a shield, tucking a carton into a backpack) and a reason for it (the saleswoman wants the mother to trust her pick, the mother is weighing the choice, the child is lost in play). Eyes keep moving between the partner, the pack and the room, with natural blinks. A look into the lens is brief and motivated (greeting a regular, passing a tip to a friend), never a held stare. Smiles come and go with the words and arrive late on the person who is listening; reactions never land in sync. Never write "nhìn ống kính cười", "giơ ngón cái", "gật đầu cười", "cả nhà vẫy tay". In the video prompt, write one short **Acting:** paragraph for the people in the clip and add the stiff-acting cues to the negative prompt (frozen smiles, posed smiles, staring into the lens, dead eyes, synchronized reactions, a thumbs-up).

## 8. VO, voice, audio

- **Pacing, syllable budget, voice speed, digits:** `references/vo.md`.
- Only the person speaking to camera looks into the lens; everyone else faces away or into the scene. **Retailer and UGC: nobody looks into the lens at all; no Retailer store shot is straight-on, except a cut of nothing but the product and hands (no face, nobody else in it)** (types.json `lens: forbid`; see each format).
- **Voice-over is generated outside the video (V2; Retailer, UGC: types.json `voice: ref`).** Nobody speaks on screen: the video is music-only and the VO column holds the words the tool turns into a voice (`generate_voice`, ElevenLabs) and mixes over the finished video; the voice reads all lines as one continuous take, so a line does not have to fit its own cut (only the whole-VO budget, `references/vo.md`). The prompt step is the music-only skill (`atelixx-growgold-nhac-nen`); it keeps the script's cut seconds exactly. Nobody looks into the lens in these templates.
- **Talking without sound.** A staff member who advises still talks: "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng" in the script, "talks in sped-up time-lapse with no sound of her own" in the prompt. Any other talking on screen is an error in voice-over templates.
- **Faces: `--faceless` (every template, opt-in).** Default: the composer mixes shots with faces and shots without (about one in three). Only when the user asks for "không lộ mặt" (`compose.py --faceless`): every shot of the script and the prompt hides every face (hands, from behind, framed below the chin); the header carries "Không lộ mặt", the prompt "No face is ever shown", the negative "a visible face". Check with `check_script.py --faceless` and, at the prompt step, the music-only skill's `assemble_prompt_json.py --faceless`. (The V2 templates do not offer it: leave `--faceless` off unless the template instructions say so.)
- **Every hard cut changes the setup:** the next shot moves to a new place, or to a new camera position and (where it can) a new shot size. Never the same place, size and camera position twice in a row (a jump cut); `check_script.py` errors on it. Promo oneshots have no cuts.
- **No extra people:** only the characters the script names. A store has the saleswoman, the one mother customer and, only in scripts that show it, her ONE kindergarten child who came with her (never alone, never a second child); never other customers, passers-by, queues or a rush-hour crowd.
- **Music is generated in the prompt, commercial in feel:** Retailer = energetic (driving commercial pop ≈ 120–124 BPM); UGC and Promo = playful and bouncy, "nhí nhảnh" (ukulele, glockenspiel, xylophone, claps ≈ 110–120 BPM). Instrumental only.
- **The child is always a kindergarten child (bé mẫu giáo)** for Grow Gold Vani 180ml: every script that shows a child says "bé mẫu giáo" in the header, every prompt says "kindergarten child"; never a toddler or a baby, never an age in the VO.
- **No SFX.** The soundtrack is the voice plus instrumental music only: no sound effects in the script (no SFX column) and none in the video prompt (sound effects go in the negative). Cuts land on whole seconds, on the music's downbeats.

## 9. Variety (batches)

Rotate across a batch: hook mechanism, opening action, camera, claim and its wording, CTA verb, setting detail. Two scripts in a batch never share a whole shot chain or the same claim sentence. The batch test: read five scripts in a row; if you can guess the sixth, change it before writing.

## 10. Legal and open items

- Claims outside the menus, sales numbers, prices, gifts, vouchers, nothing invented: `references/vo.md`.
- **Gift (Promo):** the client's gift when given; none given → a random ready gift, listed under "khách xác nhận". Never draw a voucher card or slip: the voucher lives in the VO and the edit's supers.

## 11. Output (same table in every template)

```
| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |
```
- Giây: "0–3", continuous, whole seconds, ending at the duration.
- VO: the spoken words in quotes (label and rules: `references/vo.md`).
- Above the table: the header block from `assets/script_template.md` plus the template's own fields.
- Below the table: supers / dựng, [CẦN DUYỆT], shop / khách xác nhận, and the handoff block for the prompt step.

## 12. Self-check before delivery

```
python3 scripts/check_script.py <script.md> --type <template> --format 4pack --duration 15 \
    [--platform tiktok|registry] [--date YYYY-MM-DD] [--shop "<name>"] [--deal "<client deal>"] [--offer "<lead offer>"]
```
Fix every ERROR; read every WARN.
