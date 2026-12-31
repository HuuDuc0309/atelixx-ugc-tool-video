#!/usr/bin/env python3
"""Composer: a fresh, varied script for this template from assets/pools.json.

Usage:
  python3 compose.py --duration 15 [--format 4pack|single|mix] [--platform tiktok|registry]
                     [--rule-v2] [--legacy-frames] [--template KEY] [--shop "<name seen>"] [--deal "<client deal>"] [--gift "<gift>"]
                     [--condition "<gift condition>"] [--claim <claims_menu id>] [--must id,id] [--avoid id,id]
                     [--date YYYY-MM-DD] [--variants 3] [--seed N] [--recent '<json>' | '@<bare file name>']
                     [--voice-tempo 1.3] [--note-line] [--aisle] [--shelf] [--case] [--veteran]

Choices are weighted dice (assets/selection.json: claim weights, calcium share ...; a missing file = the old behaviour)
filtered by the hard rules below. How often a SCENE, a frame or the drink cutaway appears is set in assets/pools.json only
(shots > weight, rules_15; legacy: template_weights, drink_share). Lines with conditions (pools.json > _luat_cau) are enforced here.
15s frames: pools.json > using_rule_v2 (or --rule-v2) = free mix of the shots of rule_v2 (counts: shot_config.json in the working dir,
else rule_v2); else frame_mode_15. --legacy-frames / --template win.
--case = the run has the case photos (`fixed:case_*`): rule_v2 shots with needs_case may be picked.
--aisle = the run has the aisle photo (image slot `aisle`): scenes with needs_aisle may be picked.
--shelf = the run has the shelf photo (image slot `shelf`): scenes with needs_shelf (milk on the shop shelf) may be picked.
--veteran = the customer says the shop has sold milk for long (a line that claims it may be picked). --recent = what this customer saw lately (the META lines of earlier runs,
or {"chain":[..],"claims":[..],"lines":[..]}): rules-mode shots are downweighted, claims / lines / frames avoided while another choice is left.
The last line of every variant is `META: {...}` (seed, template, chain, claims, lines with id + cuts) to store as that memory.

Rules built in: one library shot per template row; no action twice; never the same camera twice in a row;
no two shots of the same `kind`; a packshot before the CTA; claim from facts.json › claims_menu in the
platform's wording, rotated (claim, frame, version phrase, descriptor); hooks fit today's date;
The voice reads the whole VO in one go, so a line is not tied to the length of its cut: every cut keeps the
template's own timing (never under its action's minimum) and only the total of the VO is budgeted. Lines keep the
order of the table; not every cut has one. Prints a ready table + header + notes.

VO budget: [min_rate, max_rate] (types.json, syllables per second of video at natural speed) x voice tempo x duration.
Voice speed = voice.json in the working dir, or --voice-tempo (scripts/pace.py), else 1.0.
The VO is filled up with extra / longer soft lines (pools.json > lines_fill) until it is inside the range, and
condensed (short claim, short CTA, optional lines dropped) when it is above it.

--note-line (the customer's note says something worth a sentence): rules frames reserve the penultimate cut; legacy chains come from pools.json > templates_note,
where one extra line (role `note`) after the claim block, before the CTA, replaces the season line. It is printed as a
blank `VO (ghi chú): "[GHI CHÚ KHÁCH: lo–hi âm tiết]"` that the agent fills in; size = pools.json > note_line x voice
tempo. Both claims stay; they are joined into one sentence (pools.json > claim_join) when it holds in line_max.
When nothing fits (e.g. a very long deal) a normal script is printed and says so.

A deal is never in the hook (the hook is free: H1-H6 included). With --note-line the note line says it (the blank names
it, its syllables are added to the size); without, it gets its own line (pools.json > deal_lines) on the cut before the
CTA. No other line repeats it, and it is never dropped to make room.

The VO aims at the upper part of the range (pools.json > vo_target_share). A few linking words (pools.json > links) are
put in front of composed lines: never the hook, never approved copy, never inside a claim.
"""
import itertools
import argparse, collections, datetime as dt, functools, hashlib, json, math, os, random, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import season  # noqa: E402
import lines as linelib  # noqa: E402

A = os.path.join(HERE, "..", "assets")
POOLS = json.load(open(os.path.join(A, "pools.json"), encoding="utf-8"))
FACTS = json.load(open(os.path.join(A, "products", "abbott-grow-gold-180ml_facts.json"), encoding="utf-8"))
TYPES = json.load(open(os.path.join(A, "types.json"), encoding="utf-8"))
RULES = linelib.parse(POOLS)  # {line text: its conditions}; POOLS lines become plain strings
BY_ID = {r["id"]: t for t, r in RULES.items() if r.get("id")}
ORIGIN = [t for t, r in RULES.items() if r.get("tag") == "origin"]
SHOT_W = {s["id"]: s.get("weight", 1) for pool in POOLS["shots"].values() for s in pool}
DRINK_IDS = {s["id"] for s in POOLS["shots"].get("drink", [])}
PACE = TYPES["_pace"]
HEAD = "| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |\n|---|---|---|---|---|---|---|---|"
USAGE = {}
STATE = {}  # claim2 id of the last second_claim() call (for META)


from pace import load_tempo, syl  # noqa: E402  (spoken syllables: DHA = 3, Canxi = 2)

