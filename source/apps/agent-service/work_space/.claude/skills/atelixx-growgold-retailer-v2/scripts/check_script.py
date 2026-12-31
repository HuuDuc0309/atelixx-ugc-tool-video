#!/usr/bin/env python3
"""Self-review for an Abbott Grow Gold script (any of the 7 templates) before it goes to the prompt step.

Usage:
  python3 check_script.py SCRIPT.md --type lead|ugc|retailer|tvc|promo|animation|trend
                          --format 4pack|single|case --duration 15
                          [--platform tiktok|registry] [--date YYYY-MM-DD]
                          [--shop "<name seen in a reference>"] [--deal "<client deal>"] [--offer "<lead offer>"]
                          [--note-line] [--note-numbers "<numbers / dates of the customer note, e.g. 27 12>"]

Reads the first markdown table whose header has "Giây" and "VO"; columns by name:
Giây, Shot, Cỡ cảnh, Cú máy, Hành động, Mốc tỉ lệ, VO (Nhạc optional). No SFX column: the soundtrack is voice + music only.
Spoken words are the quoted parts of the VO column ("..."); a speaker label before the quote is fine.
ERROR = fix before delivery (exit 1). WARN = read and decide. Template rules: assets/types.json.
"""
import argparse, json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pace import expand_numbers, load_tempo, syl as spoken  # noqa: E402
import lines as linelib  # noqa: E402
ASSETS = os.path.join(HERE, "..", "assets")
DEFAULT_FACTS = os.path.join(ASSETS, "products", "abbott-grow-gold-180ml_facts.json")
PRODUCT_WORDS = ["lốc", "hộp", "sản phẩm", "thùng", "pack", "carton", "sữa", "packshot"]
ANCHOR_WORDS = ["tay", "lòng bàn tay", "bàn tay", "ngón", "túi", "hand", "palm", "bag", "fingertip", "balo", "cặp"]
AVOID_SHOTS = ["ecu", "macro", "cận rất sát", "cận sát", "sát ống kính", "góc chéo", "orbit", "xoay quanh",
               "rung tay", "handheld", "lia vụt", "whip", "crash zoom", "zoom giật", "ném", "đưa sát"]
ONLINE_WORDS = ["online", "giỏ hàng", "săn deal", "link", "tiktok shop", "đặt hàng", "chốt đơn"]
INSTORE_BUY = ["ra về", "xách", "đi ra", "thanh toán tại quầy"]
# Digits are fine in the VO (the voice reads them); claim numbers are still checked, as words.
NUMW = r"(?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|linh|lẻ|phẩy|chấm)"
PROMO_WORDS = r"(?:giảm|sale|off|ưu đãi|khuyến mãi|khuyến mại|voucher|chiết khấu|tặng|hoàn)"
# "giảm 20%" is the shop's discount, not a product claim
DISCOUNT = rf"(?<![\wÀ-ỹ]){PROMO_WORDS}(?: (?!tăng |hấp )\S+){{0,3}}? (?:{NUMW} )+phần trăm"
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


# ---- every hard cut changes the setup (no jump cut): shared with check_script.py ----
_MOVES = re.compile(r"máy tĩnh( ngang vai)?|máy cầm tay êm|tua nhanh( \(timelapse\))?|nền tua nhanh|khung dưới cằm|chỉ thấy tay|mở rộng dần|"
                    r"(gimbal|slider)( (tiến|lùi|ngang|theo|chạy theo|hạ|dừng|mở))*( (rất )?chậm)?( theo bước [^,]*)?")
_PLACES = [("store", r"quầy|kệ|máy tính tiền|cửa hàng"), ("kitchen", r"bếp|bàn ăn|tủ lạnh"), ("living", r"sofa|phòng khách|bàn trà|thảm"),
           ("park", r"công viên|ghế đá|bãi cỏ"), ("yard", r"sân|xe chòi"), ("school", r"cổng trường|lớp|cô giáo"),
           ("car", r"ghế ô tô|ghế sau|trên xe"), ("door", r"cửa nhà|ra cửa|bậc cửa"), ("desk", r"bàn học|góc học tập|tập tô")]


def cam_pos(cam):
    """Camera position of a 'Cú máy' cell with the moves stripped (qua vai mẹ khách, dọc quầy từ đầu trái, ngang tầm bé…)."""
    return re.sub(r"[ ,]+", " ", _MOVES.sub(" ", cam.lower())).strip()


def place(action):
    a = action.lower()
    return next((k for k, rx in _PLACES if re.search(rx, a)), "")


def same_setup(p, q):
    """p, q = (size, cam, action). True when the cut would be a jump cut: same place, same size and same camera position."""
    return place(p[2]) == place(q[2]) and p[0] == q[0] and cam_pos(p[1]) == cam_pos(q[1])

def key_of(text):
    """A sentence reduced to its words (digits spoken), to compare it with a line of pools.json."""
    return " ".join(re.findall(r"[\wÀ-ỹ]+", expand_numbers(text.lower()).lower()))


