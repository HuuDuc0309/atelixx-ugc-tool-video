#!/usr/bin/env python3
"""Mode B composer: a fresh, varied script for this template from assets/pools.json.

Usage:
  python3 compose.py --duration 15 [--format 4pack|single|mix] [--platform tiktok|registry]
                     [--template KEY] [--shop "<name seen>"] [--deal "<client deal>"] [--gift "<gift>"]
                     [--condition "<gift condition>"] [--claim <claims_menu id>] [--must id,id] [--avoid id,id]
                     [--date YYYY-MM-DD] [--variants 3] [--seed N] [--recent '<json>' | '@<bare file name>']

Choices are weighted dice (assets/selection.json: claim / scene weights, calcium share ...; a missing file = the old
behaviour) filtered by the hard rules below. --recent = what this customer saw lately (the META lines of earlier runs,
or {"chain":[..],"claims":[..],"lines":[..]}): those shots / claims / lines are avoided while another choice is left.
The last line of every variant is `META: {...}` (seed, template, chain, claims, lines with id + cuts) to store as that memory.

Rules built in: one library shot per template row; no action twice; never the same camera twice in a row;
no two shots of the same `kind`; a packshot before the CTA; claim from facts.json › claims_menu in the
platform's wording, rotated (claim, frame, version phrase, descriptor); hooks fit today's date;
every cut gets the whole seconds its own line needs (≤ _pace.shot_max syllables per second,
a silent tail on the last cut), the VO is condensed until it fits the duration and the type's max_rate. Prints a ready table + header + notes.
"""
import argparse, collections, datetime as dt, hashlib, json, os, random, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import season  # noqa: E402

A = os.path.join(HERE, "..", "assets")
POOLS = json.load(open(os.path.join(A, "pools.json"), encoding="utf-8"))
FACTS = json.load(open(os.path.join(A, "products", "abbott-grow-gold-180ml_facts.json"), encoding="utf-8"))
TYPES = json.load(open(os.path.join(A, "types.json"), encoding="utf-8"))
PACE = TYPES["_pace"]
HEAD = "| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |\n|---|---|---|---|---|---|---|---|"
USAGE = {}
STATE = {}  # claim2 id of the last second_claim() call (for META)


from pace import syl  # noqa: E402  (spoken syllables: DHA = 3, Canxi = 2)

# ---- selection weights (assets/selection.json). Every missing key / missing file = the behaviour before the file existed ----
SEL_DEFAULT = {
    "claim_weights": {}, "default_claim_weight": 1,      # main claim: weight per claims_menu id
    "calcium_share": None,                               # None = pools.json › calcium_share (else 0.66)
    "hero_claim_prob": 0.5, "hero_claim_prefix": "citrat",  # chance the main claim is forced to a hero (id prefix) claim
    "claim2_weights": {}, "default_claim2_weight": 1, "claim2_other_share": 0.8,
    "shot_weights": {}, "default_shot_weight": 1,        # scene weight per shot id
    "setup_soft_weight": 0,                              # 0 = only scenes that "moved" (strict); >0 = the others still get this weight
    "default_place_by_type": {},                         # {pools type: place}: a scene whose action names no place (and has no "place" field) is there
    "recent_penalty": 0,                                 # --recent: 0 = drop what was used lately while others are left; 0<p<1 = weight x p per use
    "optional_keep": None,                               # {slot: p}: chance an optional slot (season / proof) is protected = dropped only as a late resort; None = fixed drop order
    "season_prob": None,                                 # {"15": p, "20": p, "default": p}: chance the season line is used when an event is active
                                                         # (a template without a season cut gets one added after the hook); None = old: always where the template has the slot
}


def load_selection():
    sel = dict(SEL_DEFAULT)
    path = os.path.join(A, "selection.json")
    if os.path.exists(path):
        try:
            data = json.load(open(path, encoding="utf-8"))
            sel.update({k: v for k, v in data.items() if not k.startswith("_") and k in SEL_DEFAULT})
        except (OSError, ValueError) as e:
            print(f"warning: selection.json ignored ({e})", file=sys.stderr)
    return sel


SEL = load_selection()
DEFAULT_PLACE = (SEL["default_place_by_type"] or {}).get(POOLS.get("type"), "")


def shot_place(s):
    """Where a scene is: its own "place" field, else the place named in its action, else the type's default (retailer = store).
    A scene whose action names no place used to read as "somewhere else" and so always passed the setup filter."""
    return s.get("place") or place(s["action"]) or DEFAULT_PLACE


def _w(table, default, key):
    try:
        return max(0.0, float(table.get(key, default)))
    except (TypeError, ValueError):
        return 1.0


