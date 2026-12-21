# UGC: mom at home with her child (template 02)

## What it is
A creator-style video: the **mother talks to her phone camera** about her child's day with Abbott Grow Gold, intercut with **use cases** (drinking at home, the school run, outings, active play). It must feel real and unscripted, but it is still a commercial: product legible, scale right, one claim pair, a cart CTA. **One clip, one gen.**

| Spec | Value |
|---|---|
| Duration | 15s (also 20–30s) |
| Ratio | 9:16 |
| Platform | tiktok (default) |
| Voice | the mother, first person ("mình, bé nhà mình, con"), warm, natural, never salesy |
| People | mother (creator) · her child, who **clearly looks like a nursery / kindergarten child**: walks steadily, holds and drinks the carton by herself |
| Product format | **one format per video** (`--format single`, the default: ONE loose carton, hộp lẻ, with a straw only while the child drinks; or `--format 4pack`: the intact lốc 4, nobody drinks from it). The template's fixed product image decides which one. |
| Product on screen | ≥ 40% |

### One format, one clip
A child drinks from one carton. A carton pulled from a lốc leaves a lốc of three, which is exactly the failure we keep seeing, and two clips cannot be joined here. So the whole video shows a **single carton and nothing else of the product**: no lốc, no second carton on a shelf or in a bag, no case. `check_script.py --format single` errors on lốc / "hai hộp" / "bốn hộp" / thùng in the VO or the actions. With `--format 4pack` the child never drinks: the lốc sits on the table, in a hand or on the shelf.

### The child's age
Nghị định 100/2014 bans advertising nutrition products for children under 24 months, and the brand targets kindergarten children (3–5). So the child must read as a nursery / kindergarten child (walks steadily, drinks with a straw by herself, goes to class with a backpack). **The VO never says an age** ("bé đi mẫu giáo", "bé đi nhà trẻ" at most).

## Structure (15s)
| Role | Seconds | Picture | VO |
|---|---|---|---|
| **hook** | 2–3 | selfie with the carton on the palm, the child drinking next to mom, the fridge, packing the backpack at the door | relatable opener with the brand ("Bé nhà mình mê vị vani của gờ râu gôn lắm luôn.") |
| **use** ×1–3 | 2–3 each | drink (park bench, drawing table) · school (backpack at the gate) · outing (car, picnic) · active (ball, bike, foam mat; no product) | season line, the claim, or an experience line |
| **packshot** | 3–4 | the carton standing on the dining table / kitchen shelf, mom's hand flat beside it (or mom's and child's hands) | the claim or a proof line, or music |
| **cta** | 2–3 | mom holds the carton on her palm and points down, or the family waves; lower fifth clear | soft cart CTA ("Mẹ nào muốn thử thì bấm giỏ hàng góc trái nha.") |

No two use shots of the same kind (drink / school / outing / active). The straw shows only in the shots where the child drinks.

## What makes it read as UGC but stay commercial
- Selfie or a phone on a shelf; **steady** (stabilised phone, no jitter: jitter breaks the product). Window light, real home, tidy.
- Mom speaks to the lens; the child acts in the scene and does not speak lines.
- Captions are an edit note (creator-style subtitles), never drawn by the model and never in the prompt.

## What the mother may and may not say
- **Experience lines are about habit, taste and convenience only:** bé tự cầm uống, mê vị vani, bỏ balo mang đi học, đi chơi mang theo.
- **Never a personal result:** no "con mình cao lên", "lên ki", "ít ốm", "thông minh hơn hẳn". Claims are said as product facts from the menu ("Có DHA và Tryptophan giúp bé thông minh, nhanh nhẹn hơn"), not as what happened to her child.
- No invented numbers ("uống ba tháng"), no other brands.
- The video is a brand ad in creator style: on TikTok turn on the AI-generated content label; never present it as a real customer's review.

## Variety axes
hook scene · which use cases (2–3 kinds) · packshot surface · CTA pose · the 2 claims and their wording · hook mechanism (bé mê vị, đồ đi học, mẹ bỉm hỏi, lịch của bé, chọn kỹ) · season line · music.

## Mistakes to avoid
- A second carton or a lốc anywhere in the video → the model merges them into a lốc of three or five.
- A straw in a shot where nobody drinks, or a straw through the side of the carton.
- A toddler who looks under two, or a VO that says an age.
- Mom testifying a result ("con mình cao hẳn").
- Handheld shake, macro on the straw or the print.
