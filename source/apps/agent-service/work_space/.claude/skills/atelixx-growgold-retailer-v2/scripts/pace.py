"""Spoken-syllable count for Vietnamese VO and the voice speed, shared by compose.py, check_script.py and vo_segments.py.

Vietnamese words are one syllable each; Latin words and acronyms are counted as they are read aloud
(DHA = đê-hát-a, Tryptophan = tríp-tô-phan, Canxi = can-xi), so pacing matches the real voice.
Digits may stay in the VO (the voice reads "27/12" as "ngày hai mươi bảy tháng mười hai"); they are
counted as the words they are read as (expand_numbers).

Voice speed ("tempo"): the voice track is played faster when the video is assembled (template.json ›
voice.tempo, 1.0 to 1.5). The system writes it to `voice.json` ({"tempo": 1.3}) in the run's scratch folder,
which is the working directory of these scripts. No file = 1.0 (natural speed).
"""
import functools, json, os, re, sys

TEMPO_MIN, TEMPO_MAX = 1.0, 1.5
# syllables per second at tempo 1.0, the whole VO read in one go (no pauses). Measured 25/12 with the voice in use:
# 81 syllables in 14.76s at 1.3x = 5.49/s = 4.22 at 1.0
NATURAL_RATE = 4.2
VOICE_FILE = "voice.json"

SPOKEN = {
    "canxi": 2, "citrat": 2, "vitamin": 3, "tryptophan": 3, "cholin": 2, "choline": 2, "taurin": 2,
    "taurine": 2, "lutein": 3, "inulin": 3, "protein": 2, "vani": 2, "balo": 2, "voucher": 2, "lego": 2,
    "online": 2, "video": 3, "tiktok": 2, "shop": 1, "mom": 1, "mommy": 2, "combo": 2, "deal": 1, "sale": 1,
    "freeship": 2, "abbott": 2, "baby": 2, "mark": 1, "luxury": 3, "live": 1, "livestream": 2, "grow": 1, "gold": 1, "omega": 3, "iq": 2, "fos": 3,
}

_DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]
_GROUPS = ["", "nghìn", "triệu", "tỷ"]
_UNITS = {"mg": "mi li gam", "ml": "mi li lít", "kg": "ki lô gam", "cm": "xen ti mét", "k": "nghìn", "đ": "đồng", "h": "giờ", "tr": "triệu"}
_NO_LETTER = r"(?<![^\W\d_])"  # not glued to a letter before it (D3, K2, B12 stay as written)

def _below_thousand(n, full):
    """Words of 1..999. full = a higher group came before it, so missing hundreds are still read."""
    out = []
    h, r = divmod(n, 100)
    if h or full:
        out += [_DIGITS[h], "trăm"]
    tens, unit = divmod(r, 10)
    if tens == 0:
        if unit:
            out += (["linh"] if out else []) + [_DIGITS[unit]]
        return out
    out += ["mười"] if tens == 1 else [_DIGITS[tens], "mươi"]
    if unit:
        out.append("mốt" if unit == 1 and tens > 1 else "lăm" if unit == 5 else _DIGITS[unit])
    return out

def num_words(n):
    """A whole number as it is read aloud ("292" -> "hai trăm chín mươi hai")."""
    n = int(n)
    if n == 0:
        return _DIGITS[0]
    if n >= 10 ** 12:
        return " ".join(_DIGITS[int(d)] for d in str(n))
    groups = []
    while n:
        n, g = divmod(n, 1000)
        groups.append(g)
    out = []
    for i in range(len(groups) - 1, -1, -1):
        if groups[i]:
            out += _below_thousand(groups[i], bool(out)) + ([_GROUPS[i]] if _GROUPS[i] else [])
    return " ".join(out)

def _whole(s):
    """A run of digits: a phone-like string (leading 0 or very long) is read digit by digit."""
    if (len(s) > 2 and s.startswith("0")) or len(s) > 9:
        return " ".join(_DIGITS[int(d)] for d in s)
    return num_words(int(s))

def _number(s):
    """'292', '1.000.000', '1,5' or '9.9' as words."""
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+", s):
        return num_words(int(s.replace(".", "")))
    for sep, said in ((",", "phẩy"), (".", "chấm")):
        if sep in s:
            a, b = s.split(sep, 1)
            return f"{_whole(a)} {said} {_whole(b)}"
    return _whole(s)

def _date(m):
    d, mo, y = int(m.group(1)), int(m.group(2)), m.group(3)
    if not (1 <= d <= 31 and 1 <= mo <= 12):
        return m.group(0)
    before = m.string[:m.start()].rstrip().lower()
    day = "" if before.endswith(("ngày", "mùng", "mồng")) else "ngày "
    return f" {day}{num_words(d)} tháng {num_words(mo)}" + (f" năm {num_words(int(y))}" if y else "") + " "

def expand_numbers(text):
    """The text with its digits written the way a Vietnamese voice reads them (for counting and claim matching)."""
    t = text or ""
    if not re.search(r"\d", t):
        return t
    num = r"\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?"
    t = re.sub(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}|\d{2}))?(?![\d/])", _date, t)
    t = re.sub(_NO_LETTER + rf"(?<![\d.,])({num})\s*%", lambda m: f" {_number(m.group(1))} phần trăm ", t)
    t = re.sub(_NO_LETTER + rf"(?<![\d.,])({num})\s*(mg|ml|kg|cm)(?![^\W\d_])",
               lambda m: f" {_number(m.group(1))} {_UNITS[m.group(2).lower()]} ", t, flags=re.I)
    t = re.sub(_NO_LETTER + rf"(?<![\d.,])({num})(k|đ|h|tr)(?![^\W\d_])",
               lambda m: f" {_number(m.group(1))} {_UNITS[m.group(2).lower()]} ", t, flags=re.I)
    t = re.sub(_NO_LETTER + rf"(?<![\d.,])({num})(?![^\W\d_]|\d)", lambda m: f" {_number(m.group(1))} ", t)
    return re.sub(r" +", " ", t).strip()

def word(tok):
    low = tok.lower()
    if low in SPOKEN:
        return SPOKEN[low]
    if re.fullmatch(r"[A-Z]{2,}\d*", tok):      # DHA, HMO, ARA2 -> letter by letter
        return len(tok)
    if re.fullmatch(r"[A-Za-z]\d+", tok):      # D3, K2 -> "đê ba"
        return 1 + len(tok) - 1
    return 1

@functools.lru_cache(maxsize=4096)
def _syl(s):
    return sum(word(t) for t in re.findall(r"[\wÀ-ỹ]+", expand_numbers(s)))

def syl(s):
    return _syl(s or "")

def clamp_tempo(value):
    """A usable tempo, or None when the value is not a number."""
    if isinstance(value, bool):
        return None
    try:
        t = float(value)
    except (TypeError, ValueError):
        return None
    if t != t:  # NaN
        return None
    return min(TEMPO_MAX, max(TEMPO_MIN, t))

def load_tempo(cli=None):
    """--voice-tempo (manual tests) wins, else voice.json in the working directory, else 1.0."""
    if cli is not None:
        t = clamp_tempo(cli)
        return TEMPO_MIN if t is None else t
    path = os.path.join(os.getcwd(), VOICE_FILE)
    if not os.path.isfile(path):
        return TEMPO_MIN
    try:
        with open(path, encoding="utf-8") as f:
            t = clamp_tempo(json.load(f)["tempo"])
    except (OSError, ValueError, KeyError, TypeError):
        t = None
    if t is None:
        print(f"warning: {VOICE_FILE} ignored (no usable tempo)", file=sys.stderr)
        return TEMPO_MIN
    return t