# ---- selection weights (assets/selection.json). Every missing key / missing file = the behaviour before the file existed ----
SEL_DEFAULT = {
    "claim_weights": {}, "default_claim_weight": 1,      # main claim: weight per claims_menu id
    "calcium_share": None,                               # None = pools.json › calcium_share (else 0.66)
    "hero_claim_prob": 0.5, "hero_claim_prefix": "citrat",  # chance the main claim is forced to a hero (id prefix) claim
    "claim2_weights": {}, "default_claim2_weight": 1, "claim2_other_share": 0.8,
    "setup_soft_weight": 0,                              # 0 = only scenes that "moved" (strict); >0 = the others still get this weight
    "default_place_by_type": {},                         # {pools type: place}: a scene whose action names no place (and has no "place" field) is there
    "recent_penalty_shots": 0.3,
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
w_shot = lambda sid: _w(SHOT_W, 1, sid)  # pools.json > shots > weight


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

def wchoice(rnd, items, weights=None):
    """Weighted random choice. All weights equal (or none) = rnd.choice, so a flat config reproduces the old results."""
    if not weights or len(set(weights)) == 1:
        return rnd.choice(items)
    live = [(x, w) for x, w in zip(items, weights) if w > 0]
    if not live:
        return rnd.choice(items)
    return rnd.choices([x for x, _ in live], weights=[w for _, w in live], k=1)[0]


def pick(rnd, pool, key=lambda x: x, weight=None, recent=None, penalty=None):
    """Weighted random among the least-used items (batch-level variety).
    recent(x) = how often this customer saw x lately: items seen less often win (all equal = nothing to avoid, the round resets);
    with a penalty p > 0 the weight is multiplied by p per use instead."""
    pool = list(pool)
    low = min(USAGE.get(key(x), 0) for x in pool)
    pool = [x for x in pool if USAGE.get(key(x), 0) == low]
    ws = [weight(x) for x in pool] if weight else None
    if recent:
        rc = [recent(x) for x in pool]
        p = SEL["recent_penalty"] if penalty is None else penalty
        if p > 0:
            ws = [w * p ** min(c, 8) for w, c in zip(ws or [1.0] * len(pool), rc)]
        elif min(rc) < max(rc):
            keep = [i for i, c in enumerate(rc) if c == min(rc)]
            pool, ws = [pool[i] for i in keep], ([ws[i] for i in keep] if ws else None)
    x = wchoice(rnd, pool, ws)
    USAGE[key(x)] = USAGE.get(key(x), 0) + 1
    return x


CLAIM_MAX, CLAIM2_MAX = 26, 22  # longest claim sentence the composer writes itself (read in one breath, leaves room for the rest)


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
        size = lambda x: syl(x.replace("{version}", "Bản mới").replace("{desc}", ""))
        shorts = c.get("short_" + vkey) or []
        frames = [x for x in c[vkey] if size(x) <= CLAIM_MAX] or [x for x in shorts if size(x) <= CLAIM_MAX] or c[vkey]
        frame = pick(rnd, frames, key=lambda x: "frame:" + x)
        version = pick(rnd, parts["version"], key=lambda x: "ver:" + x)
        desc = "" if short else pick(rnd, parts["citrat_descriptor"], key=lambda x: "desc:" + x)
    fill_frame = lambda d, verb, comp: frame.format(version=version, version_l=version[0].lower() + version[1:],
                                                    desc=(" " + d) if d else "", verb=verb, comp=comp)
    verb, comp = pick(rnd, parts["verb_20"]), pick(rnd, parts["comparator"])
    line = fill_frame(desc, verb, comp)
    if desc and syl(line) > CLAIM_MAX:  # the descriptor is the first thing to go
        line = fill_frame("", verb, comp)
    return c["id"], line


def has_word(text, word):
    return re.search(r"(?<![\wÀ-ỹ])" + re.escape(word) + r"(?![\wÀ-ỹ])", text, re.I) is not None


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
    fits = lambda x: syl(x.replace("{version}", "Bản mới").replace("{desc}", "")) <= CLAIM2_MAX \
        and not any(has_word(x, k) for k in first.get("keys", []))  # nor in another claim's wording
    menu = [c for c in menu if any(fits(x) for x in (c.get("short_" + vkey) or c[vkey]))] or menu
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
    pool = [x for x in (c.get("short_" + vkey) or c[vkey]) if fits(x) and syl(x.replace("{version}", "Bản mới").replace("{desc}", "")) <= 12] \
        or [x for x in (c.get("short_" + vkey) or c[vkey]) if fits(x)] or c.get("short_" + vkey) or c[vkey]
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


# ---- spoken lines with conditions (pools.json > _luat_cau) ----
FILLED = {}  # filled line -> its text in pools.json, for the lines that have a rule


def rule_of(line):
    return RULES.get(FILLED.get(line, line), {})


def w_line(line):
    return _w(rule_of(line), 1, "weight")


def has_brand(line):
    return any(b.lower() in line.lower() for b in FACTS.get("brand_spoken", []))


def is_special(line):
    """A hook that does not stand alone: it lacks the brand, or a given line must follow it. Never swapped or shortened."""
    return bool(line) and ("then" in rule_of(line) or not has_brand(line))


def hook_ok(line, claim_id):
    if not is_special(line):
        return True
    claims = rule_of(line).get("claims")
    return not claims or claim_id in claims


def first_word(text):
    words = re.findall(r"[\wÀ-ỹ]+", text.lower())
    return words[0] if words else ""


def cta_ok(line, hook):
    """The hook and the CTA never open with the same word."""
    return first_word(line) != first_word(hook)


def apply_line_conditions(a, today):
    """Drop the lines this request may not use: needs deal / voucher, confirm flag, season, weight 0, only_after."""
    season_words = {w for e in season.status(today)["active"] for w in e["words"]}
    voucher = re.match(r"\s*voucher\b", a.deal, re.I)

    def ok(x):
        r = RULES.get(x, {})
        if r.get("needs") == "deal" and not a.deal:
            return False
        if r.get("needs") == "voucher" and not voucher:
            return False
        if r.get("confirm") and r["confirm"] not in a.confirmed:
            return False
        if r.get("season_word") and r["season_word"] not in season_words:
            return False
        return "only_after" not in r and w_line(x) > 0

    for group in ("lines", "lines_fill"):
        for key, value in POOLS.get(group, {}).items():
            if isinstance(value, list):
                POOLS[group][key] = [x for x in value if ok(x)]


def link_lines(rnd, seq, slot, a, shop):
    """The lines a special hook brings with it, written into free cuts (slot "link@<i>"): the line that must follow it
    (an origin line, or a given line) and, when the hook does not name the brand, a line that does, as early as the hook
    allows. Returns the new seq, or None when the frame has no free cut where one is needed."""
    hook = slot["hook"]
    then = rule_of(hook).get("then")
    slots = [sl for _, _, sl, _ in seq]
    claim_at = next((i for i, sl in enumerate(slots) if sl.startswith("claim")), None)
    if claim_at is None:
        return None
    free = [i for i in range(1, len(seq) - 1) if slots[i] in ("+", "season")]
    seq = list(seq)

    def put(i, pool):
        options = [fill(x, a, shop) for x in pool]
        line = pick(rnd, options, key=lambda x: "link:" + x, weight=w_line, recent=lambda x: RECENT["lines"][lid(x)])
        seq[i] = (seq[i][0], seq[i][1], f"link@{i}", seq[i][3])
        slot[f"link@{i}"] = line
        free.remove(i)
        return line

    named, after = has_brand(hook), 0
    if then and then != "claim":
        pool = ORIGIN if then == "origin" else [BY_ID[then]] if then in BY_ID else []
        spots = [i for i in free if i < claim_at]
        if not spots or not pool:
            return None
        after = spots[0]
        named = has_brand(put(after, pool)) or named
    if not named:
        spots = [i for i in free if i > (claim_at if then == "claim" else after)]
        if not spots or not POOLS.get("lines_fill", {}).get("brand"):
            return None
        put(spots[0], POOLS["lines_fill"]["brand"])
    return seq


def fill(line, a, shop):
    named = bool(a.shop)
    raw = line
    if RULES.get(raw, {}).get("needs") == "voucher":  # "voucher {DEAL}": the customer may have typed the word already
        line = line.replace("{DEAL}", re.sub(r"^\s*voucher\s*", "", a.deal, flags=re.I))
    line = line.replace("{SHOP}", shop).replace("{shop}", shop if named else shop[0].lower() + shop[1:])
    line = line.replace("{DEAL}", a.deal or "[DEAL]").replace("{GIFT}", a.gift or "[QUÀ]")
    line = line.replace("{CONDITION}", a.condition or "")
    line = re.sub(r"\s+([,.!?])", r"\1", re.sub(r"\s{2,}", " ", line)).strip()
    out = line[:1].upper() + line[1:]
    if raw in RULES:
        FILLED[out] = raw
    return out


DEAL_LINES = POOLS.get("deal_lines") or ["Đang có ưu đãi {DEAL} nha mom."]  # the only lines that say the deal


def no_deal(line):
    """Hooks, CTAs and every other pool never say the deal: it has one place (the note line, or its own line)."""
    return "{DEAL}" not in line


# ---- joining the two claims, linking words between lines (pools.json > claim_join, links) ----
LINKS = POOLS.get("links") or {}
LINK_FIRST = {"mà", "chưa", "sẵn", "vậy", "nên", "thành", "chuyện", "à", "lại"}  # a line opening like this is linked already
LINK_STARTS = LINK_FIRST | {"còn", "chính", "thêm", "với", "thôi"}  # and these get no linking word in front
PROPER = {"Canxi", "Cholin", "Taurin", "Tryptophan", "Abbott", "Synergy", "Noel", "Tết", "Hoa"}
BASE_LINE = {}  # line with a linking word -> the line without it (META ids, so --recent still knows it)


def lower_first(line, shop_name=""):
    """The first letter in lower case after a linking word, except for names and acronyms."""
    m = re.match(r"[\wÀ-ỹ]+", line)
    w = m.group(0) if m else ""
    if (shop_name and line.startswith(shop_name)) or w in PROPER or re.search(r"\d", w) or (len(w) > 1 and w.isupper()):
        return line
    return line[:1].lower() + line[1:]


def claim2_lines(c2_id, slot, a, shop):
    """Every approved short wording of claim 2 that does not repeat claim 1's ingredient."""
    c2 = next((c for c in FACTS["claims_menu"] if c["id"] == c2_id), None)
    if not c2 or not slot.get("claim2"):
        return []
    plat = FACTS["platforms"][a.platform]["variant_key"]
    parts = FACTS["claim_parts_tiktok"] if a.platform == "tiktok" else FACTS["claim_parts"]
    said_first = {k for c in FACTS["claims_menu"] for k in c["keys"] if has_word(slot.get("claim") or "", k)}
    out = []
    for x in c2.get("short_" + plat, []) + c2.get(plat, []):
        line = fill(x.format(version="Bản mới", version_l="bản mới", desc="", verb=parts["verb_20"][0], comp=parts["comparator"][0]), a, shop)
        if syl(line) <= CLAIM2_MAX and line not in out and not any(has_word(line, k) for k in said_first):
            out.append(line)
    return out


def join_claims(rnd, a, seq, slot, shop, c2_id):
    """Note chains: claim 1 + a connector + claim 2 as ONE sentence, both wordings untouched. Only when it holds in
    line_max, the note keeps its size and the second wording does not repeat the version opening ("Bản mới …").
    Updates `slot`; returns the seq with the new slot names (the note line takes over claim 2's cut when it can)."""
    slots = [sl for _, _, sl, _ in seq]
    joins = POOLS.get("claim_join") or []
    if not (joins and slot.get("claim") and slot.get("claim2") and "claim" in slots and "claim2" in slots):
        return seq
    i1, i2 = slots.index("claim"), slots.index("claim2")
    if i2 < i1 or any(rule_of(slot.get(k, "")).get("before") == "claim" for k in slots[i1 + 1:i2]):
        return seq
    parts = FACTS["claim_parts_tiktok"] if a.platform == "tiktok" else FACTS["claim_parts"]
    versions = [v.lower() for v in parts["version"]]
    opens = lambda x: any(x.lower().startswith(v) for v in versions)
    claim, now = slot["claim"], slot["claim2"]
    versioned = any(v in claim.lower() for v in versions)
    room = vo_range(a.duration)[1] - NOTE["lo"] - sum(syl(slot.get(k, "")) for k in slots if k not in ("claim", "claim2", "note"))
    other_lines = " ".join(slot.get(k, "") for k in slots if k not in ("claim", "claim2", "note"))
    words = [j for j in joins if not has_word(other_lines, j)] or joins
    options = []
    for x in dict.fromkeys([now] + claim2_lines(c2_id, slot, a, shop)):
        if versioned and opens(x):
            continue
        for j in words:
            line = claim.rstrip(" .!?…") + ", " + j + " " + lower_first(x)
            if j.split()[-1].lower() != first_word(x) and syl(line) <= min(PACE["line_max"], room):
                options.append((x, line))
    if not options:
        return seq
    if not versioned and opens(now):  # claim 1 carries no version phrase: keep one in claim 2
        options = [o for o in options if opens(o[0])] or options
    options = [o for o in options if o[0] == now] or options
    slot.update(claim=rnd.choice(options)[1], claim2="", joined=c2_id)
    note_at = slots.index("note") if "note" in slots else -1
    # The rules frame reserves the payment / penultimate cut even after a merge.
    if not a.rules and note_at > i2 and all(sl == "+" for sl in slots[i2 + 1:note_at]):
        slots[i2], slots[note_at] = "note", "+"
    else:
        slots[i2] = "+"
    return [(shot, cam, sl, secs) for (shot, cam, _, secs), sl in zip(seq, slots)]


def planned_links(note_on, already):
    """Linking words the composer may add itself: links.max per video, less those the VO has (claim joiner, lines that
    open with one) and the one the note line may open with, and never more than 2."""
    cap = int(LINKS.get("max", 0)) - int(already) - bool(note_on and LINKS.get("before_note"))
    return max(0, min(2, cap))


def link_reserve(note_on):
    """Syllables fill_up leaves free for what is added after it (linking words, claim joiner)."""
    joiner = bool(note_on and POOLS.get("claim_join"))
    return 2 * planned_links(note_on, joiner) + (2 if joiner else 0)


def add_links(rnd, a, seq, slot, note_on):
    """Put a few linking words in front of composed lines (before the claim, after it, before the CTA). Never the first
    line, the note blank or approved copy; a claim only gets one in front of its sentence. Counted in the budget."""
    slots = [sl for _, _, sl, _ in seq]
    spoken = [i for i, sl in enumerate(slots) if sl != "+" and slot.get(sl)]
    claim_at = next((i for i in spoken if slots[i].startswith("claim")), None)
    cands = []
    if claim_at is not None:
        cands.append(("before_claim", claim_at))
        cands += [("after_claim", i) for i in spoken if i > claim_at and slots[i] not in ("note", "cta", "claimB")][:1]
    cands += [("before_cta", i) for i in spoken if slots[i] == "cta"]
    rnd.shuffle(cands)
    already = bool(slot.get("joined")) + sum(first_word(slot[slots[i]]) in LINK_FIRST for i in spoken[1:] if slots[i] != "note")
    left, added = planned_links(note_on, already), 0
    room = vo_range(a.duration)[1] - (NOTE["lo"] if note_on else 0) - sum(syl(slot.get(k, "")) for k in slots if k != "note")
    for group, i in cands:
        k = slots[i]
        line = slot[k]
        if added >= left or i == spoken[0] or rule_of(line) or first_word(line) in LINK_STARTS or k.startswith("link@"):
            continue  # a line brought by a special hook (brand, origin) is not linked either
        if group == "after_claim" and not (k.startswith("claim") or any(t < FACT_TOPICS for t in topics(line))):
            continue  # "Chưa kể …" only in front of a line that adds a fact
        said = " ".join(slot.get(x, "") for x in slots)
        words = [w for w in LINKS.get(group, []) if not has_word(said, w) and syl(w) <= room
                 and syl(w) + syl(line) <= PACE["line_max"]]
        if not words:
            continue
        w = rnd.choice(words)
        slot[k] = w + " " + lower_first(line, a.shop)
        BASE_LINE[slot[k]] = line
        if k == "claimA":
            slot["claim"] = w + " " + lower_first(slot["claim"], a.shop)
        room -= syl(w)
        added += 1
    slot["n_links"] = added + already


# ---- the reserved customer-note line (--note-line) ----
NOTE = {"lo": 0, "hi": 0}  # size of the note line in spoken syllables (pools.json > note_line x voice tempo); 0 = no note line
NOTE_MARK = "VO (ghi chú): "


def note_filler(n):
    """Stand-in text of n syllables: the note line while the script is being timed."""
    return " ".join(["ghi"] * n)


def note_cuts(slots):
    """Indexes of the cuts the note line runs across ('note' plus the '+' cuts after it)."""
    if "note" not in slots:
        return []
    out = [slots.index("note")]
    while out[-1] + 1 < len(slots) and slots[out[-1] + 1] == "+":
        out.append(out[-1] + 1)
    return out


def note_size(slots, slot, duration):
    """Most syllables the note line can hold: the config cap and the whole-video ceiling."""
    others = sum(syl(slot.get(k, "")) for k in slots if k != "note")
    return min(NOTE["hi"], vo_range(duration)[1] - others)


def note_bounds(slots, slot, duration):
    """(least, most) syllables to print for the note line: inside them the whole VO stays in its budget (and at or
    above the target when there is one)."""
    others = sum(syl(slot.get(k, "")) for k in slots if k != "note")
    hi = note_size(slots, slot, duration)
    aim = vo_target(duration) or vo_range(duration)[0]
    return max(1, min(max(NOTE["lo"], aim - others), hi - 4)), hi


def note_keys(temps, a):
    """Note chains for this request (--template wins when it exists)."""
    return [a.template] if a.template in temps else list(temps)


# ---- retailer 15s: generate role chains, then use the normal shot and VO pipeline ----
FRAME_CODES = dict(zip(('open', 'kid_open', 'sell', 'claim_point', 'point_pack', 'packshot',
                        'pay', 'cta', 'drink', 'kid_moment'), 'okscpPytdm'))
PRODUCT_CUTS = {'sell', 'claim_point', 'point_pack', 'packshot'}
HERO_CUTS = {'point_pack', 'packshot'}


def frame_code(roles):
    return 'R.' + '-'.join(FRAME_CODES[r] for r in roles)


def rule_frames(rnd, a, must, note_on):
    """Group legal permutations by the configurable choices, not by how many orders they admit."""
    cfg = POOLS['rules_15']
    required = [r for r, shots in POOLS['shots'].items() for s in shots if s['id'] in must]
    groups = {}
    for kid, extra, cta, two in itertools.product((False, True), repeat=4):
        first = 'kid_open' if kid else 'open'
        child = ['kid_moment' if kid else 'drink'] if extra else []
        points = ['claim_point'] * (1 + two)
        for n in range(1, 3 if cta else 4):
            for products in itertools.combinations(('sell', 'point_pack', 'packshot'), n):
                if not HERO_CUTS.intersection(products):
                    continue
                roles = [first] + child + points + list(products) + (['pay', 'cta'] if cta else [])
                if not 6 <= len(roles) <= 7 + note_on or any(roles.count(r) < required.count(r) for r in required):
                    continue
                for middle in itertools.permutations(child + points + list(products)):
                    if not cta and middle[-1] not in HERO_CUTS:
                        continue
                    if two:
                        j = middle.index('claim_point')
                        if middle[j + 1] == 'claim_point':
                            continue
                    chain = (first,) + middle + (('pay', 'cta') if cta else ())
                    # Keep both claims in order and clear of the note/deal and spoken close.
                    stop = len(chain) - 1 - bool(note_on or a.deal)
                    if not any(r in HERO_CUTS for r in chain[chain.index('claim_point') + 1:stop]):
                        continue
                    groups.setdefault((kid, extra, cta, two), {})[frame_code(chain)] = chain
    # Avoid a remembered shape even when its small family is exhausted.
    if RECENT['templates'] and not SEL['recent_penalty']:
        fresh = {g: {k: v for k, v in frames.items() if not RECENT['templates'][k]} for g, frames in groups.items()}
        groups = {g: frames for g, frames in fresh.items() if frames} or groups
    if not groups:
        sys.exit('No legal 15s frame for --must')

    # Every CTA shows a bag and pay cannot stand alone. Reject the two incompatible
    # outcomes of the requested joint distribution, then normalize the legal pair.
    both = min(cfg['pay_prob'], cfg['cta_prob'] * cfg['pay_given_cta'])
    neither = max(0, 1 - cfg['cta_prob'] - cfg['pay_prob'] + both)
    closing_share = both / (both + neither) if both + neither else cfg['cta_prob']
    # A no-payment video without a child beat needs two points just to reach six
    # cuts. Reserve those first, then spend the remaining double-point quota.
    kid_share = cfg['kid_open_prob']
    drink_given_open = min(1, cfg['drink_prob'] / (1 - kid_share)) if kid_share < 1 else 0
    child_share = kid_share * cfg['kid_moment_prob'] + (1 - kid_share) * drink_given_open
    forced = (1 - closing_share) * (1 - child_share)
    optional_two = max(0, (cfg['second_claim_point_prob'] - forced) / (1 - forced)) if forced < 1 else 0

    def choose():
        kid = rnd.random() < kid_share
        extra = rnd.random() < (cfg['kid_moment_prob'] if kid else drink_given_open)
        cta = rnd.random() < closing_share
        two = rnd.random() < optional_two
        # Some combinations cannot reach six cuts, or conflict with a forced role.
        key = min(groups, key=lambda g: (g[2] != cta, g[0] != kid, g[1] != extra, g[3] != two))
        frames = groups[key]
        tk = pick(rnd, frames, key=lambda k: 'tpl:' + k, recent=lambda k: RECENT['templates'][k])
        chain = frames[tk]
        i = chain.index('claim_point')
        stop = len(chain) - 1 - bool(note_on or a.deal)
        j = rnd.choice([k for k in range(i + 1, stop) if chain[k] in HERO_CUTS])
        slots = ['+'] * len(chain)
        slots[0], slots[i], slots[j], slots[-1] = 'hook', 'claim', 'claim2', 'cta'
        if note_on:
            slots[-2] = 'note'
        secs = [2] * len(chain)
        if len(chain) == 8:
            secs[chain.index('pay')] = 1
        elif len(chain) == 7:
            secs[-1] = 3
        else:
            secs[i] = secs[j] = secs[-1] = 3
        return tk, list(zip(chain, slots, secs))
    return choose


# ---- rule_v2 (pools.json > using_rule_v2 or --rule-v2, 15s): a free weighted mix of the shots listed in rule_v2.shots ----
SHOT_CONFIG_FILE = "shot_config.json"  # the template's shot counts, written by the agent service into the working dir
SHOT_KEYS = ('minShots', 'maxShots', 'minClaimShots', 'maxClaimShots')
V2 = {}  # set by rule_frames_v2(): 'exclude' / 'restrict' {id: ids}, both ways; 'ending_last'


def v2_die(message):
    sys.exit('rule_v2: ' + message)


def both_ways(table):
    out = collections.defaultdict(set)
    for one, others in table.items():
        for other in set(others) - {one}:
            out[one].add(other)
            out[other].add(one)
    return out


def shot_counts(cfg):
    """minShots, maxShots, minClaimShots, maxClaimShots: shot_config.json over pools.json > rule_v2."""
    n = {k: cfg.get(k) for k in SHOT_KEYS}
    if os.path.isfile(SHOT_CONFIG_FILE):
        try:
            with open(SHOT_CONFIG_FILE, encoding="utf-8") as f:
                n.update({k: v for k, v in json.load(f).items() if k in SHOT_KEYS})
        except (OSError, ValueError, AttributeError) as e:
            v2_die(f'{SHOT_CONFIG_FILE} is not a JSON object ({e})')
    low, high, claim_low, claim_high = (n[k] for k in SHOT_KEYS)
    if not all(type(v) is int for v in n.values()) or not (1 <= low <= high and 1 <= claim_low <= claim_high):
        v2_die(f'need whole numbers with 1 <= minShots <= maxShots and 1 <= minClaimShots <= maxClaimShots, got {n}')
    return low, high, claim_low, claim_high


def v2_role(tags):
    tags = [t.strip() for t in re.split(r'[,/]', tags) if t.strip()]
    for first in ('open', 'claim_point'):
        if first in tags:
            return first
    return next((t for t in tags if t != 'ending'), 'ending')


def rule_frames_v2(rnd, a, must, avoid, note_on):
    """Draws only how many cuts and where the claims sit; compose() picks every shot.
    Returns choose() -> (rows, lib): row roles 'open' / 'claim_point' / 'any', lib[leader id] = its forced next shot."""
    cfg = POOLS['rule_v2']
    shots = {s['id']: s for pool in POOLS['shots'].values() for s in pool}
    then = cfg.get('then') or {}
    named = set(cfg['shots']) | set(then) | set(then.values())
    for table in (cfg.get('exclude') or {}, cfg.get('restrict') or {}):
        named |= set(table) | {x for ids in table.values() for x in ids}
    if named - set(shots):
        v2_die(f"unknown shot id {', '.join(sorted(named - set(shots)))}")
    V2.update(exclude=both_ways(cfg.get('exclude') or {}), restrict=both_ways(cfg.get('restrict') or {}),
              ending_last=cfg.get('ending_last') is True)

    def usable(i):
        s = shots[i]
        return ((w_shot(i) > 0 or i in must) and i not in avoid and s.get('format', a.format) in (a.format, 'any')
                and (not s.get('needs_deal') or a.deal) and (not s.get('needs_gift') or a.gift)
                and (not s.get('needs_aisle') or a.aisle) and (not s.get('needs_shelf') or a.shelf) and (not s.get('needs_case') or a.case)
                and (not a.faceless or s.get('nf')))

    use = {i: dict(shots[i], role=v2_role(tags)) for i, tags in cfg['shots'].items() if usable(i)}
    for leader, follower in then.items():
        if follower in must:
            must.add(leader)
        if follower not in use:
            use.pop(leader, None)
    if must - set(use):
        v2_die(f"--must {', '.join(sorted(must - set(use)))}: not in rule_v2.shots, or blocked by weight / --avoid / --aisle / --shelf / --case")
    lib = {leader: [use.pop(follower)] for leader, follower in then.items() if follower in use}
    for role in ('open', 'claim_point'):
        lib[role] = [s for s in use.values() if s['role'] == role]
    lib['any'] = [s for s in use.values() if s['role'] not in ('open', 'claim_point')]

    low, high, claim_low, claim_high = shot_counts(cfg)
    tail = 1 if note_on or a.deal else 0  # the note / deal cut sits before the CTA: claim 2 must come before it
    # every cut <= 3s (the last <= 4s) -> at least 5 cuts fill 15s; opener 2s + claims 2s + the rest 1s -> cuts + claims <= 14
    least, most = max(low, 5, claim_low + 1), min(high, a.duration - 1 - claim_low)
    if least > most or not lib['open'] or len(lib['claim_point']) < claim_low:
        v2_die(f'cannot build {a.duration}s with {low}-{high} shots and {claim_low}-{claim_high} claim shots '
               f"(usable: {len(lib['open'])} opening, {len(lib['claim_point'])} claim shots; 15s fits 5-13 shots, shots + claims <= 14)")

    def choose():
        size = rnd.randint(least, most)
        count = rnd.randint(claim_low, max(claim_low, min(claim_high, size - 1, a.duration - 1 - size)))
        while True:  # claim 1 leaves a later cut for claim 2 before the note / deal / CTA
            claims = sorted(rnd.sample(range(1, size), count))
            if claims[0] <= size - 3 - tail:
                break
        slots = ['+'] * size
        slots[0], slots[claims[0]], slots[-1] = 'hook', 'claim', 'cta'
        slots[rnd.randrange(claims[0] + 1, size - 1 - tail)] = 'claim2'
        if note_on:
            slots[-2] = 'note'
        roles = ['open'] + ['claim_point' if i in claims else 'any' for i in range(1, size)]
        secs = [2] * (size - 1) + [3]  # only the preference for the spare seconds; spread() makes them sum to the duration
        return list(zip(roles, slots, secs)), lib
    return choose


MOM_TOUCH = set(POOLS.get('mom_touch_ids') or [])
MAX_MOM_TOUCH = int(POOLS.get('max_mom_touch') or 0)  # most cuts where the mother handles the pack, CTA hand-over excluded


def v2_candidates(cands, out, last):
    """rule_v2 hard rules: exclusion pairs, child drinking at home never with the child in the store, mother's touches
    (the last cut is exempt), and with ending_last a cta_* shot only closes the video."""
    used = {s['id'] for s, *_ in out}
    child = lambda s: s['id'].startswith('kid_') or s.get('kid')
    drink = any(i.startswith('drink_') for i in used)
    kid = any(child(s) for s, *_ in out)
    full = sum(s['id'] in MOM_TOUCH for s, *_ in out) >= MAX_MOM_TOUCH
    return [s for s in cands if not V2['exclude'].get(s['id'], set()) & used
            and not (drink and child(s)) and not (kid and s['id'].startswith('drink_'))
            and (last or not (full and s['id'] in MOM_TOUCH))
            and (last or not (V2['ending_last'] and s['id'].startswith('cta_')))]


def rule_candidates(cands, role, out, last, clusters):
    """Hard filters. A dead end retries the frame; never fall back to a repeated gesture."""
    cluster = lambda s: clusters.get(s['id'], s['id'])  # a shot without a cluster is its own
    taken = {cluster(s) for s, *_ in out} - {'bag'}
    prev = out[-1][0] if out else None
    close = prev and prev['role'] in PRODUCT_CUTS and prev['size'] == 'MCU'
    def counter(s):
        return s['id'].startswith('ps_') or clusters[s['id']] == 'chi20_tren_quay' or (
            s['id'].startswith('pp_') and 'đứng trên mặt quầy' in s['action'].lower())

    need_counter = role in HERO_CUTS and (last or not any(counter(s) for s, *_ in out))
    # the mother handles the pack at most MAX_MOM_TOUCH times; the closing hand-over is always allowed
    touches = sum(1 for s, *_ in out if s['id'] in MOM_TOUCH and s['role'] != 'cta')
    return [s for s in cands if cluster(s) not in taken
            and not (close and s['size'] == 'MCU' and role in PRODUCT_CUTS)
            and (not need_counter or counter(s))
            and (s['id'] not in MOM_TOUCH or role == 'cta' or touches < MAX_MOM_TOUCH)]


def compose(rnd, template, a, must, avoid, rules=False, lib=None):
    """lib = the rule_v2 shots (see rule_frames_v2); None = the library groups of pools.json > shots."""
    v2, lib = lib is not None, lib or POOLS["shots"]
    used, kinds, prev_cam, prev, prev_pl, out = set(), set(), None, None, "", []
    clusters = POOLS['shot_clusters'] if rules else None
    for role, slot, secs in template:
        key = out[-1][0]["id"] if v2 and out and out[-1][0]["id"] in lib else role  # a shot with a forced next shot
        if key != role and role == "claim_point":  # ponytail: a claim drawn right after such a shot = redraw
            STATE["dead"] = role
            return None
        if a.faceless:
            pool_r = [dict(s, **s["nf"]) for s in lib[key] if s.get("nf")]
        else:  # default: a free mix of shots with faces and no-face shots
            pool_r = [dict(s, **s["nf"]) if s.get("nf") and rnd.random() < POOLS.get("nf_mix", 0.3) else s for s in lib[key]]
        if not pool_r:
            sys.exit(f"--faceless: no no-face version of any '{role}' shot in pools.json")
        cands = [s for s in pool_r if s["id"] not in used and s["id"] not in avoid
                 and s.get("format", a.format) in (a.format, "any")
                 and (not s.get("needs_deal") or a.deal) and (not s.get("needs_gift") or a.gift)
                 and (not s.get("needs_aisle") or a.aisle)
                 and (not s.get("needs_shelf") or a.shelf)]
        last = len(out) == len(template) - 1
        if rules:
            cands = v2_candidates(cands, out, last) if v2 else rule_candidates(cands, role, out, last, clusters)
            if not cands:
                STATE['dead'] = role
                return None
        cands = [s for s in cands if w_shot(s["id"]) > 0 or s["id"] in must] or cands  # weight 0 = switched off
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
        if rules and not (t1 or t2):
            STATE['dead'] = role
            return None
        want = [s for s in cands if s["id"] in must]
        if v2:  # rule_v2 "restrict" pairs: only when nothing else is legal here
            held = set().union(*(V2["restrict"].get(i, set()) for i in used))
            cands = [s for s in cands if s["id"] not in held] or cands
        # rule_v2 = weights only: one shared usage key, else the least-used rule skews the draw across retries
        s = pick(rnd, want or cands, key=(lambda x: "v2") if v2 else (lambda x: "shot:" + x["id"]), weight=lambda x: w_shot(x["id"]) * tier.get(x["id"], 1.0),
                 recent=None if want else (lambda x: RECENT["shots"][x["id"]]),
                 penalty=SEL["recent_penalty_shots"] if rules else None)
        used.add(s["id"])
        if s.get("kind"):
            kinds.add(s["kind"])
        cam = rnd.choice([c for c in s["cams"] if moved(s, c)] or [c for c in s["cams"] if new(s, c)] or s["cams"])
        prev_cam, prev, prev_pl = cam, (s["size"], cam, s["action"]), shot_place(s)
        if rules and last and ('1/5' not in s['action'] if v2 else role in HERO_CUTS):
            s = dict(s, action=s['action'] + '; chừa 1/5 dưới khung')
        out.append((dict(s, role=s["role"] if v2 else role), cam, slot, secs))
    if v2 and sum(cut_mins(out)) > a.duration:  # the shots' own minimums must fit the video
        STATE['dead'] = out[-1][0]['role']
        return None
    return out


def has_drink(rows):
    return any(role == "drink" for role, _, _ in rows)


def drink_or_not(rnd, key, frames, keys, weight, must):
    """The rows of frame `key`. The drink cutaway is in about pools.json > drink_share of ALL videos: a frame that has one
    keeps it with probability share / (weight share of the frames that have one), else each drink row becomes a store row."""
    rows, share = frames[key], POOLS.get("drink_share")
    if share is None or not has_drink(rows) or must & DRINK_IDS:
        return rows
    have = sum(weight(k) for k in keys if has_drink(frames[k]))
    if have and rnd.random() < share * sum(weight(k) for k in keys) / have:
        return rows
    return [[rnd.choice(POOLS["drink_else"]) if role == "drink" else role, slot, secs] for role, slot, secs in rows]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--duration", type=int, default=15)
    ap.add_argument("--format", choices=["4pack", "single", "case", "mix"])
    ap.add_argument("--platform", choices=["tiktok", "registry"])
    ap.add_argument("--template")
    ap.add_argument("--rule-v1", action="store_true", help="15s frames from rules_15 even when using_rule_v2 is true (tests, comparison)")
    ap.add_argument("--rule-v2", action="store_true", help="15s frames from pools.json > rule_v2, whatever using_rule_v2 says")
    ap.add_argument("--case", action="store_true", help="the run has case photos (fixed:case_*): rule_v2 shots with needs_case may be picked")
    ap.add_argument("--legacy-frames", action="store_true", help="use the old fixed 15s frames")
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
    ap.add_argument("--recent", help="what this customer saw lately: JSON (META objects / lines) or @<bare file name> (working dir, then OS temp dir); downweight recent shots in rules mode, avoid recent claims / lines / frames")
    ap.add_argument("--note-line", action="store_true", help="reserve one VO line of its own for the customer note (blank to fill in)")
    ap.add_argument("--faceless", action="store_true", help="'không lộ mặt': only shots with a no-face version (pools › shots › nf)")
    ap.add_argument("--shelf", action="store_true", help="the run has the shelf photo (slot `shelf`): shelf scenes may be picked")
    ap.add_argument("--aisle", action="store_true", help="the run has the aisle photo (slot `aisle`): the aisle scene may be picked")
    ap.add_argument("--veteran", action="store_true", help="the customer says the shop has sold milk for long")
    ap.add_argument("--voice-tempo", type=float, help="voice speed (manual tests); default: voice.json in the working dir, else 1.0")
    a = ap.parse_args()
    if a.recent:
        parse_recent(a.recent)
    T = TYPES[POOLS["type"]]
    tempo = load_tempo(a.voice_tempo)
    for k in ("min_rate", "max_rate"):  # the syllables-per-second range scales with the voice speed
        if k in T:
            T[k] = round(T[k] * tempo, 4)
    a.format = a.format or POOLS.get("default_format", "4pack")
    a.platform = a.platform or T["platform"]
    seed = a.seed if a.seed is not None else random.randrange(10**6)
    rnd = random.Random(seed)
    today = dt.date.fromisoformat(a.date) if a.date else dt.date.today()
    st = season.status(today)
    a.confirmed = {"veteran"} if a.veteran else set()
    apply_line_conditions(a, today)
    free = a.duration == 15 and not a.template and not a.legacy_frames
    a.v2 = free and (a.rule_v2 or (POOLS.get('using_rule_v2') is True and not a.rule_v1))
    a.rules = a.v2 or (free and POOLS.get('frame_mode_15') == 'rules')
    STATE["v2"] = a.v2
    temps = {} if a.rules else POOLS["templates"].get(str(a.duration))
    if not a.rules and not temps:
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
    low, high = vo_range(a.duration)
    aim = f" (nhắm {vo_target(a.duration)}–{high})" if vo_target(a.duration) else ""
    print(f"Tốc độ giọng {tempo:g}x · lời cả video {low}–{high} âm tiết{aim} · giọng đọc liền một mạch (câu không cần khớp từng nhát)\n")
    if a.gift_random:
        print(f"Quà: khách chưa đưa → chọn ngẫu nhiên \"{a.gift}\" (khách xác nhận, hoặc đổi bằng --gift)\n")
    note_temps = POOLS.get("templates_note", {}).get(str(a.duration)) if a.note_line else None
    wants_note = a.note_line and (a.rules or bool(note_temps))
    if wants_note:
        rate_lo, rate_hi = POOLS["note_line"]["rate"].get(str(a.duration), POOLS["note_line"]["rate"]["15"])
        note_lo, note_hi = round(rate_lo * tempo), round(rate_hi * tempo)
    elif a.note_line:
        print(f"GHI CHÚ: chưa có chuỗi cảnh cho câu riêng ở {a.duration}s → đưa ý ghi chú vào câu mềm; không truyền --note-line khi check.\n")
    seen = set()
    printed = False
    frame_draws = {}
    for i in range(a.variants):
        for note_on in ([True, False] if wants_note else [False]):
            temps_i = note_temps if note_on else temps
            if note_on:  # the deal is said in the note line: it needs that much more room
                extra = syl(a.deal) if a.deal else 0
                NOTE.update(lo=note_lo + extra, hi=note_hi + extra)
            # words that count toward the floor: everything, or (note chain) everything but the note line, so that even
            # its shortest version (NOTE lo) reaches the floor
            floor = vo_range(a.duration)[0] - (NOTE["lo"] if note_on else 0)
            goal = floor  # keep looking while a script stays under this; after SHORT_TRIES the longest one is kept
            if vo_target(a.duration):
                goal = max(floor, vo_target(a.duration) - (NOTE["hi"] if note_on else 0))
            if a.rules:
                if note_on not in frame_draws:
                    frame_draws[note_on] = (rule_frames_v2(rnd, a, must, avoid, note_on) if a.v2
                                            else rule_frames(rnd, a, must, note_on))
                next_frame = frame_draws[note_on]
            else:
                keys_i = note_keys(temps_i, a) if note_on else tkeys
                weights = POOLS.get("template_weights_note" if note_on else "template_weights", {})
                w_frame = lambda k: _w(weights, 1, k)
                keys_i = [k for k in keys_i if w_frame(k) > 0] or keys_i
            plan = None
            longest, short_tries = None, 0  # best script still under the VO floor, and how many came out short
            for attempt in range(30):  # another chain / wording when the lines do not fit the duration or are too few
                for _ in range(60):
                    if a.rules:
                        if a.v2:
                            rows, lib = next_frame()
                        else:
                            (tk, rows), lib = next_frame(), None
                        for _again in range(10 if a.v2 else 1):  # v2: re-pick shots first, so the cut counts stay uniform
                            seq = compose(rnd, rows, a, must, avoid, rules=True, lib=lib)
                            if seq:
                                break
                        if not seq or not must.issubset(s['id'] for s, *_ in seq):
                            continue
                        if a.v2:  # the shape code is known only after the shots are picked
                            tk = ('R2.' + '-'.join(FRAME_CODES.get(s['role'], s['role'][:2]) for s, *_ in seq))[:32]
                    else:
                        tk = pick(rnd, keys_i, key=lambda k: "tpl:" + k, weight=w_frame, recent=lambda k: RECENT["templates"][k])
                        seq = compose(rnd, drink_or_not(rnd, tk, temps_i, keys_i, w_frame, must), a, must, avoid)
                    chain = tuple(s["id"] for s, *_ in seq)
                    hero_ok = a.v2 or any(s.get("hero") for s, *_ in seq[:-1]) or (POOLS.get("hero_last_ok") and seq[-1][0].get("hero"))
                    if chain not in seen and hero_ok:
                        break
                else:
                    if a.v2:
                        v2_die(f"no compatible shot (last dead end: {STATE.get('dead') or '-'} cut); "
                               "check the shot counts, rule_v2.exclude, --must / --avoid / --aisle / --shelf / --case")
                    if a.rules:
                        sys.exit("No compatible 15s shots; check --must / --avoid / --aisle / --shelf")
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
                L["hook"] = [h for h in L["hook"] if no_deal(h)]
                hook_pool = [h for h in L["hook"] if ("{GIFT}" not in h or a.gift or not POOLS.get("needs_gift"))
                             and hook_ok(h, claim_id)]
                hook_pool = hook_pool or [h for h in L["hook"] if not is_special(h)] or L["hook"]
                hook = fill(pick(rnd, hook_pool, weight=w_line, recent=seen_line), a, shop)
                special = is_special(hook)
                if special or note_on:  # nothing but its own lines follows a special hook; the note chain has no season line
                    season_txt = ""
                if season_txt and SEL["season_prob"] is not None:
                    sp = SEL["season_prob"].get(str(a.duration), SEL["season_prob"].get("default", 1))
                    if rnd.random() >= sp:
                        season_txt = ""  # not this time
                    elif "season" not in [sl for _, _, sl, _ in seq]:
                        # the template has no season cut (e.g. 15s): the cut that carries on the hook line carries the season line instead
                        j = next((n for n, (_, _, sl, _) in enumerate(seq) if sl == "+" and n and seq[n - 1][2] == "hook"), None)
                        if j is not None:
                            seq[j] = (seq[j][0], seq[j][1], "season", seq[j][3])
                slot = {"hook": hook, "season": season_txt}
                for k, v in L.items():
                    if k not in ("hook",) and isinstance(v, list) and v:
                        pool = [x for x in v if no_deal(x)]
                        if k == "cta":
                            pool = [x for x in pool if cta_ok(x, hook)] or pool
                        slot[k] = fill(pick(rnd, pool or v, weight=w_line, recent=seen_line), a, shop)
                if season_pool:
                    L["season"] = season_pool  # fit() may swap in a shorter season line
                if a.deal and not note_on:  # the deal has its own line: the cut before the CTA, after the claim block
                    j = len(seq) - 2
                    if seq[j][2].startswith("claim"):
                        plan = None
                        continue
                    seq[j] = (seq[j][0], seq[j][1], "deal", seq[j][3])
                    L["deal"] = DEAL_LINES
                    slot["deal"] = fill(pick(rnd, DEAL_LINES, weight=w_line, recent=seen_line), a, shop)
                ca, cb = split_claim(claim)
                slot.update(claim=claim, claimA=ca, claimB=cb, none="")
                c2_id, c2 = second_claim(rnd, a, claim_id, claim)
                slot.update(claim2=c2)
                if note_on:
                    slot["note"] = note_filler(round((NOTE["lo"] + NOTE["hi"]) / 2))
                if special:
                    linked = link_lines(rnd, seq, slot, a, shop)
                    if linked is None:
                        plan = None
                        continue
                    seq = linked
                slots = [sl for _, _, sl, _ in seq]
                total = lambda: sum(syl(slot.get(k, "")) for k in slots)
                counted = lambda: total() - (syl(slot["note"]) if note_on else 0)
                claim_id = fit(seq, slot, a, rnd, claim_id, shop, L)
                if not claim_id or (special and rule_of(hook).get("claims") and claim_id not in rule_of(hook)["claims"]):
                    plan = None
                    continue
                seq, plan = fill_up(rnd, seq, slot, a, shop, STATE.get("claim2", ""))
                if note_on:
                    seq = join_claims(rnd, a, seq, slot, shop, STATE.get("claim2", ""))
                add_links(rnd, a, seq, slot, note_on)
                slots = [sl for _, _, sl, _ in seq]
                if note_on:
                    # a note line that also says the deal is never squeezed under its size
                    if not (a.v2 or has_packshot(seq, plan)) or note_size(slots, slot, a.duration) < NOTE["lo"] - (0 if a.deal else 3):
                        plan = None
                        continue
                if a.rules:
                    # Condensing can leave a visible point cut but no second spoken claim.
                    second = slot.get("joined") or ("claim2" in slots and slot.get("claim2") and STATE.get("claim2"))
                    if not second or second == claim_id:
                        plan = None
                        continue
                if counted() >= goal:
                    if note_on:
                        slot["note"] = note_filler(note_size(slots, slot, a.duration))
                    break
                short_tries += 1
                if note_on:
                    slot["note"] = note_filler(note_size(slots, slot, a.duration))
                if longest is None or total() > longest[0]:
                    longest = (total(), seq, plan, dict(slot), claim_id, tk, chain, shop, ev, STATE.get("claim2", ""))
                if short_tries >= SHORT_TRIES:
                    plan = None
                    break
            if longest and not plan:  # nothing reached the floor: keep the longest
                _, seq, plan, slot, claim_id, tk, chain, shop, ev, STATE["claim2"] = longest
                slots = [sl for _, _, sl, _ in seq]
                total = lambda: sum(syl(slot.get(k, "")) for k in slots)
            if plan:
                break
        if wants_note and plan and not note_on:
            print(f"GHI CHÚ: không chừa được câu riêng trong {a.duration}s (ưu đãi / claim quá dài) → đưa ý ghi chú vào câu mềm; không truyền --note-line khi check.\n")
        if not plan:
            print(f"## Biến thể {i+1}: không vừa {a.duration}s sau 30 lần thử; bớt yêu cầu (--claim / --must) hoặc tăng thời lượng\n")
            continue
        if printed:
            print()
        printed = True
        print(f"## Biến thể {i+1} · chuỗi: " + " → ".join(chain))
        c2_now = slot.get("joined") or next((c["id"] for c in FACTS["claims_menu"] if slot.get("claim2") and any(k in slot["claim2"].lower() for k in c["keys"])), "-")
        print(f"- Claim: {claim_id} + {c2_now}" + (f" · Deal: {a.deal}" if a.deal else "") + (f" · Quà: {a.gift}" + (" (ngẫu nhiên, khách xác nhận)" if a.gift_random else "") if a.gift else ""))
        if a.rules:
            print(("- Kiểu cảnh v2: " if a.v2 else "- Kiểu cảnh: ") + " → ".join(s["role"] for s, *_ in seq))
        if ev and "season" in slots and slot.get("season"):
            print(f"- Mùa vụ ({today.isoformat()}): {ev['name']}")
        if a.faceless:
            print("- Không lộ mặt: mọi cảnh chỉ thấy tay, thân dưới cằm hoặc sau lưng; không khuôn mặt nào trong khung (giữ nguyên ở bước prompt)")
        if POOLS.get("type") != "ugc":
            print("- Shop: " + (f"tên từ brief/tham chiếu: {a.shop}" if a.shop else f"không thấy tên → xưng \"{shop}\""))
        # the header follows the real shots, not the kind names (rule_v2 kinds are free): kid_* = child in the store
        roles = [shot["id"] if shot["id"].startswith("kid_") else "kid_" if shot.get("kid") else shot["role"] for shot, *_ in seq]
        header = POOLS.get("header_faceless") if a.faceless and POOLS.get("header_faceless") else \
            POOLS.get("header_kid") if any(r.startswith("kid_") for r in roles) else \
            POOLS.get("header") if "drink" in roles else POOLS.get("header_nodrink")
        for k, v in (header or POOLS.get("header", {})).items():
            v = pick(rnd, v) if isinstance(v, list) else v
            print(f"- {k}: " + (re.sub(r"15s ≈ \d+ nhát", f"15s ≈ {len(seq)} nhát", v) if a.v2 else v))
        print(f"- Nhạc: {pick(rnd, POOLS['music'])}")
        if any(shot.get("needs_shelf") for shot, *_ in seq):
            print("- Ảnh kệ: nhát kệ lấy đúng ảnh ô shelf làm nền kệ (giữ nguyên kệ trong ảnh, chỉ thêm đúng sản phẩm của cảnh)")
        if any(shot.get("needs_aisle") for shot, *_ in seq):
            print("- Ảnh lối đi: nhát lối đi lấy đúng ảnh ô aisle làm nền (không tự thêm kệ hay đồ vật)")
        if "note" in slots:
            i0, i1 = note_cuts(slots)[0], note_cuts(slots)[-1]
            n_lo, n_hi = note_bounds(slots, slot, a.duration)
            tip = f"- Câu ghi chú: giây {sum(plan[:i0])}–{sum(plan[:i1 + 1])}, {n_lo}–{n_hi} âm tiết (viết sát {n_hi}) · thay chỗ trống bằng ghi chú của khách viết lại cho hay, đủ ý, đủ ngày và số"
            if a.deal:
                tip += f" · câu này phải có đúng chữ ưu đãi «{deal_text(a)}» cùng với ghi chú (hai ý rời nhau thì viết 2 câu ngắn); không nhắc ưu đãi ở câu khác"
            if LINKS.get("before_note") and slot.get("n_links", 0) < int(LINKS.get("max", 0)):
                tip += " · mở bằng từ nối nếu hợp ý: " + " / ".join(LINKS["before_note"])
            print(tip)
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
            said, speaker = vo, POOLS.get("speaker", "")
            if sl == "note":
                mark = f"GHI CHÚ KHÁCH + ƯU ĐÃI «{deal_text(a)}»" if a.deal else "GHI CHÚ KHÁCH"
                said, speaker = "[{}: {}–{} âm tiết]".format(mark, *note_bounds(slots, slot, a.duration)), NOTE_MARK
                spoken[-1]["said"] = said
            vo = f'{speaker}"{said}"' if vo else ("↳ (tiếp câu trên)" if sl == "+" and cur_line else "(nhạc)")
            shot_no = "1 (oneshot)" if T.get("oneshot") else str(n)
            row = [f"{t}–{t+secs}", shot_no, s["size"], cam, fill(s["action"], a, shop), fill(s["anchor"], a, shop), vo,
                   "vào nhạc" if n == 1 else f"nhịp mạnh giây {t}"]
            print("| " + " | ".join(row) + " |")
            t += secs
        print(f"\nVO ≈ {total()} âm tiết / {a.duration}s = {total()/a.duration:.1f}/s (trần {T['max_rate']:.2f}/s, đọc liền)")
        print(budget_line(plan, slots, slot, tempo, a.duration))
        claims = [claim_id] + ([slot["joined"]] if slot.get("joined") else
                               [STATE["claim2"]] if "claim2" in slots and slot.get("claim2") and STATE.get("claim2") else [])
        print("\nMETA: " + json.dumps({"seed": seed, "template": tk, "chain": list(chain), "claims": claims,
                                      "lines": meta_lines([x for x in spoken if x], slot)}, ensure_ascii=False, separators=(",", ":")))


_ROLES = {"link": "other", "note": "note", "deal": "deal", "hook": "hook", "season": "season", "proof": "proof", "claim": "claim", "claimA": "claim", "claim2": "claim2", "cta": "cta"}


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
    for x in out:
        x["text"] = x.pop("said", x["text"])  # the note line is stored as its blank, not as the filler
    return [dict({"role": _ROLES.get(x["slot"].split("@")[0], "other"), "cuts": x["cuts"],
                  "id": lid(BASE_LINE.get(x["text"], x["text"])), "text": x["text"]},
                 **({"keep": True} if rule_of(x["text"]) or x["slot"].startswith("link@") else {})) for x in out]


def deal_text(a):
    """The customer's deal as it may stand inside the note blank (no characters that would break the table cell)."""
    return re.sub(r'\s+', " ", re.sub(r'[|"“”\[\]]', " ", a.deal)).strip()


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


def cut_cap(seq, i):
    """Longest a cut may run."""
    T = TYPES[POOLS["type"]]
    if not T.get("max_cut_secs"):
        return PACE["max_shot_secs"]
    return T.get("max_last_secs", T["max_cut_secs"]) if i == len(seq) - 1 else T["max_cut_secs"]

def cut_mins(seq):
    """Fewest whole seconds every cut needs for its action (the VO does not lengthen a cut)."""
    mins = TYPES[POOLS["type"]].get("min_secs", {})
    n = len(seq)
    if STATE.get("v2"):  # rule_v2: 2s for the opener, claims and cta_*; 1s for the rest
        return [2 if i == 0 or s["role"] == "claim_point" or s["id"].startswith("cta_") else 1 for i, (s, *_) in enumerate(seq)]
    return [mins.get(seq[i][0]["role"], mins.get("_last" if i == n - 1 else "_beat", 2)) for i in range(n)]

def spread(seq, slots, slot, nd, duration):
    """Spread the spare seconds: first back toward the template's own timing, then to silent / product cuts."""
    n = len(seq)
    alloc, spare = nd[:], duration - sum(nd)
    pref = [secs for *_, secs in seq]
    while spare > 0:
        order = sorted(range(n), key=lambda i: (alloc[i] - pref[i], bool(slot.get(slots[i])), i == n - 1, alloc[i]))
        i = next((i for i in order if alloc[i] < cut_cap(seq, i)), order[0])
        alloc[i] += 1
        spare -= 1
    return alloc

# ---- the voice keeps talking: fill the video with more (soft) words ----
FILL_TRIALS = 400
FILL_ENOUGH = 40  # stop once this many fillings meet every wish
VO_MARGIN = 3  # aim inside the range, so the agent can rewrite soft lines a little longer or shorter
SHORT_TRIES = 6  # other shot chains tried while the VO stays under the floor
TOPICS = [r"vani|ngọt", r"hoa kỳ|sữa ngoại|abbott", r"pha sẵn|pha chế",
          r"mẹ việt|nhiều mẹ|mẹ nào|mẹ quen|mom nào|nhiều mom|mom quen|khách quen|tin dùng|tin chọn",
          r"lốc", r"balo|đi học|đi lớp|mang đi|tại lớp", r"dễ uống|uống được|uống dễ|tự uống|vừa tay", r"tem|hạn sử dụng",
          r"giới thiệu|em nói|em kể|em chỉ|em bật mí|nghe em", r"yên tâm", r"coi kỹ|chọn kỹ|cho rõ|xem kỹ"]

def vo_target(duration):
    """Syllables a script aims for: this far (pools.json > vo_target_share) up the range. None = no aim."""
    share = POOLS.get("vo_target_share")
    if share is None:
        return None
    floor, ceiling = vo_range(duration)
    return floor + math.ceil(round(min(1.0, max(0.0, float(share))) * (ceiling - floor), 6))


def vo_range(duration):
    """(floor, ceiling) of spoken syllables for a video of this length; the type's rates already carry the voice tempo."""
    T = TYPES[POOLS["type"]]
    return math.ceil(round(T.get("min_rate", 2.2) * duration, 6)), math.floor(round(T["max_rate"] * duration, 6))

FACT_TOPICS = 8  # the first TOPICS are product facts (the rest are the seller's own talk)


@functools.lru_cache(maxsize=4096)
def topics(text):
    return frozenset(i for i, rx in enumerate(TOPICS) if re.search(rx, text.lower()))

def has_packshot(seq, alloc):
    """check_script.py's packshot rule: before the CTA, the product stands on the counter in a cut of 2s or more."""
    return any(secs >= 2 and re.search(r"đứng (trên|lên) quầy|đứng xuống|trên mặt quầy|packshot", shot["action"].lower())
               and re.search(r"(?<![\wÀ-ỹ])(lốc|hộp|sản phẩm|thùng|pack|carton|sữa|packshot)(?![\wÀ-ỹ])", (shot["action"] + " " + shot["anchor"]).lower())
               for (shot, *_), secs in zip(seq[:-1], alloc[:-1]))

def head(text):
    """First two words of a line: two added lines never open the same way."""
    return " ".join(text.lower().split()[:2])

def fill_up(rnd, seq, slot, a, shop, c2_id):
    """Give quiet / carried-on cuts a line of their own and try longer wording of the soft lines and of claim 2
    (same claim, another approved sentence from the menu) until the VO is inside vo_range. Claim 1 is never changed.
    Updates `slot` in place; returns (seq with the new slot names, seconds per cut)."""
    more = POOLS.get("lines_fill") or {}
    floor, ceiling = vo_range(a.duration)
    base = [sl for _, _, sl, _ in seq]
    note_on = "note" in base
    deal = "" if note_on else a.deal  # in a note chain the note line (written by the agent) says the deal
    target, reserve = vo_target(a.duration), link_reserve(note_on)
    if note_on:  # others >= floor - NOTE lo (or target - NOTE hi), and room left for a middle-sized note line
        if target is None:
            want_lo, want_hi = floor - NOTE["lo"] + syl(slot["note"]), ceiling
        else:
            want_lo = max(floor - NOTE["lo"], target - NOTE["hi"]) + syl(slot["note"]) - reserve
            want_hi = ceiling - reserve
    elif target is None:
        want_lo, want_hi = floor + VO_MARGIN, ceiling - VO_MARGIN
    else:  # aim at the upper part of the range; the agent is told not to cut these words
        want_lo, want_hi = target - reserve, ceiling - reserve
    # never the first cut (the hook) and never the last one (the CTA)
    open_cuts = [i for i in range(1, len(seq) - 1) if base[i] == "+" or (base[i] != "note" and not slot.get(base[i]))]
    first_claim = next((i for i, sl in enumerate(base) if sl.startswith("claim")), len(base))
    if rule_of(slot.get("hook", "")).get("then") == "claim":  # this hook runs straight into the claim
        open_cuts = [i for i in open_cuts if i > first_claim]

    def usable(lines):
        out = [fill(x, a, shop) for x in lines if no_deal(x)]
        return [x for x in out if not RECENT["lines"][lid(x)]] or out  # unheard by this customer while any is left

    must = [m.lower() for m in (deal, a.shop) if m]  # the customer's own words stay in the line that carries them
    keeps = lambda new, old: all(m in new.lower() for m in must if m in old.lower())
    swap = {k: usable(more.get(k, []) + POOLS["lines"].get(k, [])) for k in ("hook", "cta")}
    swap["deal"] = [fill(x, a, shop) for x in DEAL_LINES] if deal else []
    swap["hook"] = [] if is_special(slot.get("hook", "")) else [x for x in swap["hook"] if not is_special(x)]
    extra = {"bridge": usable(more.get("bridge", [])), "proof": usable(more.get("proof", []) + POOLS["lines"].get("proof", []))}
    claim2 = claim2_lines(c2_id, slot, a, shop)
    joinable = note_on and bool(POOLS.get("claim_join"))  # a "before the claim" line cannot stand before claim 2 then

    best, pool = None, []
    for trial in range(FILL_TRIALS):
        s, slots = dict(slot), list(base)
        if trial:
            for k in ("hook", "deal", "cta"):
                clash = k == "cta" and bool(s.get(k)) and not cta_ok(s[k], s.get("hook", ""))
                if s.get(k) and (rnd.random() < 0.8 or clash):
                    opts = [x for x in swap[k] if keeps(x, slot[k]) and (k != "cta" or cta_ok(x, s.get("hook", "")))]
                    opts = opts or [slot[k]]
                    s[k] = wchoice(rnd, opts, [w_line(x) for x in opts])
            if claim2 and rnd.random() < 0.6:
                s["claim2"] = rnd.choice(claim2)
            for i in sorted(rnd.sample(open_cuts, rnd.randint(0, len(open_cuts)))):
                kind = "bridge" if i < first_claim else "proof"
                lines = [s[k] for k in slots if s.get(k)]
                said = set().union(*(topics(v) for v in lines))
                heads = {head(v) for v in lines}
                fresh = [x for x in extra[kind] if not topics(x) & said and x not in lines and head(x) not in heads
                         and (rule_of(x).get("before") != "claim" or (slots[i + 1].startswith("claim") and s.get(slots[i + 1])
                                                                     and not (joinable and slots[i + 1] == "claim2")))]
                if fresh:
                    slots[i] = f"{kind}@{i}"
                    s[slots[i]] = wchoice(rnd, fresh, [w_line(x) for x in fresh])
        total = sum(syl(s.get(k, "")) for k in slots)
        if total > ceiling and trial:
            continue
        alloc = spread(seq, slots, s, cut_mins(seq), a.duration)
        text = " ".join(s.get(k, "") for k in slots).lower()
        # 0 = anywhere inside the wanted range is as good, so the length varies from video to video
        score = (not (a.v2 or has_packshot(seq, alloc)), sum(m not in text for m in must), max(0, want_lo - total) + max(0, total - want_hi))
        if best is None or score < best:
            best, pool = score, []
        if score == best:
            pool.append((s, slots, alloc))
            if len(pool) >= FILL_ENOUGH and best == (False, 0, 0):
                break
    s, slots, alloc = rnd.choice(pool)
    slot.clear()
    slot.update(s)
    return [(shot, cam, sl, secs) for (shot, cam, _, secs), sl in zip(seq, slots)], alloc

def budget_line(plan, slots, slot, tempo, duration):
    """For the agent that rewrites the soft lines: the range of the whole VO (lines are not timed one by one)."""
    floor, ceiling = vo_range(duration)
    total = sum(syl(slot.get(k, "")) for k in slots)
    aim = f", nhắm {vo_target(duration)}–{ceiling}" if vo_target(duration) else ""
    out = (f"NGÂN SÁCH LỜI (giọng {tempo:g}x, đọc liền): cả video {floor}–{ceiling} âm tiết{aim} (bản này {total}) · "
           f"mỗi câu ≤ {PACE['line_max']}")
    if "note" in slots:
        cuts = note_cuts(slots)
        out += " · note giây {}–{}: {}–{} (chỗ trống)".format(
            sum(plan[:cuts[0]]), sum(plan[:cuts[-1] + 1]), *note_bounds(slots, slot, duration))
    return out

def fit(seq, slot, a, rnd, claim_id, shop, L):
    """Condense the VO until it is at or under the ceiling of this length and voice speed (lines are dropped or
    shortened only then). Returns the id of claim 1, or None when even the shortest lines do not fit."""
    slots = [sl for _, _, sl, _ in seq]
    total = lambda: sum(syl(slot.get(k, "")) for k in slots)

    ok = lambda: total() <= vo_range(a.duration)[1]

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
    steps += [("drop", k) for k in late] + [("shortest", "deal"), ("other_claim", None)]  # the deal line is never dropped
    if "note" in slots:  # last resort: a shorter note line (never under its size when it also says the deal)
        steps += [("note", NOTE["lo"])] + ([] if a.deal else [("note", NOTE["lo"] - 3)])
    dropped = {}
    for step in [None] + steps:
        if step:
            kind, k = step
            if kind == "note":
                slot["note"] = note_filler(k)
            elif kind == "drop" and k in slots and slot.get(k):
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
            elif kind == "shortest" and k in slots and isinstance(L.get(k), list) and (slot.get(k) or k != "season") \
                    and not (k == "hook" and is_special(slot.get(k, ""))):
                pool = L[k] if k == "deal" else [x for x in L[k] if no_deal(x)]
                if k == "hook":
                    pool = [x for x in pool if "{GIFT}" not in x or a.gift or not POOLS.get("needs_gift")]
                    pool = [x for x in pool if not is_special(x)]
                if k == "cta":
                    pool = [x for x in pool if cta_ok(x, slot.get("hook", ""))] or pool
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
        if ok():
            break
    else:
        return None
    for k, v in dropped.items():  # put back an optional line that still fits after the later steps
        slot[k] = v
        if not ok():
            slot[k] = ""
    return claim_id


if __name__ == "__main__":
    main()
