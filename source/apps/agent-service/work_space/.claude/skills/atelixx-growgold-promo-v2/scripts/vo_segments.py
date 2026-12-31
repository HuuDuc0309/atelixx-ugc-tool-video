#!/usr/bin/env python3
"""Turn the VO column of a script table into the `segments` for the `generate_voice` tool.

  python3 vo_segments.py script.md [--rate 3.3] [--voice-tempo 1.3] [--out segments.json]

Reads the first table whose header has "Giây" and "VO" (the same table phonetic.py / check_script.py read).
One spoken line = one segment. A "↳ (tiếp câu trên)" row only lengthens the line before it; a claim split across
two rows ("…" at the end of one, "…" at the start of the next) becomes ONE segment. `pauseAfterSec` is the silence
that keeps the NEXT line on its own cut: (next line's start second) - (this line's start + its estimated speaking time),
never below 0 and at most 5 (the tool's limit); the last segment has none (a trailing pause is dropped anyway).
Speaking time is estimated as spoken syllables / --rate (scripts/pace.py counts DHA = 3, Canxi = 2, digits as they are read).

Voice speed ("tempo", voice.json in the scratch folder or --voice-tempo, see scripts/pace.py): the whole voice track,
pauses included, is played `tempo` times faster when the video is assembled. So the estimate uses 3.3 x tempo syllables
per second, and `pauseAfterSec` (the pause BEFORE the speed-up) is the pause wanted in the video x tempo: after the
speed-up each line still starts on its cut. With no voice.json (tempo 1.0) the estimate is 3.5 per second.

The text is made ready for a voice engine: DHA / D3 / K2 / 3A are spelled the way they are read. Digits stay as written
("27/12", "20%": the voice reads them). Exit 0 = the JSON between the markers is ready to pass as `segments`;
exit 1 = fix the script's VO column and run phonetic.py / this script again.
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pace import NATURAL_RATE, load_tempo, syl  # noqa: E402

MAX_CHARS, MAX_SEGMENTS, MAX_PAUSE = 500, 20, 5.0
# written the way a Vietnamese voice reads them (whole tokens, case-sensitive)
SPELL = [("DHA", "đê hát a"), ("D3", "đê ba"), ("K2", "ca hai"), ("3A", "ba a")]
ALLOWED_CAPS = {"A", "VO"}
MAX_OVERRUN = 1.08  # past the video's end by more than this = the mixer (atempo <= 1.1) may cut the voice off
TIME = re.compile(r"(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)")
QUOTED = re.compile(r'["“]([^"”]+)["”]')


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def read_rows(md):
    lines = md.splitlines()
    for i, l in enumerate(lines):
        if l.strip().startswith("|") and "Giây" in l and "VO" in l:
            head = cells(l)
            gi, vi = head.index("Giây"), head.index("VO")
            rows = []
            for j in range(i + 2, len(lines)):
                if not lines[j].strip().startswith("|"):
                    break
                c = cells(lines[j])
                if len(c) > max(gi, vi):
                    rows.append((c[gi], c[vi]))
            return rows
    return None


def parse_lines(rows, errors):
    out, cur, open_ext = [], None, False
    for sec, vo in rows:
        m = TIME.search(sec)
        if not m:
            errors.append(f"cannot read the seconds of a row: {sec!r}")
            continue
        a, b = float(m.group(1)), float(m.group(2))
        v = vo.strip()
        if v.startswith("↳") or re.match(r"^\(\s*tiếp", v, re.I):
            if cur is not None and open_ext:
                cur["end"] = b
            continue
        q = QUOTED.search(v)
        if q:
            text = q.group(1).strip()
        elif not v or v in {"—", "-", "–"} or v.lower().startswith("(nhạc"):
            open_ext = False
            continue
        else:
            text = re.sub(r"^[^:]{1,20}:\s*", "", v).strip()
        if cur is not None and cur["text"].endswith("…") and text.startswith("…"):
            cur["text"] = cur["text"][:-1].rstrip() + " " + text[1:].lstrip()  # one claim split over two rows
            cur["end"] = b
        else:
            cur = {"text": text, "start": a, "end": b}
            out.append(cur)
        open_ext = True
    return out


def spoken(text):
    t = text.replace("…", " ").replace("..", ".")
    for real, said in SPELL:
        t = re.sub(r"(?<![\wÀ-ỹ])" + re.escape(real) + r"(?![\wÀ-ỹ])", said, t)
    t = re.sub(r"\s+", " ", t).strip()
    return t[:1].upper() + t[1:]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("md")
    ap.add_argument("--rate", type=float, help="natural speaking speed used to estimate each line, syllables per second "
                    f"(default {NATURAL_RATE} with a voice tempo, 3.5 without)")
    ap.add_argument("--voice-tempo", type=float, help="voice speed (manual tests); default: voice.json, else 1.0")
    ap.add_argument("--out", help="also write the JSON to this scratch file (a bare file name)")
    a = ap.parse_args()
    md = open(a.md, encoding="utf-8").read()
    errors, warns = [], []
    tempo = load_tempo(a.voice_tempo)
    rate = a.rate or (NATURAL_RATE if tempo > 1 else 3.5)
    rows = read_rows(md)
    if rows is None:
        sys.exit("ERROR no script table with 'Giây' and 'VO' columns found in " + a.md)
    lines = parse_lines(rows, errors)
    if not lines:
        errors.append("the VO column has no spoken line")
    segs, est = [], []
    for ln in lines:
        txt = spoken(ln["text"])
        if not txt:
            continue
        segs.append({"text": txt})
        est.append(max(0.3, syl(ln["text"]) / (rate * tempo)))  # seconds in the video (after the speed-up)
        ln["spoken"] = txt
    kept = [ln for ln in lines if ln.get("spoken")]
    clock = 0.0  # where the voice really is: a line that runs over pushes the next one later
    for i, (ln, s) in enumerate(zip(kept, segs)):
        begin = clock if tempo > 1 else ln["start"]
        spoken_end = clock + est[i]
        if len(s["text"]) > MAX_CHARS:
            errors.append(f"line {i + 1} has {len(s['text'])} characters (limit {MAX_CHARS}): split or shorten it")
        caps = sorted({w for w in re.findall(r"\b[A-Z]{2,}\b", s["text"]) if w not in ALLOWED_CAPS})
        if caps:
            warns.append(f"line {i + 1} has capital-letter words a voice may spell out: {caps}; write them the way they are read")
        if i + 1 < len(kept):
            gap = kept[i + 1]["start"] - (begin + est[i])
            if gap < -0.3:
                warns.append(f"line {i + 1} (~{est[i]:.1f}s of speech from {ln['start']:g}s) runs past the next line's start at "
                             f"{kept[i + 1]['start']:g}s: shorten it, or accept that the voice trims silences")
            pause = round(min(MAX_PAUSE, max(0.0, gap) * tempo), 1)
            if pause > 0:
                s["pauseAfterSec"] = pause
        clock = spoken_end + s.get("pauseAfterSec", 0) / tempo
    if len(segs) > MAX_SEGMENTS:
        errors.append(f"{len(segs)} segments (limit {MAX_SEGMENTS}): merge short neighbouring lines")
    if kept and kept[0]["start"] > 0.01:
        warns.append(f"the first line starts at {kept[0]['start']:g}s but a voice track starts at 0s (no leading pause); "
                     "move the hook line to the first cut")
    chars = sum(len(s["text"]) for s in segs)
    total_est = sum(est) + sum(s.get("pauseAfterSec", 0) for s in segs[:-1]) / tempo
    end = max((ln["end"] for ln in kept), default=0)
    video_end = max((float(m.group(2)) for m in (TIME.search(sec) for sec, _ in rows) if m), default=end)
    if tempo > 1 and total_est > video_end * MAX_OVERRUN:
        errors.append(f"the voice needs ~{total_est:.1f}s for a {video_end:g}s video (voice speed {tempo:g}x): it would be cut off; "
                      "shorten the VO column")
    elif tempo > 1 and total_est > video_end + 0.05:
        warns.append(f"the voice (~{total_est:.1f}s) is a little longer than the {video_end:g}s video; shorten a line if you can")
    speed = f" at voice speed {tempo:g}x" if tempo > 1 else ""
    print(f"VO: {len(segs)} segment(s) · {chars} characters · ~{total_est:.1f}s of voice (incl. pauses){speed} · last line ends at {end:g}s")
    for w in warns:
        print("WARN ", w)
    for e in errors:
        print("ERROR", e)
    payload = {"segments": segs}
    text = json.dumps(payload, ensure_ascii=False)
    if a.out:
        if os.path.basename(a.out) != a.out:
            sys.exit("ERROR --out takes a bare file name (it is written into the scratch folder)")
        open(a.out, "w", encoding="utf-8").write(text)
    if not errors:
        print("OK: pass exactly this object as the arguments of generate_voice")
        print("===== BEGIN SEGMENTS =====")
        print(text)
        print("===== END SEGMENTS =====")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
