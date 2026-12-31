# Retailer: brand at the store, fast cut (template 03)

## What it is
A bright store at the counter, cut fast: selling, advising, paying, the lốc 4 on the counter, the staff member's fingertip on the **20%** of the calcium shield, a packshot, and, in some videos, either a short cutaway of a kindergarten child drinking the milk at home or the mother's child with her at the counter. It shows a staff member who is energetic, professional, cheerful and steady. **There is no dialogue on screen.** The voice-over is generated separately from the script's VO column (ElevenLabs) and mixed over the finished, music-only video; the pictures follow the script's seconds under it. The voice talks continuously (read in one go), so a line is not tied to its cut.

| Spec | Value |
|---|---|
| Duration | 15s (≈ 7 cuts, 6–8) · 20s (9–10 cuts) |
| Cut length | ≤ 3s each, the last cut ≤ 4s |
| Ratio | 9:16 |
| Platform | tiktok (default) |
| Voice | **Voice-over made outside the video** (`generate_voice`), mixed in afterwards. Nobody on screen speaks it; no lip-sync. The VO text: `references/vo.md`. |
| Sound | The video carries only energetic commercial instrumental music (pop ≈ 120–124 BPM), generated in the prompt; the voice-over is laid over it later and the music ducks under it. **No SFX.** |
| People | staff behind the counter (the shop's uniform from the reference) · **one** mother customer in front; **no other customers or passers-by in the store** (past her shoulder, below the chin or side-on) · one kindergarten child only: in the drink cutaway, or with the mother in the store (kid_open), never alone |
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
| **drink** | cutaway: kindergarten child drinks from a carton (straw in the silver seal) or hands it to the mother, mostly with the mother or a friend, now and then alone; **no lốc in frame**; controlled by `rules_15.drink_prob` for 15s | real speed |
| **kid_open** | kid opening, mother and child at the counter: the mother turns the lốc for the child (hands only), or a wide shot from behind mother and child | real speed |
| **kid_moment** | the child in the store with the mother: hands her a carton (no lốc), holds her trouser leg while she reads the pack, or walks the aisle holding her hand (only with `--aisle`) | real speed |
| **cta** | staff hands the clear plastic bag with the lốc to the mother / the mother leaves with it; lower fifth clear | real speed |

For 15s the composer draws **6–7 cuts** (up to 8 with a customer note) by `assets/pools.json › rules_15`. Keep `- Kiểu cảnh: …` verbatim. Open on the product; include one or two non-adjacent `claim_point` beats and at least one `point_pack` or `packshot`. Never mix the store child and the drink cutaway. Avoid repeated gestures and consecutive MCU product cuts. A bag ending always goes `pay → cta`; otherwise close on the standing pack with the bottom fifth clear, after a separate counter shot ≥ 2s. The spoken CTA stays in both endings.

**rule_v2** (`using_rule_v2` or `--rule-v2`, 15s; header `- Kiểu cảnh v2: …`) replaces the paragraph above: a free mix of 8–11 cuts (or the template's shot counts) with one opening shot and 1–2 claim cuts, including shipping-case shots (`--case`), aisle / shelf shots (`--aisle`) and loose-carton side shots. Follow the printed rows.

20s, `--legacy-frames`, explicit `--template` and `frame_mode_15: "legacy"` use fixed frames (`templates` / `templates_note`, `template_weights` / `template_weights_note`, `drink_share`); K is the legacy child-in-store frame. Rows marked `+` carry on the VO line above across cuts ("↳ (tiếp câu trên)"), so one sentence can run under two fast cuts.

## Talking without sound (silent talk)
When the staff member advises, she **does talk**: in the script write it as "tua nhanh (timelapse), miệng nói nhanh tự nhiên nhưng không tiếng"; in the prompt "she talks to the mother in sped-up time-lapse with no sound of her own". Real-speed shots have no talking. The checker errors on talking that is not marked silent + time-lapse.

## Camera: observational, never frontal (hard rule)
- Nobody (staff, mother, child) looks into the lens, glances at it or turns to it.
- Every store shot sits at an angle, from one of these camera positions written first in Cú máy: "qua vai mẹ khách", "sau lưng mẹ khách, chếch ...", "chếch nhẹ trái", "chếch nhẹ phải", "thấp ngang mặt quầy", "hơi cao nhìn xuống mặt quầy". Never straight-on to the counter or a face.
- **One exception:** a cut of nothing but the product and hands (no face, no mother or child in the action) may be "chính diện ngang mặt quầy, máy tĩnh, chỉ thấy tay".
- Product cuts may push in slowly ("slider tiến chậm"); the closing cut may pull out ("slider lùi chậm, mở rộng dần").
- **Every shop's counter photo is different:** the pictures name only the counter top and the people.
- **Every hard cut changes the setup (hard rule):** the next shot moves to a new place (counter ↔ the child's home) or to a new camera position, and should change the shot size too. Two cuts in a row from the same place, size and position is a jump cut: the checker errors on it.
- **No extra customers (hard rule):** only the saleswoman, the one mother and, in child-in-store frames, her ONE kindergarten child. No other shoppers, passers-by, queues or rush-hour streaks; the background stays empty of people.
- The scene is angled, the pack is not: the lốc always turns its four fronts square to the lens. No camera behind the counter.
- Not over the top: locked-off frames, slow slider, gentle gimbal. No whip pans, crash zooms, orbits or shake.

## Faces: mixed by default, `--faceless` on request
- Default: the composer mixes shots with faces and shots framed without them (below the chin, hands only), about one in three.
- `--faceless` (opt-in, any template): **every** shot in the script and the prompt hides every face: hands, shoulders from behind, framed below the chin, the child's hands and feet. The header gets "Không lộ mặt", the prompt gets "No face is ever shown" and the negative "a visible face". Check with `check_script.py --faceless` and, at the prompt step, the music-only skill's `assemble_prompt_json.py --faceless`. (The V2 templates do not offer it: leave `--faceless` off unless the template instructions say so.)

## VO (the words that become the voice-over)
Mọi luật về lời: `references/vo.md`.

## Variety axes
open action · which sell / pay shots · the hero (claim_point / point_pack / packshot) order · drink cutaway place · CTA pose · faces or faceless mix · claim wording · hook mechanism · music.

## Mistakes that already cost a generation
- Lốc held by a corner or near the lens → count drops to 2 or 3.
- The pack in a drink cutaway, or a carton pulled from the lốc → the lốc splits.
- Time-lapse that blurs the pack → say the pack stays crisp and steady while the hands move fast.
- Anyone looking into the lens, or a straight-on set-up with a person in it.
- The lốc and the child's own carton in one frame; a second child; the child in the store without the mother.
- Lips synced to the VO → reads as the staff saying the VO; she only talks silently in time-lapse.
- "hai", "đôi", "cả hai", "nửa" in the picture ("Hành động") or the prompt → the model draws two.
