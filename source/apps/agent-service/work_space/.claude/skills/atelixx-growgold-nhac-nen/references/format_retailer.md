# Retailer: brand at the store, fast cut (template 03)

## What it is
A bright store at the counter, cut fast: selling, advising, paying, the lốc 4 on the counter, the staff member's fingertip on the **20%** of the calcium shield, a packshot, and, in some videos, either a short cutaway of a kindergarten child drinking the milk at home or the mother's child with her at the counter. It shows a staff member who is energetic, professional, cheerful and steady. **There is no dialogue on screen.** The voice-over is generated separately from the script's VO column (ElevenLabs) and mixed over the finished, music-only video; the pictures follow the script's seconds under it.

| Spec | Value |
|---|---|
| Duration | 15s (≈ 7 cuts, 6–8) · 20s (9–10 cuts) |
| Cut length | ≤ 3s each, the last cut ≤ 4s |
| Ratio | 9:16 |
| Platform | tiktok (default) |
| Voice | **Voice-over made outside the video** (`generate_voice`), mixed in afterwards. Nobody on screen speaks it; no lip-sync. The VO text is written by the template's script skill (speaker `VO:`). |
| Sound | The video carries only energetic commercial instrumental music (pop ≈ 120–124 BPM), generated in the prompt; the voice-over is laid over it later and the music ducks under it. **No SFX.** |
| People | staff behind the counter (the shop's uniform from the reference) · **one** mother customer in front; **no other customers or passers-by in the store** (past her shoulder, below the chin or side-on) · one kindergarten child only: in the drink cutaway, or with the mother in the store, never alone |
| Product | one lốc 4, at the counter in every store shot that shows it; the drink cutaway and the child's carton hand-over show only the child's carton, never the lốc |
| Product on screen | ≥ 50% |

## Shot roles (pools.json › shots)
| Role | Picture | Speed |
|---|---|---|
| **open** | opening the counter: the lốc is on the counter top (or in the staff member's hands) from the first frame; staff squares it / turns it / greets the mother; no other people | time-lapse |
| **sell** | staff advises the mother across the counter (**talks in sped-up time-lapse, no sound**): lifts the lốc on the palm, holds its ends, turns it, slides it toward her; the mother reads it | time-lapse |
| **pay** | the register and the printed bill only; in the same cut the lốc goes into a clear plastic bag and stays in it | time-lapse |
| **claim_point** (hero) | fingertip settles on the **20%** of the calcium shield, lower right of the right-most carton, and holds | real speed |
| **point_pack** (hero) | staff presents / taps the lốc on her palm or the counter | real speed |
| **packshot** (hero) | the lốc 4 upright on the counter, fronts square to the lens, a hand touching it (fingertips on top or holding a side edge), ≥ 2s | real speed / slow slider |
| **drink** | cutaway: kindergarten child drinks from a carton (straw in the silver seal) while playing, mostly with the mother or a friend, now and then alone; **no lốc in frame** | real speed |
| **cta** | staff hands the clear plastic bag with the lốc to the mother / the mother leaves with it; lower fifth clear | real speed |

Templates (`assets/pools.json › templates`, 15s A–C, 20s A–C) rotate the roles. Rows marked `+` carry on the VO line above across cuts ("↳ (tiếp câu trên)"), so one sentence can run under two fast cuts.

## Talking without sound (silent talk)
When the staff member advises, she **does talk**: in the script write it as "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng"; in the prompt "she talks to the mother in sped-up time-lapse with no sound of her own". Real-speed shots have no talking. The checker errors on talking that is not marked silent + time-lapse.

## Camera: observational, never frontal (hard rule)
- Nobody (staff, mother, child) looks into the lens, glances at it or turns to it.
- Every store shot sits at an angle, from the camera position written first in Cú máy ("qua vai mẹ khách", "sau lưng mẹ khách, chếch ...", "chếch nhẹ trái", "chếch nhẹ phải", "thấp ngang mặt quầy", "hơi cao nhìn xuống mặt quầy"). Never straight-on to the counter or a face.
- **One exception:** a cut of nothing but the product and hands may be straight-on ("chính diện ngang mặt quầy ... chỉ thấy tay").
- **Every shop's counter photo is different:** the pictures name only the counter top and the people.
- **Every hard cut changes the setup (hard rule):** the next shot moves to a new place (counter ↔ the child's home) or to a new camera position, and should change the shot size too. Two cuts in a row from the same place, size and position is a jump cut: the checker errors on it.
- **No extra customers (hard rule):** only the saleswoman, the one mother and, when a row shows it, her ONE kindergarten child. No other shoppers, passers-by, queues or rush-hour streaks; the background stays empty of people.
- The scene is angled, the pack is not: the lốc always turns its four fronts square to the lens. No camera behind the counter.
- Not over the top: locked-off frames, slow slider, gentle gimbal. No whip pans, crash zooms, orbits or shake.

## Faces: mixed by default, `--faceless` on request
- Default: the composer mixes shots with faces and shots framed without them (below the chin, hands only), about one in three.
- `--faceless` (opt-in, any template): **every** shot in the script and the prompt hides every face: hands, shoulders from behind, framed below the chin, the child's hands and feet. The header gets "Không lộ mặt", the prompt gets "No face is ever shown" and the negative "a visible face". Check with `check_script.py --faceless` and, at the prompt step, the music-only skill's `assemble_prompt_json.py --faceless`. (The V2 templates do not offer it: leave `--faceless` off unless the template instructions say so.)

## VO (the words that become the voice-over)
- The VO is written by atelixx-growgold-retailer-v2 (its length follows the voice speed); it never goes into the video prompt.
- Hook names the brand as milk in its spoken form ("sữa grow gold"). Two different claims from the menu, each in its own line. CTA in-app only on TikTok.
- The VO is a voice-over, never attributed to someone on screen (no "NV:", "Mẹ:").

## Variety axes
open action · which sell / pay shots · the hero (claim_point / point_pack / packshot) order · drink cutaway place · CTA pose · faces or faceless mix · claim wording · hook mechanism · music.

## Mistakes that already cost a generation
- Lốc held by a corner or near the lens → count drops to 2 or 3.
- The pack in a drink cutaway, or a carton pulled from the lốc → the lốc splits.
- Time-lapse that blurs the pack → say the pack stays crisp and steady while the hands move fast.
- Anyone looking into the lens, or a straight-on set-up with a person in it.
- Lips synced to the VO → reads as the staff saying the VO; she only talks silently in time-lapse.
- "hai", "đôi", "cả hai", "nửa" anywhere → the model draws two.