w_claim = lambda cid: _w(SEL["claim_weights"], SEL["default_claim_weight"], cid)
w_claim2 = lambda cid: _w(SEL["claim2_weights"], SEL["default_claim2_weight"], cid)
w_shot = lambda sid: _w(SEL["shot_weights"], SEL["default_shot_weight"], sid)


# ---- short-term memory (--recent): what this customer saw lately ----
RECENT = {k: collections.Counter() for k in ("shots", "claims", "lines", "templates")}


def lid(text):
    """Id of a spoken line = sha1(text)[:8] (text as it appears in the VO column, without the speaker prefix)."""
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]


def find_recent_file(name):
    """Real path of a bare file name found directly in the working dir, else directly in the OS temp dir (no sub-folders, no '..')."""
    if not name or os.path.basename(name) != name or name in (".", "..") or "\\" in name:
        raise ValueError("@file must be a bare file name")
    for base in (os.getcwd(), tempfile.gettempdir()):
        base = os.path.realpath(base)
        p = os.path.realpath(os.path.join(base, name))
        if os.path.normcase(os.path.dirname(p)) == os.path.normcase(base) and os.path.isfile(p):
            return p
    raise ValueError("@file not found in the working dir or the temp dir")

def parse_recent(spec):
    """'<json>' or '@name' (a bare file name: looked up in the working dir first, then in the OS temp dir; in the tool's
    sandbox both are the run's scratch dir). Accepts a list of META objects / 'META: {...}' lines,
    or one object {"chain"|"shots": [...], "claims": [...], "lines": [id | {"id":..}], "template": "A"}. Bad input = warning + ignored."""
    try:
        if spec.startswith("@"):
            p = find_recent_file(spec[1:])
            spec = open(p, encoding="utf-8").read()
        data = json.loads(spec)
        items = data if isinstance(data, list) else [data]
        for it in items:
            if isinstance(it, str) and it.startswith("META:"):
                it = json.loads(it[5:])
            if not isinstance(it, dict):
                continue
            RECENT["shots"].update(str(x) for x in (it.get("chain") or it.get("shots") or []))
            RECENT["claims"].update(str(x) for x in it.get("claims") or [])
            RECENT["lines"].update(str(x["id"] if isinstance(x, dict) else x) for x in it.get("lines") or [])
            if it.get("template"):
                RECENT["templates"][str(it["template"])] += 1
    except (OSError, ValueError, TypeError, KeyError) as e:
        print(f"warning: --recent ignored ({e})", file=sys.stderr)
        for c in RECENT.values():
            c.clear()


