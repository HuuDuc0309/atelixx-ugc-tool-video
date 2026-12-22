#!/usr/bin/env python3
"""Write the brand the way it is spoken, in the spoken lines only.

"Abbott Grow Gold" → "A bot gờ râu gôn" · "Grow Gold" → "gờ râu gôn" · "Abbott" → "A bot"
The FIRST spoken brand mention is also made to sound like milk: "sữa A bot gờ râu gôn" / "sữa gờ râu gôn"
(unless "sữa" is already one of the 3 words before it in the same sentence).
(the map is in assets/products/<product>_facts.json › spoken_phonetic)

Run it on every script that comes in (client note, a script written by hand, an old script):
  python3 phonetic.py "Abbott Grow Gold đang có ưu đãi đó!"      # one line → prints the spoken form
  python3 phonetic.py --file script.md                          # rewrites the VO column of the script table in place
  python3 phonetic.py --file script.md --check                  # only reports, changes nothing (exit 1 if any left)

Only spoken text changes: the VO column of the script table (header has "Giây" and "VO"). Titles, edit notes,
supers, the handoff block and descriptions of the printed packaging keep the real spelling "Abbott Grow Gold".
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_FACTS = os.path.join(HERE, "..", "assets", "products", "abbott-grow-gold-180ml_facts.json")


def load_map(facts_path=DEFAULT_FACTS):
    return json.load(open(facts_path, encoding="utf-8"))["spoken_phonetic"]["map"]


def speak(text, pairs=None):
    """Longest names first, case-insensitive, whole words."""
    for real, said in sorted(pairs or load_map(), key=lambda p: -len(p[0])):
        text = re.sub(r"(?<![\wÀ-ỹ])" + r"\s+".join(map(re.escape, real.split())) + r"(?![\wÀ-ỹ])", said, text, flags=re.I)
    return text


BRAND = re.compile(r"(A bot gờ râu gôn|gờ râu gôn)", re.I)


def add_milk(text):
    """Put 'sữa' before the first brand mention in text. Returns (text, done) where done = a brand mention was found."""
    m = BRAND.search(text)
    if not m:
        return text, False
    before = re.split(r"[.!?]", text[:m.start()])[-1].lower().split()[-3:]
    if "sữa" in [w.strip(",:;…\"“") for w in before]:
        return text, True
    pre, word = text[:m.start()], m.group(1)
    starts = pre.strip(' "“') == ""
    milk = ("Sữa " + word[0].lower() + word[1:]) if starts and word[0] in "gG" else ("Sữa " + word if starts else "sữa " + word)
    return pre + milk + text[m.end():], True


def convert_table(md, pairs):
    """Rewrite only the VO cells of the first script table. Returns (new_md, number_of_cells_changed)."""
    lines, changed = md.splitlines(), 0
    for i, l in enumerate(lines):
        if l.strip().startswith("|") and "Giây" in l and "VO" in l:
            head = [c.strip() for c in l.strip().strip("|").split("|")]
            vo = head.index("VO")
            milk_done = False
            for j in range(i + 2, len(lines)):
                if not lines[j].strip().startswith("|"):
                    break
                cells = lines[j].strip().strip("|").split("|")
                if vo < len(cells):
                    new = speak(cells[vo], pairs)
                    if not milk_done:
                        new, milk_done = add_milk(new)
                    if new != cells[vo]:
                        cells[vo] = new
                        lines[j] = "|" + "|".join(cells) + "|"
                        changed += 1
            break
    return "\n".join(lines) + ("\n" if md.endswith("\n") else ""), changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("text", nargs="?")
    ap.add_argument("--file")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--facts", default=DEFAULT_FACTS)
    a = ap.parse_args()
    pairs = load_map(a.facts)
    if a.file:
        md = open(a.file, encoding="utf-8").read()
        new, n = convert_table(md, pairs)
        if a.check:
            print(f"{a.file}: {n} VO cell(s) still use the printed brand spelling")
            sys.exit(1 if n else 0)
        open(a.file, "w", encoding="utf-8").write(new)
        print(f"{a.file}: {n} VO cell(s) rewritten")
    elif a.text:
        print(add_milk(speak(a.text, pairs))[0])
    else:
        ap.error("give a text or --file")


if __name__ == "__main__":
    main()
