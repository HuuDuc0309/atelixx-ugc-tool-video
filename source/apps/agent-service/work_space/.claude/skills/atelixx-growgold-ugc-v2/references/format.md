# UGC: a day of mom and her child, one clip (template 02)

## What it is
One continuous 15s or 20s clip of real moments between a mother and her kindergarten child at home and out: a hug, a tickle fight, a drawing, a shoelace, a sip of milk, the lốc 4 on the table. Real-time pacing that lets each moment be felt: joy, closeness, everyday warmth. **There is no dialogue on screen.** The voice-over is generated separately from the script's VO column (ElevenLabs) and mixed over the finished, music-only video; the pictures follow the script's seconds under it.

| Spec | Value |
|---|---|
| Duration | 15s (≈ 7 cuts, 6–8) · 20s (9–10 cuts) |
| Cut length | ≤ 3s each, the last cut ≤ 4s |
| Ratio | 9:16 |
| Platform | tiktok (default) |
| Voice | **Voice-over made outside the video** (`generate_voice`), mixed in afterwards. Nobody on screen talks; no lip-sync. The VO text is the customer's note (mode A) or the composer's text (speaker `VO:`, the mother's warm first person). |
| Sound | The video carries only playful, bouncy commercial instrumental music (nhí nhảnh, ≈ 110–116 BPM: ukulele, glockenspiel, xylophone), generated in the prompt; the voice-over is laid over it later and the music ducks under it. **No SFX**, no laughter or room sound. |
| People | the mother · her child, clearly a nursery / kindergarten child (walks steadily, drinks by herself) |
| Product | **lốc 4 only**, one pack, always whole. The drink shots show only the carton the child drinks from, **no lốc in frame** |
| Product on screen | ≥ 40% |

## Shot roles (pools.json › shots)
| Role | Picture |
|---|---|
| **hook** | the lốc on mom's palm at the fridge / on the table / by the door, the child's hand reaching for it |
| **moment** | a hug, tickle fight, drawing, shoelace, park run, school wave, bike: no product |
| **drink** | the child drinks from a carton (straw in the silver seal) at the table / park bench / car seat |
| **packshot** (hero) | the lốc 4 upright on the table, mom's hand flat beside it, the child's small hand on hers, ≥ 2s |
| **cta** | the lốc on the table or on mom's palm, mother and child together; lower fifth clear |

Templates (15s A–C, 20s A–C) rotate them; `+` rows carry the VO line across cuts.

## How it reads: real, warm, still a commercial
- Real speed, handheld but smooth (stabilised phone), the family's eye level. No time-lapse, no slow motion.
- Each moment has a real task and a reason; it holds long enough to be felt. Reactions a beat apart, never in sync.
- Nobody looks into the lens or performs for it; nobody talks.

## Faces: mixed by default, `--faceless` on request
Default mixes shots with faces and shots without (hands, feet, below the chin). `--faceless` (opt-in) hides every face in every shot of the script and the prompt; see the Retailer format for the markers and checks.

## The child's age
Nghị định 100/2014 bans ads for nutrition products for children under 24 months. The child reads as a nursery / kindergarten child; **the VO never says an age**.

## VO (the words that become the voice-over)
- Mother's first person, about habit, taste and closeness. Never a personal result ("con mình cao hẳn"). Claims as product facts from the menu.
- First line names the brand as milk ("sữa gờ râu gôn"). ≥ 2 claims. Each line ≤ 3.5 syllables per second over its cuts, 0.5s silent at the end.

## Variety axes
hook scene · which moments · drink place · packshot surface · CTA pose · faces / faceless mix · claim wording · hook mechanism · music.

## Mistakes to avoid
- The lốc and a drinking carton in one frame → the model merges them into a pack of three or five.
- A toddler who looks under two, or a VO that says an age.
- Mouths moving with the VO, or a selfie to the lens.
- "hai", "đôi", "cả hai", "nửa" in the picture ("Hành động") or the prompt → the model draws two.
