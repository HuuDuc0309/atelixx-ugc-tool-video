#!/usr/bin/env python3
"""Self-review for an Abbott Grow Gold script (any of the 7 templates) before it goes to the prompt step.

Usage:
  python3 check_script.py SCRIPT.md --type lead|ugc|retailer|tvc|promo|animation|trend
                          --format 4pack|single|case --duration 15
                          [--platform tiktok|registry] [--date YYYY-MM-DD]
                          [--shop "<name seen in a reference>"] [--deal "<client deal>"] [--offer "<lead offer>"]

Reads the first markdown table whose header has "Giây" and "VO"; columns by name:
Giây, Shot, Cỡ cảnh, Cú máy, Hành động, Mốc tỉ lệ, VO (Nhạc optional). No SFX column: the soundtrack is voice + music only.
Spoken words are the quoted parts of the VO column ("..."); a speaker label before the quote is fine.
ERROR = fix before delivery (exit 1). WARN = read and decide. Template rules: assets/types.json.
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pace import syl as spoken  # noqa: E402
ASSETS = os.path.join(HERE, "..", "assets")
DEFAULT_FACTS = os.path.join(ASSETS, "products", "abbott-grow-gold-180ml_facts.json")
PRODUCT_WORDS = ["lốc", "hộp", "sản phẩm", "thùng", "pack", "carton", "sữa", "packshot"]
ANCHOR_WORDS = ["tay", "lòng bàn tay", "bàn tay", "ngón", "túi", "hand", "palm", "bag", "fingertip", "balo", "cặp"]
AVOID_SHOTS = ["ecu", "macro", "cận rất sát", "cận sát", "sát ống kính", "góc chéo", "orbit", "xoay quanh",
               "rung tay", "handheld", "lia vụt", "whip", "crash zoom", "zoom giật", "ném", "đưa sát"]
ONLINE_WORDS = ["online", "giỏ hàng", "săn deal", "link", "tiktok shop", "đặt hàng", "chốt đơn"]
INSTORE_BUY = ["ra về", "xách", "đi ra", "thanh toán tại quầy"]
PACKSHOT = r"packshot|đứng (trên|lên|giữa|cạnh|thẳng)|đặt đứng|trên mặt (quầy|bàn|kệ)|đứng xuống"
COUNTER = r"đứng (trên|lên) quầy|đứng xuống|trên mặt quầy|packshot"


def has(text, word):
    return re.search(r"(?<![\wÀ-ỹ])" + re.escape(word) + r"(?![\wÀ-ỹ])", text, re.I) is not None


def parse_table(md):
    lines = md.splitlines()
    for i, l in enumerate(lines):
        if l.strip().startswith("|") and "Giây" in l and "VO" in l:
            head = [c.strip() for c in l.strip().strip("|").split("|")]
            rows = []
            for r in lines[i + 2:]:
                if not r.strip().startswith("|"):
                    break
                cells = [c.strip() for c in r.strip().strip("|").split("|")]
                rows.append(dict(zip(head, cells + [""] * (len(head) - len(cells)))))
            return head, rows
    return None, []


def main():
    types = json.load(open(os.path.join(ASSETS, "types.json"), encoding="utf-8"))
    ap = argparse.ArgumentParser()
    ap.add_argument("md")
    ap.add_argument("--type", required=True, choices=[k for k in types if not k.startswith("_")])
    ap.add_argument("--format", required=True, choices=["4pack", "single", "case"])
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--platform", choices=["tiktok", "registry"], help="default: the template's platform in types.json")
    ap.add_argument("--facts", default=DEFAULT_FACTS)
    ap.add_argument("--date", help="YYYY-MM-DD; default today (seasonal check)")
    ap.add_argument("--deal", default="", help="the client's own deal wording; counts as a specific promo when spoken")
    ap.add_argument("--offer", default="", help="lead offer exactly as the client gave it")
    ap.add_argument("--shop", default="", help="shop name read from the brief or a reference")
    a = ap.parse_args()
    T = types[a.type]
    plat = a.platform or T["platform"]
    md = open(a.md, encoding="utf-8").read()
    facts = json.load(open(a.facts, encoding="utf-8"))
    PL = facts["platforms"][plat]
    head, rows = parse_table(md)
    E, W = [], []
    if not rows:
        print("ERROR no script table found (header needs 'Giây' and 'VO')"); sys.exit(1)
    col = lambda r, *names: next((r[n] for n in names if n in r), "")
    start = lambda r: float(re.match(r"(\d+(?:[.,]\d+)?)", col(r, "Giây")).group(1).replace(",", ".")) if re.match(r"\d", col(r, "Giây")) else 0

    # 1. timeline + duration fits the template
    t = 0.0
    for r in rows:
        m = re.match(r"(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)", col(r, "Giây"))
        if not m:
            E.append(f"row '{col(r,'Giây')}': time must look like '0–3'"); continue
        st, en = (float(x.replace(",", ".")) for x in m.groups())
        if abs(st - t) > 1e-6:
            E.append(f"timeline gap/overlap at {st:g}s (expected {t:g}s)")
        if st != int(st) or en != int(en):
            W.append(f"cut at {st:g}–{en:g}s is not on a whole second")
        t = en
    if abs(t - a.duration) > 1e-6:
        E.append(f"shots end at {t:g}s, expected {a.duration:g}s")
    if int(a.duration) not in T["durations"]:
        W.append(f"{T['name']} usually runs {T['durations']}s, this one is {a.duration:g}s")

    # 2. VO pace, digits, emoji
    vo_all = []
    for r in rows:
        vo = col(r, "VO")
        for q in re.findall(r"[\"“]([^\"”]+)[\"”]", vo):
            vo_all.append((col(r, "Giây"), q))
            if re.search(r"\d", re.sub(r"\b(?:D3|K2)\b", "", q)):
                E.append(f"{col(r,'Giây')}s VO has digits, spell them out: \"{q[:50]}\"")
            if re.search(r"[\U0001F300-\U0001FAFF☀-➿]", q):
                E.append(f"{col(r,'Giây')}s VO has emoji: \"{q[:50]}\"")
    syl = sum(spoken(q) for _, q in vo_all)
    rate = syl / a.duration if a.duration else 0
    print(f"INFO {T['name']} · platform {plat} · VO {syl} spoken syllables / {a.duration:g}s = {rate:.1f}/s (max {T['max_rate']})")
    # each cut must carry its own line: ≤ shot_max syllables per second, the last cut keeps a silent tail
    PACE = types["_pace"]
    for i, r in enumerate(rows):
        m = re.match(r"(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)", col(r, "Giây"))
        if not m:
            continue
        secs = float(m.group(2).replace(",", ".")) - float(m.group(1).replace(",", "."))
        eff = secs - (PACE["tail"] if i == len(rows) - 1 else 0)
        n = sum(spoken(q) for q in re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO")))
        if n and eff > 0 and n / eff > PACE["shot_hard"]:
            E.append(f"{col(r,'Giây')}s: line too long for the cut ({n} syllables in {eff:g}s = {n/eff:.1f}/s, max {PACE['shot_max']}); lengthen the cut or shorten the line")
        elif n and eff > 0 and n / eff > PACE["shot_max"]:
            W.append(f"{col(r,'Giây')}s: line tight for the cut ({n} syllables in {eff:g}s = {n/eff:.1f}/s)")
    if rate > T["max_rate"] + 0.3:
        E.append(f"VO too fast ({rate:.1f}/s); condense")
    elif rate > T["max_rate"]:
        W.append(f"VO fast ({rate:.1f}/s); consider condensing")
    elif rate < 2.2:
        W.append(f"VO sparse ({rate:.1f}/s); dead air unless the shot carries it (music beat, trend move)")

    # 3. count words for the format (VO + action)
    avoid = facts["formats"][a.format]["count_words_to_avoid"]
    for r in rows:
        txt = (" ".join(re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO"))) + " " + col(r, "Hành động")).lower()
        NUM = r"(?:một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|linh|lẻ)"
        txt = re.sub(rf"\b{NUM}(?:\s+{NUM})+\b", lambda m: " " if re.search(r"mươi|mười|trăm|nghìn|ngàn|triệu", m.group(0)) else m.group(0), txt)  # spoken numbers (hai trăm chín mươi hai, hai mươi lăm) are not pack counts
        allowed = {"4pack": {"4"}, "single": {"1"}, "case": {"48"}}[a.format]
        for n, unit in re.findall(r"(\d+)\s*(hộp|lốc|thùng|cartons?|packs?)", txt):
            if n not in allowed and not (a.format == "4pack" and unit == "lốc" and n == "1"):
                E.append(f"{col(r,'Giây')}s says '{n} {unit}', which contradicts the {a.format} format")
        for w in avoid:
            if has(txt, w.lower()):
                E.append(f"{col(r,'Giây')}s uses '{w}', which suggests another count/format for {a.format}")

    # 4. SCALE: every product row has an anchor; avoided shot types
    avoid_shots = [s for s in AVOID_SHOTS if s not in T.get("allow_shots", [])]
    shows_p = lambda r: any(has((col(r, "Hành động") + " " + col(r, "Mốc tỉ lệ")).lower(), w) for w in PRODUCT_WORDS)
    for r in rows:
        act = (col(r, "Hành động") + " " + col(r, "Cú máy") + " " + col(r, "Cỡ cảnh")).lower()
        anchor = col(r, "Mốc tỉ lệ").lower()
        if any(has(col(r, "Hành động").lower(), w) for w in PRODUCT_WORDS) and \
                (not anchor or anchor in ("—", "-") or not any(w in anchor for w in ANCHOR_WORDS)):
            E.append(f"{col(r,'Giây')}s shows the product but has no scale anchor (hand under/beside it, or a bag much taller)")
        for w in avoid_shots:
            if w in act and not re.search(r"(không|cấm|tránh|no |never)[^|]{0,20}" + re.escape(w), act):
                E.append(f"{col(r,'Giây')}s uses '{w}', which breaks scale or count; adapt it")

    def dur(r):
        m = re.match(r"(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)", col(r, "Giây"))
        return (float(m.group(2).replace(",", ".")) - float(m.group(1).replace(",", "."))) if m else 0

    # 5. claims: platform layer first (how it is said), then menus / registry (what is said)
    norm = lambda s: re.sub(r"\s+", " ", s.lower().replace("20%", "hai mươi phần trăm")).strip()
    vo_txt = " ".join(q for _, q in vo_all)
    vo_n = norm(vo_txt)
    for bad, fix in PL["banned"]:
        if has(vo_n, bad):
            E.append(f"[{plat}] VO says '{bad}' → {fix}")
    for bad, why in PL.get("warn", []):
        if has(vo_n, bad):
            W.append(f"[{plat}] '{bad}': {why}")
    reg = facts.get("brand_registry", {})
    comps = reg.get("approved_comparators", ["canxi carbonat"])
    approved = [norm(x) for x in (reg.get("approved_phrases", []) if plat == "registry" else PL.get("approved_phrases", []))]
    vkey = PL["variant_key"]
    for c in facts.get("claims_menu", []):
        for v in c.get(vkey, []) + ([] if plat == "tiktok" else c.get("variants", [])):
            for frag in re.split(r"\{[^}]*\}", v):
                frag = norm(frag).strip(" .,:;!")
                if len(frag.split()) >= 3 and frag not in approved:
                    approved.append(frag)
    if plat == "registry" and "hai mươi phần trăm" in vo_n:
        if "canxi citrat" not in vo_n:
            E.append("claim: 'hai mươi phần trăm' without its subject; the 20% belongs to Canxi Citrat")
        if "hấp thu" not in vo_n:
            E.append("claim: 'hai mươi phần trăm' must be 'khả năng hấp thu Canxi'")
        if not any(c in vo_n for c in comps):
            E.append("claim: the 20% claim has no comparator (so với bản cũ / công thức trước / canxi carbonat)")
    if any(w in vo_n for w in ["canxi citrat", "năm loại canxi", "d3", "k2"]) and \
            not any(v in vo_n for v in reg.get("version_phrases_required_with_ingredients", [])):
        W.append("VO names Canxi Citrat / năm loại Canxi / D3 K2 without a version phrase (bản cải tiến · bản mới · dòng nâng cấp · công thức cải tiến)")
    joined, sents = "", []
    for _, q in vo_all:
        q2 = q.strip()
        joined = (joined + " " + q2.lstrip("…").strip()) if joined.endswith("…") or q2.startswith("…") else (joined + " | " + q2)
    for part in joined.split(" | "):
        for snt in re.split(r"(?<=[.!?])\s+", part.replace("…", " ").strip()):
            if snt.strip():
                sents.append(snt.strip())
    pack = [norm(c) for c in facts["pack_claims_exact"]]
    flagged = False
    words = lambda s: set(re.findall(r"[\wÀ-ỹ]+", s))
    for q in sents:
        ql = norm(q)
        flat = lambda x: re.sub(r"[,.;:!?…]", " ", x).split()
        qf = " ".join(flat(ql))
        covered = " ".join(x for x in approved if " ".join(flat(x)) in qf)
        hits = [k for k in facts["flag_always"] if has(ql, k) and k not in covered
                and not (k in ("bản cũ", "so với bản cũ") and any(c in ql for c in comps))]
        if hits:
            flagged = True
            W.append(f"claim needs sign-off [CẦN DUYỆT]: {hits} in \"{q[:60]}\"")
        if "so với" in ql and not any(c in ql for c in comps):
            flagged = True
            W.append(f"comparator not approved: \"{q[:60]}\" → [CẦN DUYỆT]")
        if any(has(ql, k) for k in facts["claim_keywords"]) and not covered and not hits:
            best = max([len(words(p) & words(ql)) / max(1, len(words(p))) for p in pack + approved] or [0])
            if best < 0.6:
                flagged = True
                W.append(f"claim not found in the menus / pack wording: \"{q[:60]}\" → check or mark [CẦN DUYỆT]")
    if flagged and "[CẦN DUYỆT]" not in md:
        E.append("claims need sign-off but the script has no [CẦN DUYỆT] list")

    # 6. content rule per template
    got_claims = [c["id"] for c in facts["claims_menu"] if c.get("counts", True) and any(has(vo_n, k) for k in c["keys"])]
    add_ons = [c["id"] for c in facts["claims_menu"] if not c.get("counts", True) and any(has(vo_n, k) for k in c["keys"])]
    if plat == "tiktok":
        for c in facts["claims_menu"]:
            if c["id"] in got_claims and c.get("tiktok_ok") is False:
                W.append(f"claim '{c['id']}' is not cleared for TikTok: {c.get('tiktok_note','')}")
    if "protein" in got_claims and not any(i in got_claims for i in ("citrat_20", "d3_k2", "citrat_d3k2", "five_calcium")):
        W.append("claim: the protein line should follow a calcium line, not stand alone")
    if a.format == "4pack":
        for c in facts["claims_menu"]:
            if c["id"] in got_claims and "4pack" in c.get("not_formats", []):
                W.append(f"claim '{c['id']}' carries a number other than the pack count; avoid it in a 4-pack video")
    got_promos = [c["id"] for c in facts["promo_menu"] if any(has(vo_n, k) for k in c["keys"])]
    if a.deal and norm(a.deal) in vo_n:
        got_promos.append("client_deal")
    need = T["content"]
    if need == "promo" and not got_promos:
        E.append("content: a Promo video must say one specific gift / voucher / deal from promo_menu or the client (--deal); 'đang có ưu đãi' does not count")
    elif need == "claim" and not got_claims:
        E.append("content: this template needs one claim from claims_menu")
    elif need == "claim_or_promo" and not got_claims and not got_promos:
        E.append("content: neither a claim nor a specific promo from the menus (facts.json › claims_menu / promo_menu)")
    # every script says at least 2 different claims, in 2 different VO sentences (client rule)
    counting = [c for c in facts["claims_menu"] if c.get("counts", True)]
    claim_sents = [ids for ids in ({c["id"] for c in counting if any(has(norm(q), k) for k in c["keys"])} for q in sents) if ids]
    if len(claim_sents) < 2 or len(set().union(*claim_sents)) < 2 or all(x == claim_sents[0] for x in claim_sents):
        E.append(f"content: the VO needs at least 2 different claims in 2 different lines (found {len(claim_sents)} claim line(s): {claim_sents or '-'})")
    # wording learned from the client's script reviews (Abbott Script Quality Check)
    if re.search(r"(tốt|hiệu quả|mạnh|nhanh) hơn", vo_n):
        E.append("wording: no comparatives ('tốt hơn', 'hiệu quả hơn'); say 'tốt' / 'hiệu quả' (client review)")
    if "synergy" in vo_n and "chất xơ kép" not in vo_n:
        E.append("wording: say 'hệ chất xơ kép Synergy 1', never 'Synergy 1' / 'prebiotic' alone (client review)")
    if "đặt ngay" in vo_n:
        W.append("wording: the client prefers 'săn ngay' over 'đặt ngay'")
    if re.search(r"khai giảng|khai trường|chào cờ", vo_n):
        W.append("wording: kindergarten context; say 'cho bé đi học' / 'bé mẫu giáo', not 'khai giảng' / 'chào cờ' (client review)")
    print(f"INFO content: claims {got_claims or '-'} · claim lines {len(claim_sents)} · promos {got_promos or '-'} · add-ons {add_ons or '-'}")

    # 7. shop name: never a placeholder, never invented
    if re.search(r"\[\s*tên shop\s*\]|\[\s*shop\s*\]", vo_txt.lower()):
        E.append("VO has a [TÊN SHOP] placeholder; with no name in the brief / references say \"shop em\" / \"cửa hàng em\"")
    NAME = r"[A-ZÀ-ỸĐ][\wÀ-ỹ]*(?:\s+[A-ZÀ-ỸĐ][\wÀ-ỹ]*)*"
    for _, q in vo_all:
        found = re.findall(r"(?:[Ss]hop|[Cc]ửa hàng|[Ss]tore|[Mm]art|[Ss]iêu thị)\s+(" + NAME + r")", q) + \
                re.findall(r"(" + NAME + r")\s+(?:Shop|Store|Mart|Baby|Kids|Kid)\b", q)
        for nm in found:
            nm = nm.strip()
            if not nm or nm.lower() in ("em", "abbott", "abbott grow gold", "grow gold", "a bot", "nhắn", "ghé", "tới", "đến", "qua", "mua", "tại", "ở"):
                continue
            if not a.shop:
                E.append(f"VO names a shop ('{nm}') but no --shop was given: a name only when a reference or the brief shows it")
            elif nm.lower() not in a.shop.lower():
                W.append(f"VO shop name '{nm}' differs from --shop '{a.shop}'")

    # 8. season
    try:
        import datetime as _dt
        sys.path.insert(0, HERE)
        import season
        day = _dt.date.fromisoformat(a.date) if a.date else _dt.date.today()
        stt = season.status(day)
        past = season.CAL["past_markers"]
        ok_now = ", ".join(e["name"] for e in stt["active"]) or "(none)"
        for _, q in vo_all:
            ql = q.lower()
            for ev in stt["out"]:
                for w in ev.get("words_out", ev["words"]):
                    if has(ql, w) and not any(has(ql, m) for m in past):
                        W.append(f"out-of-season on {day.isoformat()}: '{w}' ({ev['name']}) in \"{q[:50]}\"; now: {ok_now}")
        if a.format == "4pack" and "ngày đôi" in vo_txt.lower():
            E.append("'ngày đôi' in a 4-pack video ('đôi' suggests 2); say 'sale lớn'")
    except Exception as ex:
        W.append(f"seasonal check skipped: {ex}")

    # 9. COMMERCIAL standard (template-aware)
    for when, q in vo_all:
        for real, said in facts.get("spoken_phonetic", {}).get("map", []):
            if re.search(r"(?<![\wÀ-ỹ])" + r"\s+".join(map(re.escape, real.lower().split())) + r"(?![\wÀ-ỹ])", q.lower()):
                E.append(f"{when}s VO spells the brand as printed ('{real}'); write it as said ('{said}'), run scripts/phonetic.py")
                break
    brand = [b.lower() for b in facts.get("brand_spoken", [])]
    first_half = " ".join(q for r in rows for q in re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO")) if start(r) < a.duration / 2).lower()
    if not any(b in vo_txt.lower() for b in brand):
        E.append("commercial: the product name is never spoken ('A bot gờ râu gôn' / 'gờ râu gôn')")
    elif not any(b in first_half for b in brand) and a.type != "tvc":
        W.append("commercial: the product name is first spoken in the second half; name it earlier")
    share = sum(dur(r) for r in rows if shows_p(r)) / a.duration if a.duration else 0
    if share < T["product_share"]:
        E.append(f"commercial: product on screen {share:.0%} of the time; {T['name']} needs ≥ {T['product_share']:.0%}")
    if T["first_shot_product"] and not shows_p(rows[0]):
        E.append("commercial: the first shot does not show the product")
    elif not any(shows_p(r) for r in rows if start(r) < T["product_by"]):
        W.append(f"commercial: the product appears after {T['product_by']}s; bring it in earlier")
    pool = rows[:-1] if T["store"] else rows
    pat = COUNTER if T["store"] else PACKSHOT
    if T["packshot"] and not any(shows_p(r) and dur(r) >= 2 and re.search(pat, (col(r, "Hành động") + " " + col(r, "Shot")).lower()) for r in pool):
        E.append("commercial: no packshot (the product standing front-on, a hand flat beside it, ≥ 2s"
                 + (", before the CTA, on the counter)" if T["store"] else "; write 'packshot' or 'đứng trên …' in the action)"))
    if T["end_product"] and not shows_p(rows[-1]):
        E.append("commercial: the end frame has no product")
    last = (col(rows[-1], "Hành động") + " " + col(rows[-1], "Cú máy")).lower()
    if not re.search(r"1/5|chừa|lower fifth|clear|end card|khung chữ", last):
        W.append("last shot does not keep space clear for the logo / CTA button / supers")
    if T["lens"] == "warn" and not re.search(r"ống kính|camera|nhìn thẳng", (col(rows[0], "Hành động") + col(rows[-1], "Hành động")).lower()):
        W.append("commercial: nobody addresses the lens in the first or last shot")
    if T["store"] and not re.search(r"quầy", " ".join(col(r, "Hành động") for r in rows).lower()):
        W.append("store template: the counter is never mentioned in the actions")
    if not re.search(r"super|dựng", md.lower()):
        W.append("commercial: no edit notes for supers")

    # 10. CTA + template-specific fields
    tail = " ".join(q for r in rows[-2:] for q in re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO"))).lower()
    if T["cta_any"] and not any(has(tail, w) for w in T["cta_any"]):
        (E if a.type in ("lead", "promo") else W).append(f"CTA: the last two shots do not say any of {T['cta_any']}")
    for w in T["cta_ban"]:
        if has(vo_txt.lower(), w):
            E.append(f"CTA: '{w}' does not belong in a {T['name']} video")
    if T["store"]:
        act_txt = " ".join(col(r, "Hành động") for r in rows).lower()
        if any(w in vo_txt.lower() for w in ONLINE_WORDS) and any(w in act_txt for w in INSTORE_BUY):
            W.append("VO is online but the pictures show an in-store purchase")
    if T.get("needs_offer"):
        offer = a.offer or (re.search(r"^\s*[-*]?\s*Offer:\s*(.+)$", md, re.M | re.I) or [None, ""])[1]
        if not offer.strip() or "<" in offer:
            E.append("lead: no offer (pass --offer or write 'Offer: …' in the header, exactly as the client gave it)")
        elif not re.search(r"\[CẦN XÁC NHẬN\]|đã xác nhận", md):
            W.append("lead: mark the offer and the form fields [CẦN XÁC NHẬN] until the client confirms them")
        if not re.search(r"^\s*[-*]?\s*Form:", md, re.M | re.I):
            W.append("lead: write the form fields in the header ('Form: họ tên, SĐT, tuổi của bé …')")
    if T.get("needs_trend") and not re.search(r"^\s*[-*]?\s*Trend gốc:\s*\S", md, re.M | re.I):
        E.append("trend: write 'Trend gốc: <name / link / audio>' in the header; never invent a trend")
    if T.get("legal_super") and not re.search(r"super pháp lý|chú thích pháp lý|legal super", md.lower()):
        W.append("tvc: no legal super line (the client's approved ad-dossier wording)")

    print(f"{a.md}: {len(rows)} shots, {t:g}s, {a.format}")
    for w in W:
        print("WARN ", w)
    for e in E:
        print("ERROR", e)
    if not E:
        print("OK: all hard checks passed")
    sys.exit(1 if E else 0)


if __name__ == "__main__":
    main()
