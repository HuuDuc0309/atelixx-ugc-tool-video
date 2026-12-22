#!/usr/bin/env python3
"""Turn a standard video prompt (Retailer / UGC / Promo, with dialogue) into its MUSIC-ONLY version:
no VO, no dialogue, no sound effects, only instrumental background music. The VO is generated outside
and laid over in the edit, so the cut times stay exactly as in the script.

  python3 to_music_only.py <standard_prompt.md> --out <prompt_nhac-nen.md>

What it does (the PROMPT block only; references and the negative prompt are kept and extended):
  1. removes every spoken line (attribution + "quoted Vietnamese line"), "Music only, no voice." and
     "the line finishes just before ..." sentences;
  2. replaces the Voice: / Mix: / Music: paragraphs with one Audio: paragraph (music only, nobody speaks);
  3. adds the silent-acting paragraph and the no-speech / no-SFX cues to the negative prompt;
  4. lists every word that still suggests speech (speak, talk, line, voice, explain, lens: ...) so a
     human rewrites those sentences by hand. Exit 1 while any is left.
"""
import argparse, re, sys

SPEECH = r"\b(speak\w*|says?|saying|said|talk\w*|voice\w*|lines?|explain\w*|mid-sentence|dialogue|narrat\w*|words|whisper\w*|sentence)\b"
AUDIO = ("Audio: instrumental background music only, the same track from the first frame to the last, at full level with no ducking; "
         "{music} No voice of any kind: no dialogue, no voice-over, no narration, no singing, no humming, no breaths or laughs on the soundtrack. "
         "No sound effects, no ambience, no room tone. Nobody's lips move as if speaking: mouths stay relaxed and closed or open only in a smile, "
         "and faces, eyes and hands carry everything. No subtitles, no added text.")
SILENT = ("Silent acting: the video has no spoken words, so every thought shows in behaviour: what the hands do, where the eyes go and when "
          "a smile arrives. Eyes keep moving between the partner, the product and the room with natural blinks and live catchlights; "
          "{lens}; smiles come and go, reactions never land in sync, and nobody poses.")
LENS_FREE, LENS_NONE = "a look into the lens is brief and motivated", "nobody looks into the lens"
SILENT_TALK = re.compile(r"(time-lapse|sped-up)[^.]*\b(no sound|soundless)\b|\b(no sound|soundless)\b[^.]*(time-lapse|sped-up)", re.I)
LIPS_ALL = "Nobody's lips move as if speaking: mouths stay relaxed and closed or open only in a smile"
LIPS_TL = ("Nobody's lips move as if speaking in real time: the only talking is the sped-up, soundless time-lapse at the counter, "
           "and otherwise mouths stay relaxed and closed or open only in a smile")
NEG_TL = (", audible talking, real-time speaking, lip-sync, mouthing words to the music, voice-over, narration, dialogue, a presenter voice, "
          "singing, humming, vocals, any sound effect, ambience, room tone, footsteps, rustling, crowd noise")
NEG = (", talking, speaking, moving lips, lip-sync, mouthing words, open mouth mid-word, voice-over, narration, dialogue, a presenter voice, "
       "singing, humming, vocals, any sound effect, ambience, room tone, footsteps, rustling, crowd noise")


def convert(md):
    a = md.index("## PROMPT"); b = md.index("```", md.index("```", a) + 3)
    head, body, rest = md[:a], md[a:b], md[b:]
    body = re.sub(r'\s*[A-Z][^.!?:"\n]{0,160}:\s*"[^"\n]+"', "", body)          # spoken lines
    body = re.sub(r"\s*Music only, no voice\.", "", body)
    body = re.sub(r"\s*(Her|His|The) line finishes just before the closing music button\.", "", body)
    music = re.search(r"^Music: (.+)$", body, re.M)
    mtxt = music.group(1).strip() if music else ""
    mtxt = re.sub(r"\s*,?\s*(ducked )?under the voice", "", mtxt)
    body = re.sub(r"^(Voice(?: \(Audio \d+\))?|Mix|Music): .*\n?", "", body, flags=re.M)
    talk = bool(SILENT_TALK.search(body))
    lens = LENS_NONE if re.search(r"nobody (ever )?looks into the lens", body, re.I) else LENS_FREE
    audio = AUDIO.format(music=(mtxt.rstrip() + " ") if mtxt else "").replace(".  ", ". ")
    if talk:
        audio = audio.replace(LIPS_ALL, LIPS_TL)
    sil = SILENT.format(lens=lens)
    body = body.rstrip() + "\n" + audio + "\n"
    body = re.sub(r"(\n\nCamera style:)", "\n\n" + sil + r"\1", body, count=1) if "Camera style:" in body else \
        re.sub(r"(\n\n(?:Shot|Beat) 1 )", "\n\n" + sil + r"\1", body, count=1)
    head = re.sub(r"^\| Audio \d+ \|.*\n", "", head, flags=re.M)
    out = head + body + rest
    n = out.index("## NEGATIVE PROMPT"); e = out.index("\n```", out.index("```", n) + 3)
    negtxt = out[n:e]
    for x in (", music louder than the voice", ", rushed or rapid-fire speech", ", a voice talking over the cutaway", ", the mother speaking",
              ", another presenter voice", ", a male announcer", ", a voice other than Audio 1", ", a changed, re-timed or re-voiced voice-over",
              ", a changed or re-timed voice-over"):
        negtxt = negtxt.replace(x, "")
    out = out[:n] + negtxt + (NEG_TL if talk else NEG) + out[e:]
    return out


def leftovers(md):
    a = md.index("## PROMPT"); b = md.index("## NEGATIVE PROMPT")
    body = md[a:b]
    for part in AUDIO.split("{music}") + [SILENT.format(lens=LENS_FREE), SILENT.format(lens=LENS_NONE), LIPS_TL]:
        body = body.replace(part, "").replace(part.replace(LIPS_ALL, LIPS_TL), "")
    hits = []
    for s in re.split(r"(?<=[.!?])\s+", body):
        t = re.sub(r"script line|(never|does not|doesn't) speak\w*|nobody speaks|no voice|without (a )?words?", "", s, flags=re.I)
        if SILENT_TALK.search(t):  # sped-up, soundless time-lapse talk is allowed (Retailer advising)
            continue
        if re.search(SPEECH, t, re.I) or re.search(r':\s*"[^"]*[À-ỹ]', t) or "Audio 1" in t:
            hits.append(s.strip()[:160])
    return hits


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("md"); ap.add_argument("--out"); ap.add_argument("--check", action="store_true", help="only list leftovers")
    a = ap.parse_args()
    md = open(a.md, encoding="utf-8").read()
    if not a.check:
        md = convert(md)
        open(a.out or a.md, "w", encoding="utf-8").write(md)
    left = leftovers(md)
    for h in left:
        print("REWRITE:", h)
    print(f"{len(left)} sentence(s) still suggest speech" if left else "OK: no speech left")
    sys.exit(1 if left else 0)
