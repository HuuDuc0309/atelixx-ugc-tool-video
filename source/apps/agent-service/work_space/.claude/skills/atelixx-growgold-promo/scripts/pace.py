"""Spoken-syllable count for Vietnamese VO, shared by compose.py and check_script.py.

Vietnamese words are one syllable each; Latin words and acronyms are counted as they are read aloud
(DHA = đê-hát-a, Tryptophan = tríp-tô-phan, Canxi = can-xi), so pacing matches the real voice.
"""
import re

SPOKEN = {
    "canxi": 2, "citrat": 2, "vitamin": 3, "tryptophan": 3, "cholin": 2, "choline": 2, "taurin": 2,
    "taurine": 2, "lutein": 3, "inulin": 3, "protein": 2, "vani": 2, "balo": 2, "voucher": 2, "lego": 2,
    "online": 2, "video": 3, "tiktok": 2, "shop": 1, "mom": 1, "mommy": 2, "combo": 2, "deal": 1, "sale": 1,
    "freeship": 2, "abbott": 2, "baby": 2, "mark": 1, "luxury": 3, "live": 1, "livestream": 2, "grow": 1, "gold": 1, "omega": 3, "iq": 2, "fos": 3,
}


def word(tok):
    low = tok.lower()
    if low in SPOKEN:
        return SPOKEN[low]
    if re.fullmatch(r"[A-Z]{2,}\d*", tok):      # DHA, HMO, ARA2 -> letter by letter
        return len(tok)
    if re.fullmatch(r"[A-Za-z]\d+", tok):      # D3, K2 -> "đê ba"
        return 1 + len(tok) - 1
    return 1


def syl(s):
    return sum(word(t) for t in re.findall(r"[\wÀ-ỹ]+", s or ""))