# ---- every hard cut changes the setup (no jump cut): shared with check_script.py ----
_MOVES = re.compile(r"máy tĩnh( ngang vai)?|máy cầm tay êm|tua nhanh( \(timelapse\))?|nền tua nhanh|khung dưới cằm|chỉ thấy tay|"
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

def wchoice(rnd, items, weights=None):
    """Weighted random choice. All weights equal (or none) = rnd.choice, so a flat config reproduces the old results."""
    if not weights or len(set(weights)) == 1:
        return rnd.choice(items)
    live = [(x, w) for x, w in zip(items, weights) if w > 0]
    if not live:
        return rnd.choice(items)
    return rnd.choices([x for x, _ in live], weights=[w for _, w in live], k=1)[0]


def pick(rnd, pool, key=lambda x: x, weight=None, recent=None):
    """Weighted random among the least-used items (batch-level variety).
    recent(x) = how often this customer saw x lately: items seen less often win (all equal = nothing to avoid, the round resets);
    with SEL recent_penalty p > 0 the weight is multiplied by p per use instead."""
    pool = list(pool)
    low = min(USAGE.get(key(x), 0) for x in pool)
    pool = [x for x in pool if USAGE.get(key(x), 0) == low]
    ws = [weight(x) for x in pool] if weight else None
    if recent:
        rc = [recent(x) for x in pool]
        if SEL["recent_penalty"] > 0:
            ws = [w * SEL["recent_penalty"] ** min(c, 8) for w, c in zip(ws or [1.0] * len(pool), rc)]
        elif min(rc) < max(rc):
            keep = [i for i, c in enumerate(rc) if c == min(rc)]
            pool, ws = [pool[i] for i in keep], ([ws[i] for i in keep] if ws else None)
    x = wchoice(rnd, pool, ws)
    USAGE[key(x)] = USAGE.get(key(x), 0) + 1
    return x


def make_claim(rnd, a, max_secs, short=False, shortest=False):
    plat = FACTS["platforms"][a.platform]
    vkey = plat["variant_key"]
    parts = FACTS["claim_parts_tiktok"] if a.platform == "tiktok" else FACTS["claim_parts"]
    fmt = "4pack" if a.format in ("4pack", "mix") else a.format
    menu = [c for c in FACTS["claims_menu"] if c.get("counts") and c.get("vo", True) and c.get(vkey)
            and not (a.platform == "tiktok" and c.get("tiktok_ok") is False)
            and fmt not in c.get("not_formats", []) and not c.get("angles") and not c.get("with_claim")
            and c.get("min_seconds", 0) <= max_secs and c.get("solo", True)]
    allow = POOLS.get("claim_groups")
    if allow:
        menu = [c for c in menu if c["group"] in allow] or menu
    if a.claim:
        menu = [c for c in FACTS["claims_menu"] if c["id"] == a.claim] or menu
    else:
        menu = [c for c in menu if w_claim(c["id"]) > 0] or menu  # weight 0 = switched off
        calcium = [c for c in menu if c["group"] == "canxi"]
        other = [c for c in menu if c["group"] != "canxi"]
        share = SEL["calcium_share"] if SEL["calcium_share"] is not None else POOLS.get("calcium_share", 0.66)
        menu = (calcium if (not other or rnd.random() < share) else other) if calcium else other
        hero = [c for c in menu if c["id"].startswith(SEL["hero_claim_prefix"])]
        if hero and len(hero) < len(menu) and SEL["hero_claim_prob"] > 0 and rnd.random() < SEL["hero_claim_prob"]:
            menu = hero
    c = pick(rnd, menu, key=lambda x: "claim:" + x["id"], weight=lambda x: w_claim(x["id"]),
             recent=lambda x: RECENT["claims"][x["id"]])
    if shortest:  # condensing: the claim's short VO wording (facts › short_variants_<platform>), else its shortest frame
        shorts = c.get("short_" + vkey)
        frame = pick(rnd, shorts, key=lambda x: "short:" + x) if shorts else \
            min(c[vkey], key=lambda x: syl(x.replace("{version}", "Bản mới").replace("{desc}", "")))
        version, desc = min(parts["version"], key=syl), ""
    else:
        frame = pick(rnd, c[vkey], key=lambda x: "frame:" + x)
        version = pick(rnd, parts["version"], key=lambda x: "ver:" + x)
        desc = "" if short else pick(rnd, parts["citrat_descriptor"], key=lambda x: "desc:" + x)
    line = frame.format(version=version, version_l=version[0].lower() + version[1:],
                        desc=(" " + desc) if desc else "", verb=pick(rnd, parts["verb_20"]),
                        comp=pick(rnd, parts["comparator"]))
    return c["id"], line


def second_claim(rnd, a, first_id, first_line):
    """Claim 2: a short line from another claim, never repeating claim 1's ingredient.
    Calcium first → mostly a brain / nutrient line (client: height and brain together); nutrient first → calcium."""
    vkey = FACTS["platforms"][a.platform]["variant_key"]
    fmt = fmt_key(a)
    said = first_line.lower()
    first = next((c for c in FACTS["claims_menu"] if c["id"] == first_id), {"group": "canxi", "keys": []})
    menu = [c for c in FACTS["claims_menu"] if c.get("counts") and c.get("vo", True) and c["id"] != first_id
            and (c.get("short_" + vkey) or c.get(vkey))
            and not (a.platform == "tiktok" and c.get("tiktok_ok") is False)
            and fmt not in c.get("not_formats", []) and not c.get("angles")
            and not any(k in said for k in c["keys"]) and not set(c["keys"]) & set(first.get("keys", []))
            and (c["id"] != "protein" or first["group"] == "canxi")]
    menu = [c for c in menu if w_claim2(c["id"]) > 0] or menu  # weight 0 = switched off
    other = [c for c in menu if c["group"] != first["group"]]
    if other and (first["group"] != "canxi" or rnd.random() < SEL["claim2_other_share"]):
        menu = other
    if not menu:
        STATE["claim2"] = ""
        return "", ""
    c = pick(rnd, menu, key=lambda x: "claim2:" + x["id"], weight=lambda x: w_claim2(x["id"]),
             recent=lambda x: RECENT["claims"][x["id"]])
    STATE["claim2"] = c["id"]
    pool = [x for x in (c.get("short_" + vkey) or c[vkey]) if syl(x.replace("{version}", "Bản mới").replace("{desc}", "")) <= 12] \
        or c.get("short_" + vkey) or c[vkey]
    parts = FACTS["claim_parts_tiktok"] if a.platform == "tiktok" else FACTS["claim_parts"]
    c2fill = lambda x: x.format(version="Bản mới", version_l="bản mới", desc="", verb=parts["verb_20"][0], comp=parts["comparator"][0])
    line = c2fill(pick(rnd, pool, key=lambda x: "c2frame:" + x, recent=lambda x: RECENT["lines"][lid(c2fill(x))]))
    return c["id"], line


def split_claim(claim):
    """Split a long claim across two shots with '…' (at 'phần trăm', else at the first comma after 5 words)."""
    m = re.search(r"phần trăm", claim)
    if m:
        return claim[:m.end()] + "…", "…" + claim[m.end():].strip()
    cs = [mm.start() for mm in re.finditer(r",", claim) if syl(claim[:mm.start()]) >= 4]
    if cs:
        return claim[:cs[0]] + "…", "…" + claim[cs[0] + 1:].strip()
    vs = [mm.start() for mm in re.finditer(r" (hỗ trợ|giúp|dẫn đường|đồng hành)", claim) if syl(claim[:mm.start()]) >= 4]
    if vs:
        return claim[:vs[0]] + "…", "…" + claim[vs[0]:].strip()
    return claim, ""


def fill(line, a, shop):
    named = bool(a.shop)
    line = line.replace("{SHOP}", shop).replace("{shop}", shop if named else shop[0].lower() + shop[1:])
    line = line.replace("{DEAL}", a.deal or "[DEAL]").replace("{GIFT}", a.gift or "[QUÀ]")
    line = line.replace("{CONDITION}", a.condition or "")
    line = re.sub(r"\s+([,.!?])", r"\1", re.sub(r"\s{2,}", " ", line)).strip()
    return line[:1].upper() + line[1:]


def compose(rnd, template, a, must, avoid):
    lib = POOLS["shots"]
    used, kinds, prev_cam, prev, prev_pl, out = set(), set(), None, None, "", []
    for role, slot, secs in template:
        if a.faceless:
            pool_r = [dict(s, **s["nf"]) for s in lib[role] if s.get("nf")]
        else:  # default: a free mix of shots with faces and no-face shots
            pool_r = [dict(s, **s["nf"]) if s.get("nf") and rnd.random() < POOLS.get("nf_mix", 0.3) else s for s in lib[role]]
        if not pool_r:
            sys.exit(f"--faceless: no no-face version of any '{role}' shot in pools.json")
        cands = [s for s in pool_r if s["id"] not in used and s["id"] not in avoid
                 and s.get("format", a.format) in (a.format, "any")
                 and (not s.get("needs_deal") or a.deal) and (not s.get("needs_gift") or a.gift)]
        cands = [s for s in cands if s.get("kind") not in kinds or not s.get("kind")] or cands
        # every hard cut changes the setup: a new place, or a new size and camera position
        # new = not a jump cut (same place + same size + same camera position); moved = a clearly different setup
        new = lambda s, c: not prev or not (prev_pl == shot_place(s) and prev[0] == s["size"] and cam_pos(prev[1]) == cam_pos(c))
        moved = lambda s, c: not prev or prev_pl != shot_place(s) or (prev[0] != s["size"] and cam_pos(prev[1]) != cam_pos(c))
        t1 = [s for s in cands if any(moved(s, c) for c in s["cams"])]
        t1_ids = {s["id"] for s in t1}
        t2 = [s for s in cands if s["id"] not in t1_ids and any(new(s, c) for c in s["cams"])]
        tier = {x["id"]: 1.0 for x in t1}
        if SEL["setup_soft_weight"] > 0 and t1 and t2:  # moved scenes keep weight 1, merely-new ones get the soft weight
            cands = t1 + t2
            tier.update({x["id"]: float(SEL["setup_soft_weight"]) for x in t2})
        else:
            cands = t1 or t2 or cands
        want = [s for s in cands if s["id"] in must]
        s = pick(rnd, want or cands, key=lambda x: "shot:" + x["id"], weight=lambda x: w_shot(x["id"]) * tier.get(x["id"], 1.0),
                 recent=None if want else (lambda x: RECENT["shots"][x["id"]]))
        used.add(s["id"])
        if s.get("kind"):
            kinds.add(s["kind"])
        cam = rnd.choice([c for c in s["cams"] if moved(s, c)] or [c for c in s["cams"] if new(s, c)] or s["cams"])
        prev_cam, prev, prev_pl = cam, (s["size"], cam, s["action"]), shot_place(s)
        out.append((dict(s, role=role), cam, slot, secs))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--duration", type=int, default=15)
    ap.add_argument("--format", choices=["4pack", "single", "case", "mix"])
    ap.add_argument("--platform", choices=["tiktok", "registry"])
    ap.add_argument("--template")
    ap.add_argument("--shop", default="")
    ap.add_argument("--deal", default="")
    ap.add_argument("--gift", default="")
    ap.add_argument("--condition", default="")
    ap.add_argument("--claim")
    ap.add_argument("--must", default="")
    ap.add_argument("--avoid", default="")
    ap.add_argument("--date")
    ap.add_argument("--seed", type=int)
    ap.add_argument("--variants", type=int, default=1)
    ap.add_argument("--recent", help="what this customer saw lately: JSON (META objects / lines) or @<bare file name> (working dir, then OS temp dir); avoided while others are left")
    ap.add_argument("--faceless", action="store_true", help="'không lộ mặt': only shots with a no-face version (pools › shots › nf)")
    a = ap.parse_args()
    if a.recent:
        parse_recent(a.recent)
    T = TYPES[POOLS["type"]]
    a.format = a.format or POOLS.get("default_format", "4pack")
    a.platform = a.platform or T["platform"]
    seed = a.seed if a.seed is not None else random.randrange(10**6)
    rnd = random.Random(seed)
    today = dt.date.fromisoformat(a.date) if a.date else dt.date.today()
    st = season.status(today)
    temps = POOLS["templates"].get(str(a.duration))
    if not temps:
        sys.exit(f"no template for {a.duration}s in pools.json (have {list(POOLS['templates'])})")
    tkeys = [a.template] if a.template else list(temps)
    gm = POOLS.get("gift_match")
    vs = POOLS.get("voucher_scenario")
    a.gift_random = False
    if gm and POOLS.get("gift_random") and not a.gift and not a.deal and not a.template:
        # no gift from the client: pick one of the ready gift scenarios at random (the client confirms it)
        a.gift = pick(rnd, [g for v in POOLS["gift_random"].values() for g in v], key=lambda g: "gift:" + g)
        a.gift_random = True
    if gm and not a.template and vs and a.deal and not a.gift:
        tkeys = [k for k in temps if k.rsplit("_", 1)[0] == vs]
        print(f"Kịch bản voucher tại cửa hàng: {a.deal}")
    elif gm and not a.template:
        hit = [n for n, ws in gm.items() if a.gift and any(w in a.gift.lower() for w in ws)]
        generic = [n for n, ws in gm.items() if not ws]
        names = hit or generic or list(gm)
        tkeys = [k for k in temps if k.rsplit("_", 1)[0] in names]
        print("Kịch bản quà: " + ", ".join(names) + ("" if hit else " (không khớp món quà nào có sẵn → dùng kịch bản chung, sửa hành động theo đúng món quà)"))
    must = {x for x in a.must.split(",") if x}
    avoid = {x for x in a.avoid.split(",") if x}
    print(f"SEED {seed} · {T['name']} · {a.duration}s · format {a.format} · platform {a.platform}")
    print(f"NGÀY {today.isoformat()} · đang diễn ra: " + (", ".join(e["name"] for e in st["active"]) or "(không có)") + "\n")
    if a.gift_random:
        print(f"Quà: khách chưa đưa → chọn ngẫu nhiên \"{a.gift}\" (khách xác nhận, hoặc đổi bằng --gift)\n")
    seen = set()
    printed = False
    for i in range(a.variants):
        for attempt in range(30):  # another chain / wording when the lines do not fit the duration
            for _ in range(60):
                tk = pick(rnd, tkeys, key=lambda k: "tpl:" + k, recent=lambda k: RECENT["templates"][k])
                seq = compose(rnd, temps[tk], a, must, avoid)
                chain = tuple(s["id"] for s, *_ in seq)
                hero_ok = any(s.get("hero") for s, *_ in seq[:-1]) or (POOLS.get("hero_last_ok") and seq[-1][0].get("hero"))
                if chain not in seen and hero_ok:
                    break
            seen.add(chain)
            shop = a.shop or pick(rnd, POOLS.get("shop_fallback", ["Shop em"]))
            seen_line = lambda x: RECENT["lines"][lid(fill(x, a, shop))]  # how often this customer heard this exact line lately
            L = dict(POOLS["lines"])
            scen = seq[0][0]["id"].split("_")[0] if POOLS.get("lines_by_scenario") else ""
            L.update(POOLS.get("lines_by_scenario", {}).get(scen, {}))
            if POOLS.get("lines_if_draw") and re.search(r"live|cơ hội|may mắn|bốc thăm|top bill|lucky", a.condition.lower()):
                L.update({k: v for k, v in POOLS["lines_if_draw"].items() if not k.startswith("_")})  # a chance, never "tặng"
            claim_secs = sum(secs for _, _, sl, secs in seq if sl.startswith("claim"))
            claim_id, claim = make_claim(rnd, a, claim_secs)
            evs = st["active"] + [e for e in st["upcoming"] if e["short"].lower().startswith(("sắp", "sắm"))]
            if SEL["optional_keep"] is not None:  # only events that have a usable short line (else the season line is lost)
                evs = [e for e in evs if any(syl(x) <= 10 for x in e.get("context_lines", []))] or evs
            ev = pick(rnd, evs, key=lambda e: "ev:" + e["name"]) if evs else None
            season_pool = [x for x in (ev["context_lines"] if ev else []) if syl(x) <= 10]
            season_txt = pick(rnd, season_pool, recent=lambda x: RECENT["lines"][lid(x)]) if season_pool else ""
            hook_pool = [h for h in L["hook"] if ("{DEAL}" not in h or a.deal) and ("{GIFT}" not in h or a.gift or not POOLS.get("needs_gift"))]
            if season_txt and SEL["season_prob"] is not None:
                sp = SEL["season_prob"].get(str(a.duration), SEL["season_prob"].get("default", 1))
                if rnd.random() >= sp:
                    season_txt = ""  # not this time
                elif "season" not in [sl for _, _, sl, _ in seq]:
                    # the template has no season cut (e.g. 15s): the cut that carries on the hook line carries the season line instead
                    j = next((n for n, (_, _, sl, _) in enumerate(seq) if sl == "+" and n and seq[n - 1][2] == "hook"), None)
                    if j is not None:
                        seq[j] = (seq[j][0], seq[j][1], "season", seq[j][3])
            slot = {"hook": fill(pick(rnd, hook_pool, recent=seen_line), a, shop), "season": season_txt}
            for k, v in L.items():
                if k not in ("hook",) and isinstance(v, list) and v:
                    pool = [x for x in v if ("{DEAL}" not in x or a.deal)]
                    slot[k] = fill(pick(rnd, pool or v, recent=seen_line), a, shop)
            if season_pool:
                L["season"] = season_pool  # fit() may swap in a shorter season line
            ca, cb = split_claim(claim)
            slot.update(claim=claim, claimA=ca, claimB=cb, none="")
            c2_id, c2 = second_claim(rnd, a, claim_id, claim)
            slot.update(claim2=c2)
            slots = [sl for _, _, sl, _ in seq]
            total = lambda: sum(syl(slot.get(k, "")) for k in slots)
            plan = fit(seq, slot, a, rnd, claim_id, shop, L)
            if plan:
                break
        if plan:
            plan, claim_id = plan
        else:
            print(f"## Biến thể {i+1}: không vừa {a.duration}s sau 30 lần thử; bớt yêu cầu (--claim / --must) hoặc tăng thời lượng\n")
            continue
        if printed:
            print()
        printed = True
        print(f"## Biến thể {i+1} · chuỗi: " + " → ".join(chain))
        c2_now = next((c["id"] for c in FACTS["claims_menu"] if slot.get("claim2") and any(k in slot["claim2"].lower() for k in c["keys"])), "-")
        print(f"- Claim: {claim_id} + {c2_now}" + (f" · Deal: {a.deal}" if a.deal else "") + (f" · Quà: {a.gift}" + (" (ngẫu nhiên, khách xác nhận)" if a.gift_random else "") if a.gift else ""))
        if ev and "season" in slots and slot.get("season"):
            print(f"- Mùa vụ ({today.isoformat()}): {ev['name']}")
        if a.faceless:
            print("- Không lộ mặt: mọi cảnh chỉ thấy tay, thân dưới cằm hoặc sau lưng; không khuôn mặt nào trong khung (giữ nguyên ở bước prompt)")
        if POOLS.get("type") != "ugc":
            print("- Shop: " + (f"tên từ brief/tham chiếu: {a.shop}" if a.shop else f"không thấy tên → xưng \"{shop}\""))
        for k, v in (POOLS.get("header_faceless") if a.faceless and POOLS.get("header_faceless") else POOLS.get("header", {})).items():
            print(f"- {k}: {pick(rnd, v) if isinstance(v, list) else v}")
        print(f"- Nhạc: {pick(rnd, POOLS['music'])}")
        print(f"- Look: {POOLS['look']}")
        print(f"- Dựng: {POOLS['supers']}\n")
        print(HEAD)
        t, cur_line, spoken = 0, "", []
        for n, ((s, cam, sl, _), secs) in enumerate(zip(seq, plan), 1):
            vo = slot.get(sl, "")
            if sl != "+":
                cur_line = vo
                spoken.append({"slot": sl, "text": vo, "cuts": [n]} if vo else None)
            elif cur_line and spoken[-1]:
                spoken[-1]["cuts"].append(n)
            vo = f'{POOLS.get("speaker", "")}"{vo}"' if vo else ("↳ (tiếp câu trên)" if sl == "+" and cur_line else "(nhạc)")
            shot_no = "1 (oneshot)" if T.get("oneshot") else str(n)
            row = [f"{t}–{t+secs}", shot_no, s["size"], cam, fill(s["action"], a, shop), fill(s["anchor"], a, shop), vo,
                   "vào nhạc" if n == 1 else f"nhịp mạnh giây {t}"]
            print("| " + " | ".join(row) + " |")
            t += secs
        print(f"\nVO ≈ {total()} âm tiết / {a.duration}s = {total()/a.duration:.1f}/s (trần {T['max_rate']}/s; mỗi câu ≤ {PACE['shot_max']}/s trên các nhát nó chạy qua)")
        claims = [claim_id] + ([STATE["claim2"]] if "claim2" in slots and slot.get("claim2") and STATE.get("claim2") else [])
        print("\nMETA: " + json.dumps({"seed": seed, "template": tk, "chain": list(chain), "claims": claims,
                                      "lines": meta_lines([x for x in spoken if x], slot)}, ensure_ascii=False, separators=(",", ":")))


_ROLES = {"hook": "hook", "season": "season", "proof": "proof", "claim": "claim", "claimA": "claim", "claim2": "claim2", "cta": "cta"}


def meta_lines(spoken, slot):
    """Spoken lines of one script for META: role, cut numbers (1-based; a line may run across several cuts), id, text.
    A claim split over two cuts ('…' / '…') is ONE line with the whole claim."""
    out = []
    for x in spoken:
        if x["slot"] == "claimB" and out and out[-1]["slot"] == "claimA" and out[-1]["text"].endswith("…") and x["text"].startswith("…"):
            out[-1]["cuts"] += x["cuts"]
            out[-1]["text"] = slot.get("claim") or out[-1]["text"]
            continue
        out.append(dict(x))
    return [{"role": _ROLES.get(x["slot"], "other"), "cuts": x["cuts"], "id": lid(x["text"]), "text": x["text"]} for x in out]


def fmt_key(a):
    return "4pack" if a.format in ("4pack", "mix") else a.format


def addon(rnd, a, slot):
    """A short add-on line (taste, origin, convenience) not already said in this script."""
    vkey = FACTS["platforms"][a.platform]["variant_key"]
    said = " ".join(v for v in slot.values() if isinstance(v, str)).lower()
    pool = [v for c in FACTS["claims_menu"] if c["id"] in POOLS.get("addons", ["taste", "origin", "convenience"])
            for v in c.get(vkey, c.get("variants", [])) if syl(v) <= 9]
    pool = [v for v in pool if not any(w in said for w in ("vani", "hoa kỳ", "pha sẵn") if w in v.lower())] or pool
    return pick(rnd, pool, key=lambda x: "addon:" + x) if pool else ""


def need_secs(line, last):
    """Whole seconds a cut needs so its own line fits at PACE shot_max (the last cut keeps a silent tail)."""
    import math
    return math.ceil(syl(line) / PACE["shot_max"] + (PACE["tail"] if last else 0) - 1e-9) if line else 0


def fit(seq, slot, a, rnd, claim_id, shop, L):
    """Give every cut the seconds its line and action need, condensing the VO until it fits the duration.
    Returns the list of seconds per cut, or None when even the shortest lines do not fit."""
    T = TYPES[POOLS["type"]]
    mins = T.get("min_secs", {})
    n = len(seq)
    slots = [sl for _, _, sl, _ in seq]
    lo = lambda i: mins.get(seq[i][0]["role"], mins.get("_last" if i == n - 1 else "_beat", 2))
    total = lambda: sum(syl(slot.get(k, "")) for k in slots)

    maxc = lambda i: (T.get("max_last_secs", T["max_cut_secs"]) if i == n - 1 else T["max_cut_secs"]) if T.get("max_cut_secs") else PACE["max_shot_secs"]

    def ok(nd):
        return sum(nd) <= a.duration and total() <= T["max_rate"] * a.duration and all(nd[i] <= maxc(i) for i in range(n))

    # a cut whose slot is "+" carries on the line of the cut before it: one line can run across several fast cuts
    groups = []
    for i in range(n):
        if slots[i] == "+" and groups:
            groups[-1].append(i)
        else:
            groups.append([i])

    def needs():
        nd = [lo(i) for i in range(n)]
        for g in groups:
            want = need_secs(slot.get(slots[g[0]], ""), g[-1] == n - 1)
            k = 0
            while sum(nd[i] for i in g) < want and k < 99:
                j = min(g, key=lambda i: (nd[i], -i))
                nd[j] += 1
                k += 1
        return nd

    steps = [("short_claim", None), ("shortest", "cta")]
    opt, late = list(POOLS.get("optional_slots", [])), []
    if SEL["optional_keep"] is not None:
        # weighted-random drop order: each optional line present is "protected" with its keep chance (dropped only after the
        # lines were shortened); the rest are dropped in a random order
        here = [k for k in opt if k in slots and slot.get(k)]
        late = [k for k in here if rnd.random() < _w(SEL["optional_keep"], 0, k)]
        opt = [k for k in here if k not in late]
        rnd.shuffle(opt)
    steps += [("drop", k) for k in opt]
    steps += [("shortest", "hook"), ("shortest", "proof"), ("shortest", "gift")]
    steps += [("shortest", "season")] * ("season" in late)
    steps += [("drop", k) for k in late] + [("other_claim", None)]
    dropped = {}
    for step in [None] + steps:
        if step:
            kind, k = step
            if kind == "drop" and k in slots and slot.get(k):
                dropped[k] = slot[k]
                slot[k] = ""
            elif kind in ("short_claim", "other_claim") and any(x.startswith("claim") for x in slots):
                if kind == "other_claim" and not a.claim:  # the client did not ask for this claim: take a short one
                    shorts = [c["id"] for c in FACTS["claims_menu"] if c.get("counts") and c.get("vo", True)
                              and c.get(FACTS["platforms"][a.platform]["variant_key"])
                              and not (a.platform == "tiktok" and c.get("tiktok_ok") is False)
                              and (not POOLS.get("claim_groups") or c["group"] in POOLS["claim_groups"])
                              and c.get("solo", True) and fmt_key(a) not in c.get("not_formats", [])
                              and min(syl(x.replace("{version}", "Bản mới").replace("{desc}", ""))
                                      for x in c.get("short_" + FACTS["platforms"][a.platform]["variant_key"])
                                      or c[FACTS["platforms"][a.platform]["variant_key"]]) <= 11]
                    if shorts:
                        claim_id = wchoice(rnd, shorts, [w_claim(x) for x in shorts])
                claim_id, c = make_claim(rnd, argparse.Namespace(**{**vars(a), "claim": claim_id}), 99, shortest=True)
                ca, cb = split_claim(c)
                if "claimB" in slots and syl(c) <= 12:  # short claim: one cut, the other cut gets an add-on
                    ca, cb = c, addon(rnd, a, slot)
                slot.update(claim=c, claimA=ca, claimB=cb)
                if "claim2" in slots:
                    slot["claim2"] = second_claim(rnd, a, claim_id, c)[1]
            elif kind == "shortest" and k in slots and isinstance(L.get(k), list) and (slot.get(k) or k != "season"):
                pool = [x for x in L[k] if "{DEAL}" not in x or a.deal]
                if k == "hook":
                    pool = [x for x in pool if "{GIFT}" not in x or a.gift or not POOLS.get("needs_gift")]
                if pool:
                    raw = k == "season"  # season lines are used as they are, never run through fill()
                    sylf = lambda x: syl(x if raw else fill(x, a, shop))
                    seen = lambda x: RECENT["lines"][lid(x if raw else fill(x, a, shop))]  # heard lately (--recent)
                    if SEL["optional_keep"] is not None:  # a random one of the near-shortest, so it is not always the same line
                        lowest = min(sylf(y) for y in pool)
                        near = [x for x in pool if sylf(x) <= lowest + 1]
                        if all(seen(x) for x in near):  # all heard lately: look a little wider for a fresh one
                            for tol in (2, 3, 4):
                                wider = [x for x in pool if sylf(x) <= lowest + tol and not seen(x)]
                                if wider:
                                    near = wider
                                    break
                        x = rnd.choice([x for x in near if seen(x) == min(seen(y) for y in near)])
                    else:
                        x = min(pool, key=lambda x: (sylf(x), seen(x)))
                    slot[k] = x if raw else fill(x, a, shop)
        nd = needs()
        if ok(nd):
            break
    else:
        return None
    for k, v in dropped.items():  # put back an optional line that still fits after the later cuts
        slot[k] = v
        if ok(needs()):
            nd = needs()
        else:
            slot[k] = ""
    # spread the spare seconds: first back toward the template's own timing, then to silent / product cuts
    alloc, spare = nd[:], a.duration - sum(nd)
    pref = [secs for *_, secs in seq]
    while spare > 0:
        order = sorted(range(n), key=lambda i: (alloc[i] - pref[i], bool(slot.get(slots[i])), i == n - 1, alloc[i]))
        i = next((i for i in order if alloc[i] < maxc(i)), order[0])
        alloc[i] += 1
        spare -= 1
    return alloc, claim_id


if __name__ == "__main__":
    main()
