#!/usr/bin/env python3
"""Mode B composer: a fresh, varied script for this template from assets/pools.json.

Usage:
  python3 compose.py --duration 15 [--format 4pack|single|mix] [--platform tiktok|registry]
                     [--template KEY] [--shop "<name seen>"] [--deal "<client deal>"] [--gift "<gift>"]
                     [--condition "<gift condition>"] [--claim <claims_menu id>] [--must id,id] [--avoid id,id]
                     [--date YYYY-MM-DD] [--variants 3] [--seed N]

Rules built in: one library shot per template row; no action twice; never the same camera twice in a row;
no two shots of the same `kind`; a packshot before the CTA; claim from facts.json › claims_menu in the
platform's wording, rotated (claim, frame, version phrase, descriptor); hooks fit today's date;
every cut gets the whole seconds its own line needs (≤ _pace.shot_max syllables per second,
a silent tail on the last cut), the VO is condensed until it fits the duration and the type's max_rate. Prints a ready table + header + notes.
"""
import argparse, datetime as dt, json, os, random, re, sys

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


from pace import syl  # noqa: E402  (spoken syllables: DHA = 3, Canxi = 2)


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

def pick(rnd, pool, key=lambda x: x):
    """Random among the least-used items (batch-level variety)."""
    pool = list(pool)
    low = min(USAGE.get(key(x), 0) for x in pool)
    x = rnd.choice([x for x in pool if USAGE.get(key(x), 0) == low])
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
        calcium = [c for c in menu if c["group"] == "canxi"]
        other = [c for c in menu if c["group"] != "canxi"]
        menu = calcium if (not other or rnd.random() < POOLS.get("calcium_share", 0.66)) else other
        hero = [c for c in menu if c["id"].startswith("citrat")]
        if hero and len(hero) < len(menu) and rnd.random() < 0.5:
            menu = hero
    c = pick(rnd, menu, key=lambda x: "claim:" + x["id"])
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
    other = [c for c in menu if c["group"] != first["group"]]
    if other and (first["group"] != "canxi" or rnd.random() < 0.8):
        menu = other
    if not menu:
        return "", ""
    c = pick(rnd, menu, key=lambda x: "claim2:" + x["id"])
    pool = [x for x in (c.get("short_" + vkey) or c[vkey]) if syl(x.replace("{version}", "Bản mới").replace("{desc}", "")) <= 12] \
        or c.get("short_" + vkey) or c[vkey]
    parts = FACTS["claim_parts_tiktok"] if a.platform == "tiktok" else FACTS["claim_parts"]
    line = pick(rnd, pool, key=lambda x: "c2frame:" + x).format(
        version="Bản mới", version_l="bản mới", desc="", verb=parts["verb_20"][0], comp=parts["comparator"][0])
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
    used, kinds, prev_cam, prev, out = set(), set(), None, None, []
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
        new = lambda s, c: not prev or not same_setup(prev, (s["size"], c, s["action"]))
        moved = lambda s, c: not prev or place(prev[2]) != place(s["action"]) or (prev[0] != s["size"] and cam_pos(prev[1]) != cam_pos(c))
        cands = ([s for s in cands if any(moved(s, c) for c in s["cams"])]
                 or [s for s in cands if any(new(s, c) for c in s["cams"])] or cands)
        want = [s for s in cands if s["id"] in must]
        s = pick(rnd, want or cands, key=lambda x: "shot:" + x["id"])
        used.add(s["id"])
        if s.get("kind"):
            kinds.add(s["kind"])
        cam = rnd.choice([c for c in s["cams"] if moved(s, c)] or [c for c in s["cams"] if new(s, c)] or s["cams"])
        prev_cam, prev = cam, (s["size"], cam, s["action"])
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
    ap.add_argument("--faceless", action="store_true", help="'không lộ mặt': only shots with a no-face version (pools › shots › nf)")
    a = ap.parse_args()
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
    for i in range(a.variants):
        for attempt in range(30):  # another chain / wording when the lines do not fit the duration
            for _ in range(60):
                seq = compose(rnd, temps[pick(rnd, tkeys, key=lambda k: "tpl:" + k)], a, must, avoid)
                chain = tuple(s["id"] for s, *_ in seq)
                hero_ok = any(s.get("hero") for s, *_ in seq[:-1]) or (POOLS.get("hero_last_ok") and seq[-1][0].get("hero"))
                if chain not in seen and hero_ok:
                    break
            seen.add(chain)
            shop = a.shop or pick(rnd, POOLS.get("shop_fallback", ["Shop em"]))
            L = dict(POOLS["lines"])
            scen = seq[0][0]["id"].split("_")[0] if POOLS.get("lines_by_scenario") else ""
            L.update(POOLS.get("lines_by_scenario", {}).get(scen, {}))
            if POOLS.get("lines_if_draw") and re.search(r"live|cơ hội|may mắn|bốc thăm|top bill|lucky", a.condition.lower()):
                L.update({k: v for k, v in POOLS["lines_if_draw"].items() if not k.startswith("_")})  # a chance, never "tặng"
            claim_secs = sum(secs for _, _, sl, secs in seq if sl.startswith("claim"))
            claim_id, claim = make_claim(rnd, a, claim_secs)
            evs = st["active"] + [e for e in st["upcoming"] if e["short"].lower().startswith(("sắp", "sắm"))]
            ev = pick(rnd, evs, key=lambda e: "ev:" + e["name"]) if evs else None
            season_pool = [x for x in (ev["context_lines"] if ev else []) if syl(x) <= 10]
            season_txt = pick(rnd, season_pool) if season_pool else ""
            hook_pool = [h for h in L["hook"] if ("{DEAL}" not in h or a.deal) and ("{GIFT}" not in h or a.gift or not POOLS.get("needs_gift"))]
            slot = {"hook": fill(pick(rnd, hook_pool), a, shop), "season": season_txt}
            for k, v in L.items():
                if k not in ("hook",) and isinstance(v, list) and v:
                    pool = [x for x in v if ("{DEAL}" not in x or a.deal)]
                    slot[k] = fill(pick(rnd, pool or v), a, shop)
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
        t, cur_line = 0, ""
        for n, ((s, cam, sl, _), secs) in enumerate(zip(seq, plan), 1):
            vo = slot.get(sl, "")
            if sl != "+":
                cur_line = vo
            vo = f'{POOLS.get("speaker", "")}"{vo}"' if vo else ("↳ (tiếp câu trên)" if sl == "+" and cur_line else "(nhạc)")
            shot_no = "1 (oneshot)" if T.get("oneshot") else str(n)
            row = [f"{t}–{t+secs}", shot_no, s["size"], cam, fill(s["action"], a, shop), fill(s["anchor"], a, shop), vo,
                   "vào nhạc" if n == 1 else f"nhịp mạnh giây {t}"]
            print("| " + " | ".join(row) + " |")
            t += secs
        print(f"\nVO ≈ {total()} âm tiết / {a.duration}s = {total()/a.duration:.1f}/s (trần {T['max_rate']}/s; mỗi câu ≤ {PACE['shot_max']}/s trên các nhát nó chạy qua)")
        print()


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
    steps += [("drop", k) for k in POOLS.get("optional_slots", [])]
    steps += [("shortest", "hook"), ("shortest", "proof"), ("shortest", "gift"), ("other_claim", None)]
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
                        claim_id = rnd.choice(shorts)
                claim_id, c = make_claim(rnd, argparse.Namespace(**{**vars(a), "claim": claim_id}), 99, shortest=True)
                ca, cb = split_claim(c)
                if "claimB" in slots and syl(c) <= 12:  # short claim: one cut, the other cut gets an add-on
                    ca, cb = c, addon(rnd, a, slot)
                slot.update(claim=c, claimA=ca, claimB=cb)
                if "claim2" in slots:
                    slot["claim2"] = second_claim(rnd, a, claim_id, c)[1]
            elif kind == "shortest" and k in slots and isinstance(L.get(k), list):
                pool = [x for x in L[k] if "{DEAL}" not in x or a.deal]
                if k == "hook":
                    pool = [x for x in pool if "{GIFT}" not in x or a.gift or not POOLS.get("needs_gift")]
                if pool:
                    slot[k] = fill(min(pool, key=lambda x: syl(fill(x, a, shop))), a, shop)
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