def load_pools():
    try:
        with open(os.path.join(ASSETS, "pools.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def line_rules():
    """{id or text: rule} of the lines of pools.json that carry conditions (approved copy)."""
    try:
        return list(linelib.parse(load_pools()).values())
    except KeyError:
        return []


def claim_parts(sentence, joins):
    """The claim sentences inside one sentence: compose joins two claims with ", <pools.json > claim_join> "."""
    if not joins:
        return [sentence]
    rx = r",\s*(?:" + "|".join(re.escape(j.lower()) for j in joins) + r")(?![\wÀ-ỹ])"
    return re.split(rx, sentence)


def rule_in(rules, sentence):
    """The rule whose line this sentence is, word for word ({DEAL} stands for anything); {} when it is not one."""
    key = key_of(sentence)
    for r in rules:
        parts = [re.escape(key_of(p)) for p in r["text"].split("{DEAL}")]
        if re.fullmatch(r" ?.*? ?".join(parts), key):
            return r
    return {}


def check_line_conditions(sents, rules, facts, a, E):
    """The conditions of the approved lines still hold after the soft lines were rewritten."""
    found = [rule_in(rules, q) for q in sents]
    keys = {c["id"]: c["keys"] for c in facts["claims_menu"] if c.get("counts", True)}
    claim_of = lambda q: {i for i, ks in keys.items() if any(has(expand_numbers(q.lower()), k) for k in ks)}
    for i, r in enumerate(found):
        if not r:
            continue
        tag, after = r.get("id", ""), sents[i + 1] if i + 1 < len(sents) else ""
        nxt = found[i + 1] if i + 1 < len(found) else {}
        then = r.get("then")
        if then == "claim" and not claim_of(after):
            E.append(f"approved line {tag}: the claim must come right after it: \"{sents[i][:50]}\"")
        elif then == "origin" and nxt.get("tag") != "origin":
            E.append(f"approved line {tag}: an origin line (nguồn hàng / tem nhãn, as written in pools.json) must follow it")
        elif then not in (None, "claim", "origin") and nxt.get("id") != then:
            E.append(f"approved line {tag}: line {then} of pools.json must follow it")
        if r.get("claims"):
            first = next((claim_of(q) for q in sents[i + 1:] if claim_of(q)), set())
            if not first & set(r["claims"]):
                E.append(f"approved line {tag}: the claim after it must be one of {r['claims']} (absorption), not {sorted(first) or '-'}")
        if r.get("only_after") and (i == 0 or found[i - 1].get("id") != r["only_after"]):
            E.append(f"approved line {tag}: it only follows line {r['only_after']}")
        if r.get("before") == "claim" and not claim_of(after):
            E.append(f"approved line {tag}: it stands right before a claim")
        if r.get("needs") == "deal" and not a.deal:
            E.append(f"approved line {tag}: only when the customer has a real offer (--deal)")
        if r.get("needs") == "voucher" and not re.match(r"\s*voucher\b", a.deal, re.I):
            E.append(f"approved line {tag}: only when the customer typed a voucher (--deal \"voucher ...\")")


def check_frame(md, rows, dur_of, errors, warnings):
    """Legacy tables carry no role labels. Rules tables keep one role per cut."""
    header = re.search(r'^[-*] Kiểu cảnh:[ \t]*(.*)$', md, re.M)
    if not header:
        warnings.append('No Kiểu cảnh header; skipping 15s frame rules')
        return
    kinds = [x.strip() for x in header[1].split('→')]
    counts = {k: kinds.count(k) for k in kinds}
    one = {'open', 'kid_open', 'sell', 'point_pack', 'packshot', 'pay', 'cta', 'drink', 'kid_moment'}
    def require(ok, message):
        if not ok:
            errors.append('Kiểu cảnh: ' + message)
    require(len(kinds) == len(rows) and 6 <= len(kinds) <= 7 + ('(ghi chú)' in md),
            'expected one kind per cut, 6–7 cuts (+1 with a note) in 15s')
    require(kinds[0] in ('open', 'kid_open') and kinds.count('open') + kinds.count('kid_open') == 1,
            'start with exactly one open or kid_open')
    require(all(k in one and n == 1 for k, n in counts.items() if k != 'claim_point'), 'unknown or repeated kind')
    require(1 <= kinds.count('claim_point') <= 2 and not any(x == y == 'claim_point' for x, y in zip(kinds, kinds[1:])),
            'need one or two non-adjacent claim_point cuts')
    require(not ('drink' in kinds and ('kid_open' in kinds or 'kid_moment' in kinds)), 'mixed child locations')
    heroes = {'point_pack', 'packshot'}
    require(heroes.intersection(kinds), 'missing point_pack or packshot')
    require(sum(k in heroes or k == 'sell' for k in kinds) <= (2 if 'pay' in kinds else 3), 'too many product cuts')
    if 'cta' in kinds or 'pay' in kinds:
        require(kinds[-2:] == ['pay', 'cta'], 'payment must be followed only by the final CTA')
    else:
        require(kinds[-1] in heroes, 'end on a product shot without CTA')
    product = heroes | {'sell', 'claim_point'}
    close = [k in product and row.get('Cỡ cảnh') == 'MCU' for k, row in zip(kinds, rows)]
    require(not any(x and y for x, y in zip(close, close[1:])), 'adjacent product close-ups')
    # The mother interacts in at most pools.json › max_mom_touch cuts (the CTA hand-over does not count).
    pools = load_pools()
    mom = set(pools.get('mom_touch_ids') or [])
    if mom:
        acts = [t for shots in pools['shots'].values() for x in shots if x['id'] in mom
                for t in (x['action'], (x.get('nf') or {}).get('action')) if t]
        hits = [i + 1 for i, (k, row) in enumerate(zip(kinds, rows))
                if k != 'cta' and any(t in row.get('Hành động', '') for t in acts)]
        require(len(hits) <= pools['max_mom_touch'],
                f'the mother interacts in cuts {hits}; at most {pools["max_mom_touch"]} such cut (+ the CTA hand-over)')
    notes = [i for i, row in enumerate(rows) if '(ghi chú)' in row.get('VO', '').lower()]
    if notes:
        require(notes == [len(rows) - 2], 'the note must be on the penultimate cut')
    if len(kinds) != len(rows) or not rows:
        return
    standing = [bool(re.search(r'đứng (?:yên nét )?trên mặt quầy', row.get('Hành động', '').lower())) for row in rows]
    if 'cta' not in kinds:
        require(standing[-1] and '1/5' in rows[-1].get('Hành động', ''), 'keep the pack standing and bottom fifth clear')
    require(any(ok and k in heroes | {"claim_point"} and dur_of(row) >= 2
                for k, row, ok in zip(kinds[:-1], rows[:-1], standing[:-1])), "missing earlier 2s counter hero")


def check_frame_v2(rows, errors, warnings):
    """rule_v2 tables (header "Kiểu cảnh v2"): the rules of pools.json > rule_v2, counts from shot_config.json when the
    working dir has one. Shots are recognised by their action text. Returns {row index: shot} of the recognised rows."""
    pools = load_pools()
    cfg = dict(pools.get('rule_v2') or {})
    try:
        with open('shot_config.json', encoding='utf-8') as f:
            cfg.update(json.load(f))
    except (OSError, ValueError, TypeError):
        pass  # compose.py is the one that rejects a bad file
    def require(ok, message):
        if not ok:
            errors.append('Kiểu cảnh v2: ' + message)
    require(cfg['minShots'] <= len(rows) <= cfg['maxShots'], f"{len(rows)} cuts; expected {cfg['minShots']}–{cfg['maxShots']}")
    lib = {s['id']: s for pool in pools['shots'].values() for s in pool}
    tags = {i: re.split(r'\s*[,/]\s*', t) for i, t in cfg['shots'].items()}
    ids = []
    for i, row in enumerate(rows):
        hits = [(len(t), sid) for sid, s in lib.items() for t in (s['action'], (s.get('nf') or {}).get('action'))
                if t and t in row.get('Hành động', '')]
        ids.append(max(hits)[1] if hits else None)
        if not hits:
            warnings.append(f'Kiểu cảnh v2: cut {i + 1} is not a library action; its shot rules are not checked')
    found = [x for x in ids if x]
    require(len(found) == len(set(found)), 'the same shot twice')
    then = cfg.get('then') or {}
    for i, x in enumerate(ids):
        require(not x or x in tags or x in then.values(), f'cut {i + 1}: shot {x} is not in rule_v2.shots')
        require(('open' in tags.get(x, [])) == (i == 0) or not x, f'cut {i + 1}: exactly the first cut is an "open" shot')
        for leader, follower in then.items():
            require(x != leader or ids[i + 1:i + 2] == [follower], f'shot {follower} must come right after {leader}')
            require(x != follower or (i and ids[i - 1] == leader), f'shot {follower} only comes right after {leader}')
    claims = sum('claim_point' in tags.get(x, []) for x in found)
    unknown = len(ids) - len(found)
    require(claims <= cfg['maxClaimShots'] and claims + unknown >= cfg['minClaimShots'],
            f"{claims} claim shot(s); expected {cfg['minClaimShots']}–{cfg['maxClaimShots']}")
    for one in found:
        for other in set(cfg.get('exclude', {}).get(one, [])) & set(found) - {one}:
            require(False, f'shots {one} and {other} never go together')
        for other in set(cfg.get('restrict', {}).get(one, [])) & set(found) - {one}:
            warnings.append(f'Kiểu cảnh v2: shots {one} and {other} are better not together')
    drink = [x for x in found if x.startswith('drink_')]
    kid = [x for x in found if x.startswith('kid_') or lib[x].get('kid')]
    require(not (drink and kid), f'the child drinking at home ({drink}) and in the store ({kid}) in one video')
    mom = set(pools.get('mom_touch_ids') or [])
    hits = [i + 1 for i, x in enumerate(ids[:-1]) if x in mom]  # the last cut is exempt
    require(len(hits) <= int(pools.get('max_mom_touch') or 0),
            f'the mother interacts in cuts {hits}; at most {pools.get("max_mom_touch")} such cut (+ the ending)')
    if cfg.get('ending_last') is True:
        require(not any(x and x.startswith('cta_') for x in ids[:-1]), 'a cta_* shot must be the last cut')
    notes = [i for i, row in enumerate(rows) if '(ghi chú)' in row.get('VO', '').lower()]
    require(not notes or notes == [len(rows) - 2], 'the note must be on the penultimate cut')
    return {i: lib[x] for i, x in enumerate(ids) if x}


def main():
    types = json.load(open(os.path.join(ASSETS, "types.json"), encoding="utf-8"))
    ap = argparse.ArgumentParser()
    ap.add_argument("md")
    ap.add_argument("--type", required=True, choices=[k for k in types if not k.startswith("_")])
    ap.add_argument("--format", required=True, choices=["4pack", "single", "case", "mix"])
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--platform", choices=["tiktok", "registry"], help="default: the template's platform in types.json")
    ap.add_argument("--facts", default=DEFAULT_FACTS)
    ap.add_argument("--date", help="YYYY-MM-DD; default today (seasonal check)")
    ap.add_argument("--deal", default="", help="the client's own deal wording; counts as a specific promo when spoken")
    ap.add_argument("--gift", default="", help="Promo: the gift's name (client's, or the composer's random pick); must be spoken and shown")
    ap.add_argument("--offer", default="", help="lead offer exactly as the client gave it")
    ap.add_argument("--shop", default="", help="shop name read from the brief or a reference")
    ap.add_argument("--note-line", action="store_true", help="compose reserved a line for the customer note: it must be there and filled in")
    ap.add_argument("--note-numbers", default="", help="numbers / dates of the customer note that the VO should keep (WARN only)")
    ap.add_argument("--faceless", action="store_true", help="'không lộ mặt': no face of anyone in any shot")
    ap.add_argument("--voice-tempo", type=float, help="voice speed (manual tests); default: voice.json, else 1.0")
    a = ap.parse_args()
    T = types[a.type]
    # T-939: the voice is played `tempo` times faster in the video, so the syllables-per-second range scales with it
    tempo = load_tempo(a.voice_tempo)
    if tempo > 1:
        T = dict(T, max_rate=round(T["max_rate"] * tempo, 4),
                 **({"min_rate": round(T["min_rate"] * tempo, 4)} if "min_rate" in T else {}))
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

    def dur_of(r):
        m = re.match(r"(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)", col(r, "Giây"))
        return (float(m.group(2).replace(",", ".")) - float(m.group(1).replace(",", "."))) if m else 0

    v2 = a.type == "retailer" and a.duration == 15 and bool(re.search(r'^[-*] Kiểu cảnh v2:', md, re.M))
    v2_shots = {}
    if v2:
        v2_shots = check_frame_v2(rows, E, W)
    elif a.type == "retailer" and a.duration == 15:
        check_frame(md, rows, dur_of, E, W)

    # 2. VO pace, emoji
    vo_all = []
    for r in rows:
        vo = col(r, "VO")
        for q in re.findall(r"[\"“]([^\"”]+)[\"”]", vo):
            vo_all.append((col(r, "Giây"), q))
            if re.search(r"[\U0001F300-\U0001FAFF☀-➿]", q):
                E.append(f"{col(r,'Giây')}s VO has emoji: \"{q[:50]}\"")
    # the customer-note line: compose.py --note-line leaves a blank in a `VO (ghi chú):` cell
    for r in rows:
        if re.search(r"\[\s*GHI CHÚ", col(r, "VO"), re.I):
            E.append(f"{col(r,'Giây')}s: the customer-note line is still a blank; write the line in place of [GHI CHÚ KHÁCH: ...]")
    if a.note_line or re.search(r"^\s*[-*]\s*Câu ghi chú:", md, re.M):
        noted = [r for r in rows if re.search(r"\(\s*ghi chú\s*\)", col(r, "VO"), re.I)]
        if not any(re.search(r"[\"“][^\"”]*\w[^\"”]*[\"”]", col(r, "VO")) for r in noted):
            E.append("the reserved customer-note line is gone or empty: keep its row as 'VO (ghi chú): \"<câu viết từ ghi chú>\"'")
        elif key_of(a.deal):  # the note line is the line that says the deal
            said = lambda rs: key_of(" ".join(q for r in rs for q in re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO"))))
            note_said = key_of(re.sub(r"\[\s*GHI CHÚ[^\]]*\]", " ", " ".join(col(r, "VO") for r in noted), flags=re.I))
            if not has(note_said, key_of(a.deal)):
                E.append(f"the customer-note line does not say the deal; it must carry the customer's exact words '{a.deal}' together with the note")
            elif has(said([r for r in rows if r not in noted]), key_of(a.deal)):
                W.append("the deal is said twice; say it only in the customer-note line")
    syl = sum(spoken(q) for _, q in vo_all)
    rate = syl / a.duration if a.duration else 0
    print(f"INFO {T['name']} · platform {plat} · VO {syl} spoken syllables / {a.duration:g}s = {rate:.1f}/s (max {T['max_rate']:.2f})" + (f" · voice speed {tempo:g}x" if tempo > 1 else ""))
    if not v2 and T.get("shot_range") and str(int(a.duration)) in T["shot_range"]:  # v2 counts: check_frame_v2
        lo_n, hi_n = T["shot_range"][str(int(a.duration))]
        if not lo_n <= len(rows) <= hi_n:
            E.append(f"pace: {len(rows)} cuts in {a.duration:g}s; {T['name']} cuts fast: {lo_n}–{hi_n} cuts for {a.duration:g}s")
    if T.get("max_cut_secs"):
        for i, r in enumerate(rows):
            cap = T.get("max_last_secs", T["max_cut_secs"]) if i == len(rows) - 1 else T["max_cut_secs"]
            if dur_of(r) > cap:
                E.append(f"{col(r,'Giây')}s: cut runs {dur_of(r):g}s; {T['name']} keeps every cut ≤ {T['max_cut_secs']}s (the last ≤ {T.get('max_last_secs', T['max_cut_secs'])}s)")
    # The voice reads the whole VO in one go (vo_segments.py: no pauses), so lines are not timed against their own cuts:
    # only the total counts. Above the ceiling the voice is cut off (ERROR); below the floor is only a warning
    # (a customer's own short script passes).
    if "min_rate" in T:
        low = math.ceil(round(T["min_rate"] * a.duration, 6))
        high = math.floor(round(T["max_rate"] * a.duration, 6))
        print(f"INFO VO budget: {syl} syllables, target {low}–{high} ({a.duration:g}s at voice speed {tempo:g}x)")
        pools = load_pools()
        share = pools.get("vo_target_share") if pools.get("type") == a.type else None
        aim = None if share is None else low + math.ceil(round(min(1.0, max(0.0, float(share))) * (high - low), 6))
        if syl > high:
            E.append(f"VO long: {syl - high} syllables above the ceiling {low}–{high} ({syl} now); cut words from the soft lines, "
                     "or the voice is cut off")
        elif syl < low:
            W.append(f"VO short: {low - syl} syllables below the target {low}–{high} ({syl} now); add words to the soft lines, "
                     "or the video has silent stretches")
        elif aim and syl < aim:
            W.append(f"VO under the aim: {syl} syllables, aim for {aim}–{high}; write the note line longer or add a few words "
                     "to the soft lines, and do not cut composed words")
    elif rate > T["max_rate"] + 0.3 * tempo:
        E.append(f"VO too fast ({rate:.1f}/s); condense")
    elif rate > T["max_rate"]:
        W.append(f"VO fast ({rate:.1f}/s); consider condensing")
    elif rate < 2.2 * tempo:
        W.append(f"VO sparse ({rate:.1f}/s); dead air unless the shot carries it (music beat, trend move)")

    if key_of(a.deal) and not has(key_of(" ".join(q for _, q in vo_all)), key_of(a.deal)):
        E.append(f"the VO does not say the deal: a line must carry the customer's exact words '{a.deal}'"
                 " (make room by cutting linking words / proof / season lines, never the deal or the note)")

    # 3. count words for the format (picture column only; the VO never reaches the video model)
    avoid = facts["formats"][a.format]["count_words_to_avoid"]
    for i, r in enumerate(rows):
        shot = v2_shots.get(i, {})  # rule_v2 case / loose-carton shots name what they show
        case, loose = shot.get("needs_case"), shot.get("loose_carton")
        shown = {"thùng"} if case else {"một hộp", "hộp lẻ"} if loose else set()
        txt = (" ".join(re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO"))) + " " + col(r, "Hành động")).lower()
        NUM = r"(?:một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|linh|lẻ)"
        txt = re.sub(rf"\b{NUM}(?:\s+{NUM})+\b", lambda m: " " if re.search(r"mươi|mười|trăm|nghìn|ngàn|triệu", m.group(0)) else m.group(0), txt)  # spoken numbers (hai trăm chín mươi hai, hai mươi lăm) are not pack counts
        allowed = {"4pack": {"4"}, "single": {"1"}, "case": {"48"}, "mix": {"1", "4"}}[a.format]
        allowed = allowed | ({"48"} if case else {"1"} if loose else set())
        for n, unit in re.findall(r"(\d+)\s*(hộp|lốc|thùng|cartons?|packs?)", col(r, "Hành động").lower()):  # picture only
            if n not in allowed and not (a.format == "4pack" and unit == "lốc" and n == "1"):
                E.append(f"{col(r,'Giây')}s says '{n} {unit}', which contradicts the {a.format} format")
        acts = col(r, "Hành động").lower()
        if a.format == "mix" and has(acts, "lốc") and re.search(r"hộp lẻ|đang uống|ống hút", acts):
            E.append(f"{col(r,'Giây')}s puts the lốc and a loose carton in one frame; split them (drink shot = hộp lẻ only, lốc shot = intact lốc 4 only)")
        # Picture column only: the VO is a separate voice-over that the video model never receives, so a count
        # word there (the customer's "mua hai lốc tặng một lốc", a date) cannot make it draw a second pack.
        txt_c = re.sub(r"cặp (sách|học sinh|đi học)", "balo", acts, flags=re.I)  # a school bag is not a pair
        for w in avoid:
            if w not in shown and has(txt_c, w.lower()):
                E.append(f"{col(r,'Giây')}s uses '{w}', which suggests another count/format for {a.format}")

    # 4. SCALE: every product row has an anchor; avoided shot types
    avoid_shots = [s for s in AVOID_SHOTS if s not in T.get("allow_shots", [])]
    shows_p = lambda r: any(has((col(r, "Hành động") + " " + col(r, "Mốc tỉ lệ")).lower(), w) for w in PRODUCT_WORDS)
    for r in rows:
        act = (col(r, "Hành động") + " " + col(r, "Cú máy") + " " + col(r, "Cỡ cảnh")).lower()
        anchor = col(r, "Mốc tỉ lệ").lower()
        if any(has(col(r, "Hành động").lower(), w) for w in PRODUCT_WORDS) and \
                (not anchor or anchor in ("—", "-") or not any(w in anchor for w in ANCHOR_WORDS)):
            E.append(f"{col(r,'Giây')}s shows the product but has no scale anchor (a hand touching or holding it, or a bag much taller)")
        for w in avoid_shots:
            if w in act and not re.search(r"(không|cấm|tránh|no |never)[^|]{0,20}" + re.escape(w), act):
                E.append(f"{col(r,'Giây')}s uses '{w}', which breaks scale or count; adapt it")

    def dur(r):
        m = re.match(r"(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)", col(r, "Giây"))
        return (float(m.group(2).replace(",", ".")) - float(m.group(1).replace(",", "."))) if m else 0

    # 5. claims: platform layer first (how it is said), then menus / registry (what is said)
    norm = lambda s: re.sub(r"\s+", " ", expand_numbers(s.lower()).lower()).strip()  # "20%" = "hai mươi phần trăm"
    vo_txt = " ".join(q for _, q in vo_all)
    vo_n = norm(vo_txt)
    vo_raw = re.sub(r"\s+", " ", vo_txt.lower())  # banned terms written with a digit ("số 1")
    for num in dict.fromkeys(re.findall(r"\d+", a.note_numbers)):
        if not re.search(rf"(?<!\d){num}(?!\d)", vo_raw) and not has(vo_n, norm(num)):
            W.append(f"the customer note has '{num}' but no VO line says it: keep dates and numbers whole, or note why it is left out")
    for bad, fix in PL["banned"]:
        if has(vo_n, bad) or has(vo_raw, bad):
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
    line_max = types["_pace"]["line_max"]  # one over-long sentence is read without a breath
    for q in sents:
        if spoken(q) > line_max:
            E.append(f"VO sentence too long ({spoken(q)} syllables, max {line_max} between full stops): "
                     f"shorten it or split it in two: \"{q[:60]}\"")
    pack = [norm(c) for c in facts["pack_claims_exact"]]
    flagged = False
    words = lambda s: set(re.findall(r"[\wÀ-ỹ]+", s))
    rules = line_rules()
    check_line_conditions(sents, rules, facts, a, E)
    for q in sents:
        if rule_in(rules, q).get("approved_copy"):
            continue
        ql = norm(q)
        flat = lambda x: re.sub(r"[,.;:!?…]", " ", x).split()
        qf = " ".join(flat(ql))
        covered = " ".join(x for x in approved if " ".join(flat(x)) in qf)
        hits = [k for k in facts["flag_always"] if (has(ql, k) or has(q.lower(), k)) and k not in covered
                and not (k in ("bản cũ", "so với bản cũ") and any(c in ql for c in comps))]
        if hits:
            flagged = True
            W.append(f"claim needs sign-off [CẦN DUYỆT]: {hits} in \"{q[:60]}\"")
        if "so với" in ql and not any(c in ql for c in comps):
            flagged = True
            W.append(f"comparator not approved: \"{q[:60]}\" → [CẦN DUYỆT]")
        kw_text = re.sub(DISCOUNT, " ", ql)
        if any(has(kw_text, k) for k in facts["claim_keywords"]) and not covered and not hits:
            best = max([len(words(p) & words(ql)) / max(1, len(words(p))) for p in pack + approved] or [0])
            if best < 0.6:
                flagged = True
                W.append(f"claim not found in the menus / pack wording: \"{q[:60]}\" → check or mark [CẦN DUYỆT]")
    # a number inside a product claim must be the approved one, written in words or in digits
    for q in sents:
        ql = re.sub(DISCOUNT, " ", norm(q))
        if re.search(r"tăng|hấp thu|canxi", ql):
            for m in re.finditer(rf"(?<![\wÀ-ỹ])((?:{NUMW} )+)phần trăm", ql):
                if m.group(1).strip() != "hai mươi" and not re.match(rf" (?:{PROMO_WORDS})", ql[m.end():]):
                    E.append(f"claim: '{m.group(1).strip()} phần trăm' is not an approved number (only the 20% of Canxi Citrat): \"{q[:50]}\"")
        for m in re.finditer(rf"(?<![\wÀ-ỹ])((?:{NUMW} )+)(?:mi li gam|miligam)", ql):
            if m.group(1).strip() != "hai trăm chín mươi hai":
                E.append(f"claim: '{m.group(1).strip()} mi li gam' is not an approved number (only 292mg Canxi): \"{q[:50]}\"")
    if re.search(rf"(?<![\wÀ-ỹ])(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười) tuổi(?![\wÀ-ỹ])", vo_n):
        E.append("wording: the VO never says a child's age")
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
    # every hard cut changes the setup (Promo is one continuous shot: no cuts)
    for r0, r1 in zip(rows, rows[1:]):
        if "oneshot" in col(r1, "Shot").lower() or col(r0, "Shot") == col(r1, "Shot"):
            continue
        p0 = (col(r0, "Cỡ cảnh"), col(r0, "Cú máy"), col(r0, "Hành động"))
        p1 = (col(r1, "Cỡ cảnh"), col(r1, "Cú máy"), col(r1, "Hành động"))
        if same_setup(p0, p1):
            E.append(f"{col(r1,'Giây')}s: hard cut to the same place, size and camera position as the shot before ({p1[0]}, {cam_pos(p1[1])}); every cut must change the setup")
    if T.get("store") or a.type in ("retailer",):
        for r in rows:
            if re.search(r"khách (ra vào|lướt|nối|kế|khác)|tấp nập|cao điểm|dòng người|xếp hàng|người qua lại", col(r, "Hành động"), re.I):
                E.append(f"{col(r,'Giây')}s: other customers in the store; only the saleswoman and the one mother customer appear")
    if a.type == "retailer":
        for r in rows:
            act = col(r, "Hành động").lower()
            if act.startswith("cảnh phụ") or not has(act, "bé"):
                continue
            if not has(act, "mẹ"):
                E.append(f"{col(r,'Giây')}s: the child in the store is always with the mother")
            if re.search(r"các bé|những bé|bé khác|trẻ khác|đám trẻ|nhóm trẻ|bạn cùng lứa|anh chị của bé", act):
                E.append(f"{col(r,'Giây')}s: only ONE kindergarten child comes to the store with the mother")
    if a.type == "promo":
        acts = [col(r, "Hành động") for r in rows]
        for r in rows:
            if re.search(r"(?<![\wÀ-ỹ])(thẻ|phiếu|voucher|coupon|card)(?![\wÀ-ỹ])", col(r, "Hành động"), re.I):
                E.append(f"{col(r,'Giây')}s: a voucher card / slip in the picture looks made up; the voucher lives only in the VO and the edit's supers")
        if a.gift:
            g = norm(a.gift)
            if g not in vo_n:
                E.append(f"gift: the VO never names the gift '{a.gift}'")
            shown = sum(g in norm(x) for x in acts)
            if shown < 2:
                E.append(f"gift: '{a.gift}' is named in {shown} action row(s); show the same gift in at least 2 beats (never swap it for another)")
    need = T["content"]
    if need == "promo" and not got_promos:
        E.append("content: a Promo video must say one specific gift / voucher / deal from promo_menu or the client (--deal); 'đang có ưu đãi' does not count")
    elif need == "claim" and not got_claims:
        E.append("content: this template needs one claim from claims_menu")
    elif need == "claim_or_promo" and not got_claims and not got_promos:
        E.append("content: neither a claim nor a specific promo from the menus (facts.json › claims_menu / promo_menu)")
    # every script says at least 2 different claims, in 2 different VO sentences (client rule)
    counting = [c for c in facts["claims_menu"] if c.get("counts", True)]
    joins = load_pools().get("claim_join") or []  # a joined sentence still holds two claim lines
    claim_sents = [ids for ids in ({c["id"] for c in counting if any(has(part, k) for k in c["keys"])}
                                   for q in sents for part in claim_parts(norm(q), joins)) if ids]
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
            if not nm or nm.lower() in ("em", "abbott", "abbott grow gold", "grow gold", "nhắn", "ghé", "tới", "đến", "qua", "mua", "tại", "ở"):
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
    brand = [b.lower() for b in facts.get("brand_spoken", [])]
    first_half = " ".join(q for r in rows for q in re.findall(r"[\"“]([^\"”]+)[\"”]", col(r, "VO")) if start(r) < a.duration / 2).lower()
    if not any(b in vo_txt.lower() for b in brand):
        E.append("commercial: the product name is never spoken ('grow gold' / 'Abbott grow gold')")
    elif not any(b in first_half for b in brand) and a.type != "tvc":
        W.append("commercial: the product name is first spoken in the second half; name it earlier")
    if any(bb in vo_txt.lower() for bb in brand):  # the first time the brand is heard, the viewer must hear that it is milk
        for when, q in vo_all:
            m = re.search("|".join(re.escape(b) for b in brand), q.lower())
            if m:
                sent = re.split(r"[.!?]", q.lower()[:m.start()])[-1].split()[-3:]
                if "sữa" not in [w.strip(",:;…") for w in sent]:
                    E.append(f"{when}s first brand mention must be heard as milk: 'sữa grow gold' / 'sữa Abbott grow gold' (got \"{q[:50]}\")")
                break
    share = sum(dur(r) for r in rows if shows_p(r)) / a.duration if a.duration else 0
    if share < T["product_share"]:
        E.append(f"commercial: product on screen {share:.0%} of the time; {T['name']} needs ≥ {T['product_share']:.0%}")
    if T["first_shot_product"] and not v2 and not shows_p(rows[0]):
        E.append("commercial: the first shot does not show the product")
    elif not any(shows_p(r) for r in rows if start(r) < T["product_by"]):
        W.append(f"commercial: the product appears after {T['product_by']}s; bring it in earlier")
    pool = rows[:-1] if T["store"] else rows
    pat = COUNTER if T["store"] else PACKSHOT
    if T["packshot"] and not v2 and not any(shows_p(r) and dur(r) >= 2 and re.search(pat, (col(r, "Hành động") + " " + col(r, "Shot")).lower()) for r in pool):
        E.append("commercial: no packshot (the product standing front-on, a hand touching or holding it, ≥ 2s"
                 + (", before the CTA, on the counter)" if T["store"] else "; write 'packshot' or 'đứng trên …' in the action)"))
    if T["end_product"] and not v2 and not shows_p(rows[-1]):
        E.append("commercial: the end frame has no product")
    last = (col(rows[-1], "Hành động") + " " + col(rows[-1], "Cú máy")).lower()
    if not re.search(r"1/5|chừa|lower fifth|clear|end card|khung chữ", last):
        W.append("last shot does not keep space clear for the logo / CTA button / supers")
    if T["lens"] == "warn" and T.get("voice") != "ref" and not re.search(r"ống kính|camera|nhìn thẳng", (col(rows[0], "Hành động") + col(rows[-1], "Hành động")).lower()):
        W.append("commercial: nobody addresses the lens in the first or last shot")
    if T.get("voice") == "ref":
        # the voice is the client's audio file (Audio 1) laid over the picture: nobody speaks on screen
        TALK = r"(?<!không )(?<!chưa )(?<!không ai )\b(vừa nói|nói chuyện|nói|giải thích|hỏi|trò chuyện|kể chuyện|mấp máy|hát)\b"
        for r in rows:
            row_txt = (col(r, "Hành động") + " " + col(r, "Cú máy")).lower()
            if re.search(TALK, col(r, "Hành động").lower()):
                if T.get("silent_talk") and "không tiếng" in row_txt and re.search(r"tua nhanh|timelapse", row_txt):
                    continue  # Retailer advising: the staff talks in sped-up time-lapse with no sound of her own
                E.append(f"{col(r,'Giây')}s: someone talks on screen; the voice is the input audio laid over the picture"
                         + (" (only advising in sped-up time-lapse may show talking: write 'nói … không tiếng' + 'tua nhanh')" if T.get("silent_talk") else ", so every action is silent behaviour"))
            if re.search(r"NV:|Mẹ:|Bé:", col(r, "VO")):
                W.append(f"{col(r,'Giây')}s: VO is attributed to an on-screen speaker; write it as 'VO:' (the input voice, off screen)")
    if a.format != "single":
        for r in rows:
            acts = re.sub(r"không (có )?lốc", "", col(r, "Hành động").lower())
            if re.search(r"ống hút|đang uống|uống sữa|hộp sữa", acts) and has(acts, "lốc"):
                E.append(f"{col(r,'Giây')}s: the child's carton and the lốc are in one frame; a drinking or carton hand-over shot shows only the carton, the lốc shots only the intact lốc 4")
    # Grow Gold Vani 180ml: any child on screen is a kindergarten child, said in the header
    if any(re.search(r"(?<![\wÀ-ỹ])bé(?![\wÀ-ỹ])", col(r, "Hành động") + " " + col(r, "Mốc tỉ lệ"), re.I) for r in rows) and "mẫu giáo" not in md:
        E.append("a child is on screen but the script never says 'bé mẫu giáo' (Grow Gold Vani 180ml: always a kindergarten child)")
    if a.faceless:
        FACE = r"khuôn mặt|gương mặt|nghiêng mặt|mặt (bé|mẹ|con|nhân viên|khách)|ánh mắt|\bmắt\b|nụ cười|mỉm cười|\bcười\b|biểu cảm|cận mặt|chân dung|nhìn nhau|nháy mắt|\bface\b|\bsmil"
        MARK = r"không lộ mặt|dưới cằm|từ cổ trở xuống|từ vai trở xuống|chỉ thấy tay|sau lưng|lưng về máy|mặt ngoài khung|ngoài khung|không có người|chỉ có tay|bàn tay"
        if not re.search(r"không lộ mặt", md.lower()):
            E.append("faceless: the header does not say 'Không lộ mặt' (the rule must travel to the prompt step)")
        for r in rows:
            txt = (col(r, "Hành động") + " " + col(r, "Cú máy") + " " + col(r, "Cỡ cảnh")).lower()
            hit = re.search(FACE, txt)
            if hit:
                E.append(f"{col(r,'Giây')}s: faceless video, but the shot shows a face ('{hit.group(0)}'); frame below the chin, from behind or hands only")
            elif not re.search(MARK, txt):
                W.append(f"{col(r,'Giây')}s: faceless video; say how the face stays out (dưới cằm / sau lưng / chỉ thấy tay)")
    if T["lens"] == "forbid":
        # observational camera: nobody looks at / turns to the lens, no frontal set-up, every store shot angled
        LOOK = r"(?<!không )(?<!chưa )(nhìn|liếc|ngó|chào|cười|nói)( thẳng)?( vào| với| về phía)? (ống kính|camera|máy quay|máy)(?! sau)\b"
        TURN = r"(?<!trước )(?<!lốc )(?<!hộp )(quay|xoay|hướng)( người| mặt)?( nhẹ| hẳn)?( về phía| về| vào) (ống kính|camera|máy)\b"
        FRONT = r"trực diện|chính diện|thẳng mặt|đối diện máy|front-on|frontal"
        PERSON = r"(?<![\wÀ-ỹ])(mẹ|bé|khách(?! nào)|mắt|cười|khuôn mặt|gương mặt)(?![\wÀ-ỹ])"
        ANGLE = r"qua vai|lệch|nghiêng|ngang quầy|bên hông|góc bên|over-the-shoulder|profile|dọc quầy|góc thấp|lối đi giữa kệ|chếch|thấp ngang mặt quầy|nhìn xuống mặt quầy"
        for r in rows:
            act, cam = col(r, "Hành động").lower(), (col(r, "Cú máy") + " " + col(r, "Shot")).lower()
            if re.search(LOOK, act) or re.search(TURN, act):
                E.append(f"{start(r)}s: someone looks / turns to the lens; {T['name']} is observational, nobody looks into the camera")
            frontal = re.search(FRONT, act + " " + cam)
            if frontal and not ("chỉ thấy tay" in cam and not re.search(PERSON, act)):
                E.append(f"{start(r)}s: frontal set-up; {T['name']} shots are never straight-on except a cut of only the product and hands "
                         "(Cú máy says 'chỉ thấy tay', nobody else in the action); else use qua vai / chếch nhẹ trái / chếch nhẹ phải / thấp ngang mặt quầy")
            elif not frontal and not act.startswith("cảnh phụ") and not re.search(ANGLE, act + " " + cam):
                E.append(f"{start(r)}s: store shot with no angle in the camera column; write qua vai mẹ khách / chếch nhẹ trái / chếch nhẹ phải / thấp ngang mặt quầy / hơi cao nhìn xuống mặt quầy")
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
    if T["store"] and T.get("voice") != "ref":  # fast-cut Retailer shows selling and paying on purpose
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
