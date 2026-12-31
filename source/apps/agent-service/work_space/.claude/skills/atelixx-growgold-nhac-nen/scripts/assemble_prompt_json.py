#!/usr/bin/env python3
"""Assemble the MUSIC-ONLY video prompt from a readable prompt .md + a product preset, then run the house checks
(size limit, language, banned terms, timeline, scale guard, reference order, and with --silent: nothing spoken, no SFX).

Two outputs:
  --final   the ONE string sent to the video model (this is what the Atelixx tool needs):
            <PROMPT block> + a PRODUCT LOCK text rendered from the preset (product_C + scale lock)
            + "Negative prompt: <NEGATIVE PROMPT block>, <preset addendum>".
            The string is printed between BEGIN/END markers (pass it verbatim as `prompt`), the length is
            checked against --limit, and the reference order is echoed. Nothing is written unless --final-out.
  (default) the old JSON bundle (product_C, creative_prompt, negative_prompt ...), written next to the .md or --out.

Usage (inside the tool: write prompt.md with write_scratch, then run_script with a bare file name):
  python3 assemble_prompt_json.py PROMPT.md --product 4pack-drink|4pack|single|PRESET.json --silent --final
         --limit 15000 --duration 15 [--lock compact|full] [--final-out FINAL.txt] [--faceless]
  python3 assemble_prompt_json.py PROMPT.md --product PRESET.json --silent [--out OUT.json] [--limit 20000] [--duration 15]

PROMPT.md must contain (see assets/nhac-nen_*.md):
  - a references table with rows like:  | Image 1 | id or file | role |   (rows 1..K, K = number of images sent)
  - a "## PROMPT" heading followed by one ``` fenced block (the creative prompt)
  - a "## NEGATIVE PROMPT" heading followed by one ``` fenced block
--silent  music-only prompt: no dialogue, no VO, no SFX allowed (fails if a spoken line is left or the audio paragraph /
          negative cues are missing). Always use it for V2 (voice-over) templates.
Exit code 0 = all checks passed, 1 = at least one ERROR (warnings do not fail).
"""
import argparse, json, os, re, sys

VN = re.compile(r"[ăâđêôơưạảãáàặẳẵắằậẩẫấầẹẻẽéèệểễếềịỉĩíìọỏõóòộổỗốồợởỡớờụủũúùựửữứừỵỷỹýỳ]", re.I)


HERE = os.path.dirname(os.path.abspath(__file__))
PRESETS = {  # short names for --product (no path needed inside the Atelixx tool)
    "single": "abbott-grow-gold-180ml-single-drink.json",
    "4pack": "abbott-grow-gold-180ml-4pack.json",
    "4pack-drink": "abbott-grow-gold-180ml-4pack-drink.json",
}

SKILL_ROOT = os.path.realpath(os.path.join(HERE, ".."))

def refuse_skill_dir(path):
    """Never write inside the skill folder (the Atelixx work_space is read-only there; keep it that way on any machine)."""
    real = os.path.realpath(path)
    if real == SKILL_ROOT or real.startswith(SKILL_ROOT + os.sep):
        sys.exit(f"ERROR refusing to write inside the skill folder: {path}. Write into the scratch folder (a bare file name).")

def resolve_preset(value):
    """--product accepts a path to a preset .json, or the short name single | 4pack | 4pack-drink (the presets in ../assets/prompt_presets/)."""
    if value in PRESETS:
        return os.path.join(HERE, "..", "assets", "prompt_presets", PRESETS[value])
    return value

def extra_key(ref_id):
    """'fixed:case_scale2' -> 'case_scale'; 'fixed:carton_left' -> 'carton_left'; any other id -> None."""
    m = re.match(r"`?fixed:((?:case|carton)_[a-z]+)", ref_id.strip())
    return m.group(1) if m else None

def extra_locks(extra):
    """CASE / LOOSE CARTON lock text, negative additions and negative items to drop (assets/case_lock.json)."""
    spec = json.load(open(os.path.join(HERE, "..", "assets", "case_lock.json"), encoding="utf-8"))
    locks, add, drop = [], [], []
    for b in spec["blocks"]:
        if not any(k.startswith(b["when"]) for k in extra):
            continue
        lines = [b.get("intro", "")] + [t.replace("{ref}", ", ".join(extra[k])) for k, t in b.get("refs", {}).items() if k in extra]
        locks.append("\n".join(x for x in lines if x))
        add.append(b.get("negative", ""))
        drop += b.get("drop_negative", [])
    return "\n\n".join(x for x in locks if x), [x for x in add if x], drop

def fenced(md, heading):
    m = re.search(r"^## " + re.escape(heading) + r"\s*\n+```[a-z]*\n(.*?)\n```", md, re.S | re.M)
    return m.group(1).strip() if m else None


def strip_quotes(text):
    return re.sub(r'"[^"\n]*"', '""', text)


def _sent(x):
    x = str(x).strip()
    return x if not x or x[-1] in ".!?" else x + "."

def render_lock(pc, design_rows, size_ref, mode="compact"):
    """Plain-text PRODUCT LOCK rendered from the preset and the runtime design refs.
    The first design ref is primary; later refs are supplementary views of that same product."""
    full = mode == "full"
    sc = pc.get("scale_lock", {})
    L = []
    if isinstance(design_rows, str):  # pre-multi-ref callers passed the primary id directly
        design_rows = [(design_rows, "")]
    design_refs = [n for n, _ in design_rows]
    primary = design_refs[0] if design_refs else "the product image"
    prod_ref = primary
    supplementary = design_refs[1:]
    source = primary + (" (primary); supplementary design views: " + ", ".join(supplementary)
                       if supplementary else " (primary)")
    head = f"PRODUCT LOCK (design sources: {source}; size reference: {size_ref}; references are never a layout or a first frame)."
    L.append(head)
    if pc.get("count_priority"):  # first in the lock: models drop a carton in close-ups
        L.append(pc["count_priority"])
    L.append(_sent(pc.get("known_product_name", "")) + " " + _sent(pc.get("design_generation_flag", "")))
    bs = pc.get("brand_spelling_lock") or {}
    if bs:
        bad = ", ".join(bs.get("forbidden_misspellings", []))
        L.append(f"Brand spelling: {bs.get('letter_by_letter', '')}; never {bad}. Render the printed words exactly as in {prod_ref}, never respelled.")
    if full and pc.get("reference_image_product", {}).get("strict_lock"):
        L.append("Identity lock: " + _sent(pc["reference_image_product"]["strict_lock"]))
    if pc.get("front_panel_locked_elements"):
        L.append("Front panel, exactly as printed: " + "; ".join(pc["front_panel_locked_elements"]) + ".")
    if full and pc.get("side_panel_locked_elements"):
        L.append("Side panels: " + "; ".join(pc["side_panel_locked_elements"]) + ".")
    if pc.get("top_surface_lock"):
        L.append("Top: " + _sent(pc["top_surface_lock"]))
    if full and pc.get("packing_standard_locked"):
        L.append("Packing: " + _sent(pc["packing_standard_locked"]))
    if sc.get("core_rule"):
        L.append("Scale lock: " + _sent(sc["core_rule"]))
    if sc.get("count_lock"):
        L.append("Count: " + _sent(sc["count_lock"]))
    dims = sc.get("dimensions_by_hand") or {}
    if dims:
        unit = dims.get("unit_T", "")
        parts = [f"{k.replace('_', ' ')} {v}" for k, v in dims.items() if k != "unit_T"]
        L.append(f"Dimensions (T = {unit}): " + "; ".join(parts) + ".")
    anchors = sc.get("visual_anchors") or []
    if anchors:
        L.append("Size anchors: " + "; ".join(anchors if full else anchors[:3]) + ".")
    if sc.get("hand_in_frame_rule"):
        L.append(_sent(sc["hand_in_frame_rule"]))
    if sc.get("child_hand_note"):
        L.append(_sent(sc["child_hand_note"]))
    if full and sc.get("model_line"):
        L.append(_sent(sc["model_line"]))
    text = "\n".join(l.strip() for l in L if l.strip())
    text = re.sub(r"\s*\(10% smaller than v\d+\)", "", text)   # internal version note, not for the model
    return text.replace("scale_lock", "scale lock")

def build_final(prompt, neg, pc, preset, design_rows, size_row, mode, extra=None):
    """The one string the video model receives. Internal names (product_C, scale_lock) never leak into it."""
    if isinstance(design_rows, tuple) and len(design_rows) == 2 and all(isinstance(x, str) for x in design_rows):
        design_rows = [design_rows]  # pre-multi-ref callers passed one row
    prod_ref = design_rows[0][0] if design_rows else "the product image"
    size_ref = size_row[0] if size_row else "the size image"
    lock = render_lock(pc, design_rows, size_ref, mode)
    add = re.sub(r"Image \d+", prod_ref, str(preset.get("negative_prompt_addendum_product_C", "")).strip().rstrip("."))
    add = add.replace("scale_lock", "the scale lock in the PRODUCT LOCK")
    negative = neg.strip().rstrip(".") + (", " + add if add else "")
    if extra:  # case / loose-carton references: extra lock, and no negative that forbids what they show
        more_lock, more_neg, drop = extra_locks(extra)
        lock = lock.replace(" This is the only format that appears in the video.", "") + "\n\n" + more_lock
        kept = [x.strip() for x in negative.split(",") if x.strip().lower() not in drop]
        negative = ", ".join(kept + more_neg)
    body = prompt.strip()
    body = re.sub(r"\(see product_C\)", "(see the PRODUCT LOCK below)", body)
    body = re.sub(r"product_C scale_lock", "the scale lock in the PRODUCT LOCK below", body)
    body = body.replace("product_C", "the PRODUCT LOCK below").replace("scale_lock", "scale lock")
    body = re.sub(r"only from Image \d+", "from the design reference images", body, flags=re.I)
    return body + "\n\n" + lock + "\n\nNegative prompt: " + negative, lock, negative

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("md")
    ap.add_argument("--product", required=True, help="single | 4pack | 4pack-drink (presets of this skill) or a path to a preset .json")
    ap.add_argument("--background")
    ap.add_argument("--out")
    ap.add_argument("--limit", type=int, default=20000, help="max characters of the final string (--final) or of the JSON")
    ap.add_argument("--final", action="store_true", help="build the single prompt string for the video model")
    ap.add_argument("--lock", choices=["compact", "full"], default="compact", help="how much of the product lock goes into the final string")
    ap.add_argument("--final-out", help="also write the final string to this file (a path inside the scratch folder)")
    ap.add_argument("--duration", type=float, default=None, help="expected total seconds (checks the shot timeline)")
    ap.add_argument("--silent", action="store_true", help="music-only prompt: no dialogue, no VO, no SFX allowed")
    ap.add_argument("--faceless", action="store_true", help="'không lộ mặt': no face of anyone in any shot")
    a = ap.parse_args()

    md = open(a.md, encoding="utf-8").read()
    preset = json.load(open(resolve_preset(a.product), encoding="utf-8"))
    refs = [f"{n} — {f.strip()}: {r.strip()}" for n, f, r in
            re.findall(r"^\|\s*((?:Image|Video|Audio) \d+)\s*\|(.+?)\|(.+?)\|\s*$", md, re.M)]
    prompt = fenced(md, "PROMPT")
    neg = fenced(md, "NEGATIVE PROMPT")
    errors, warns = [], []
    if not prompt:
        errors.append("no '## PROMPT' fenced block found")
        prompt = ""
    if not neg:
        errors.append("no '## NEGATIVE PROMPT' fenced block found")
        neg = ""
    if not refs:
        warns.append("no references table rows found (| Image 1 | ... | ... |)")

    # Bind the product lock to runtime rows. The first design row is primary; all later
    # design rows remain supplementary views of the same product and stay in reference order.
    rows = re.findall(r"^\|\s*((?:Image|Video|Audio) \d+)\s*\|(.+?)\|(.+?)\|\s*$", md, re.M)
    extra = {}  # key -> Image names; these rows are never a 4-pack design view or the pack size reference
    for n, f, r in rows:
        if extra_key(f):
            extra.setdefault(extra_key(f), []).append(n)
    pack_rows = [x for x in rows if not extra_key(x[1])]
    if any(k.startswith("case_") for k in extra) and "case_front" not in extra:
        errors.append("case references need the fixed:case_front row: it is the only source of the case artwork")
    design_rows = [(n, f.strip()) for n, f, r in pack_rows
                   if re.search(r"design only|design reference", r, re.I) and re.search(r"4-pack|carton|product", r, re.I)]
    size_row = next(((n, f.strip()) for n, f, r in pack_rows if r.strip().lower().startswith("size reference")), None)
    pc = json.loads(json.dumps(preset["product_C"]))
    prod_row = design_rows[0] if design_rows else None
    if prod_row:
        rip = pc.get("reference_image_product", {})
        primary = f"{prod_row[0]} — {prod_row[1]}"
        extras = "; supplementary design views: " + ", ".join(n for n, _ in design_rows[1:]) if len(design_rows) > 1 else ""
        rip["source"] = f"{primary} (uploaded; primary product design){extras}"
        pc["reference_image_product"] = rip
        pc = json.loads(re.sub(r"Image \d+", prod_row[0], json.dumps(pc, ensure_ascii=False)))
    else:
        errors.append("references table has no product design row (role '... design only'); product_C cannot point at a real image")
    if size_row:
        pc["reference_image_scale"] = f"{size_row[0]} — {size_row[1]} (uploaded; real adult hand with the product: the size every shot keeps)"
    else:
        errors.append("references table has no 'size reference' row (hand + product); the scale lock has no image to follow")
    if "UPLOAD_REFERENCE_IMAGE" in json.dumps(pc) or "ref_fourpack_clean" in json.dumps(pc):
        errors.append("product_C still points at a placeholder image name")
    final = lock_txt = None
    if a.final:
        final, lock_txt, final_neg = build_final(prompt, neg, pc, preset, design_rows, size_row, a.lock, extra)
        s = final
        if a.final_out:
            if os.path.basename(a.final_out) != a.final_out:
                sys.exit("ERROR --final-out takes a bare file name (it is written next to the cwd / scratch folder)")
            refuse_skill_dir(a.final_out)
            open(a.final_out, "w", encoding="utf-8").write(final)
        data = {"product_C": lock_txt, "negative_prompt_addendum_product_C": "", "reference_upload_order": refs}
        label = "final prompt"
    else:
        data = {"product_C": pc,
                "negative_prompt_addendum_product_C": preset.get("negative_prompt_addendum_product_C", ""),
                "reference_upload_order": refs}
        if a.background:
            data["background_lock"] = json.load(open(a.background, encoding="utf-8"))
        data["creative_prompt"] = prompt
        data["negative_prompt"] = neg
        s = json.dumps(data, ensure_ascii=False, indent=2)
        json.loads(s)
        out = a.out or re.sub(r"\.md$", "", a.md) + ".json"
        refuse_skill_dir(out)
        open(out, "w", encoding="utf-8").write(s)
        label = "JSON"

    # 0. reference table: rows 1..K in order, no duplicate id, every image has a role in the prompt
    img_rows = [(int(re.search(r"\d+", n).group()), f.strip()) for n, f, r in rows if n.startswith("Image")]
    if img_rows:
        if [n for n, _ in img_rows] != list(range(1, len(img_rows) + 1)):
            errors.append(f"reference table rows must be Image 1..Image {len(img_rows)} in order, got {[n for n, _ in img_rows]}")
        ids = [f for _, f in img_rows]
        dup = sorted({i for i in ids if ids.count(i) > 1})
        if dup:
            errors.append(f"the same image id appears twice in the reference table: {dup}")
        used = [int(x) for x in re.findall(r"Image (\d+)", prompt)]
        if used and max(used) > len(img_rows):
            errors.append(f"the prompt mentions Image {max(used)} but the table has only {len(img_rows)} image row(s)")
        for n, _ in img_rows:
            if not re.search(rf"\bImage {n}\b", prompt):
                warns.append(f"Image {n} is in the reference table but the prompt never says what it is for (add a role sentence with 'Image {n}')")
        print("REFERENCE ORDER (pass referenceImageIds in exactly this order): " + " | ".join(f"Image {n} = {f}" for n, f in img_rows))

    # 1. size
    if len(s) > a.limit:
        errors.append(f"{label} is {len(s)} chars, over the {a.limit} limit by {len(s) - a.limit}")
    elif len(s) > a.limit - 150:
        warns.append(f"{label} is {len(s)} chars, within 150 of the limit; consider trimming for margin")

    # 2. language: Vietnamese only inside double quotes (packaging text, dialogue)
    locks = json.dumps({k: v for k, v in data.items() if k not in ("creative_prompt", "negative_prompt")}, ensure_ascii=False)
    if a.final:
        locks = lock_txt
    for name, txt in (("creative_prompt", prompt), ("negative_prompt", neg), ("locks", locks.replace('\\"', '"'))):
        bare = strip_quotes(txt) if name != "locks" else re.sub(r"'[^'\n]*'", "''", strip_quotes(txt))
        hits = sorted({w for w in re.findall(r"\S+", bare) if VN.search(w)})
        if hits:
            warns.append(f"{name}: Vietnamese outside quotes (should be English unless printed text/dialogue): {hits[:12]}")

    # 3. banned terms in the positive prompt (they prime the wrong format/count)
    low = prompt.lower()
    for t in preset.get("positive_prompt_banned_terms", []):
        if t.lower() == "case" and any(k.startswith("case_") for k in extra):
            continue  # the template really shows the shipping case
        if re.search(r"(?<![a-z])" + re.escape(t.lower()) + r"(?![a-z])", low):
            errors.append(f"creative_prompt contains banned term '{t}' (remove it; do not move it to negative_prompt either)")
        if re.search(r"(?<![a-z])" + re.escape(t.lower()) + r"(?![a-z])", locks.lower()):
            warns.append(f"locks (product_C / background_lock / refs) contain banned term '{t}'; reword it, the model reads the locks too")

    # 3b. the negative prompt must not NAME a wrong count: many video models read the negative text as content,
    #     so "a 3-pack, two packs, a single carton" plants exactly the wrong numbers. Describe the failure without a number.
    fmt = str(preset.get("format", "")).lower()
    ok_words = set(preset.get("count_words_ok") or (["one", "single"] if ("single" in fmt or "case" in fmt or "thùng" in fmt) else []))
    m_own = re.search(r"(\d+)-pack", fmt)  # the format's own count is fine ("a 4-pack size taken from a reference image")
    if m_own:
        ok_words |= {m_own.group(1) + "-pack", m_own.group(1) + "-packs"}
    neg_all = (neg + " " + str(preset.get("negative_prompt_addendum_product_C", ""))).lower()
    bad = re.findall(r"\b(?:one|two|three|five|six|seven|eight|single|double|pair|both|half|halves)\b|\b\d+[- ]?(?:packs?|cartons?|cases?)\b|\b\d+-carton\b", neg_all)
    bad = sorted({b for b in bad if b not in ok_words})
    if bad:
        errors.append("negative_prompt names wrong counts " + str(bad) + ": the model can read them as content and draw that number. "
                      "Say it without a number (e.g. 'a pack with missing cartons, a shorter pack, loose cartons, extra packs, extra fingers')")

    # 4. timeline
    shots = re.findall(r"(?:Shot|Beat) (\d+) \((\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)s\)", prompt)
    if shots:
        t = 0.0
        for n, st, en in shots:
            st, en = float(st), float(en)
            if abs(st - t) > 1e-6:
                errors.append(f"timeline gap/overlap before Shot {n}: expected start {t:g}s, got {st:g}s")
            t = en
        if a.duration and abs(t - a.duration) > 1e-6:
            errors.append(f"shots end at {t:g}s but expected duration is {a.duration:g}s")
        total = t
    else:
        warns.append("no 'Shot N (a–bs)' / 'Beat N (a–bs)' labels found; timeline not checked")
        total = a.duration or 0

    # 5. dialogue pace and digits (dialogue = quoted Vietnamese preceded by ':' attribution)
    lines = re.findall(r':\s*"([^"\n]+)"', prompt)
    dlg = [l for l in lines if VN.search(l) and len(l.split()) >= 4]
    syl = sum(len(l.split()) for l in dlg)
    if dlg and total:
        rate = syl / total
        msg = f"dialogue: {len(dlg)} lines, {syl} syllables over {total:g}s = {rate:.1f} syl/s"
        (warns if rate > 5.5 else []).append(msg + " (fast promo reads ~5; over 5.5 risks rushed or cut lines)")
        print("INFO", msg)
    for l in dlg:
        if re.search(r"\d", l):
            warns.append(f"digits in a spoken line, spell them out for the voice: \"{l[:60]}\"")

    # 5b. MUSIC-ONLY (--silent): nothing may be spoken and nothing but music may be heard
    if a.silent:
        if dlg:
            errors.append(f"silent: {len(dlg)} spoken line(s) left in the prompt (e.g. \"{dlg[0][:50]}\"); a music-only prompt has no dialogue")
        for need in ("No voice of any kind", "No sound effects", "Nobody's lips move"):
            if need.lower() not in low:
                errors.append(f"silent: creative_prompt lacks '{need}'")
        for w in ("talking", "lip-sync", "voice-over", "sound effect"):
            if w not in neg.lower():
                errors.append(f"silent: negative_prompt lacks '{w}'")

    # 5c'. Grow Gold Vani 180ml: any child is a kindergarten child
    if re.search(r"\b(child|kid|daughter|son)\b", low) and "kindergarten" not in low:
        errors.append("child: the prompt shows a child but never says 'kindergarten child' (Grow Gold Vani 180ml)")

    # 5d. FACELESS ('không lộ mặt'): no face of anyone, in any shot
    if a.faceless:
        if "no face is ever shown" not in low:
            errors.append("faceless: creative_prompt lacks 'No face is ever shown'")
        if "a visible face" not in neg.lower():
            errors.append("faceless: negative_prompt lacks 'a visible face'")
        FACE = re.compile(r"\b(smil\w*|grin\w*|laugh\w*|eyes|eye contact|gaze\w*|glanc\w*|expression|profile|"
                          r"(?:her|his|their|a|the child's|the mother's|the saleswoman's) faces?)\b")
        for i, st in enumerate([m.start() for m in re.finditer(r"(?:Shot|Beat) \d+ \(", prompt)]):
            seg = re.split(r"\n(?:Shot|Beat) ", prompt[st:], maxsplit=1)[0].split("\n\n", 1)[0]
            hit = FACE.search(seg.lower())
            if hit:
                errors.append(f"faceless: {seg[:12]}… mentions '{hit.group(0)}'; frame below the chin, from behind, or hands only")

    # 6. SCALE GUARD (top priority): every product shot carries a size anchor; nothing inflates size
    terms = preset.get("product_terms") or ["pack", "carton", "product"]
    prod_re = re.compile(r"(?<![a-z-])(" + "|".join(re.escape(t.lower()) for t in terms) + r")(?![a-z])")
    anchor_re = re.compile(r"\b(hand|hands|palm|fingertip|fingertips|fingers)\b")
    bag_re = re.compile(r"\bbag\b[^.]*\b(taller|well under|much taller)\b|\b(taller|well under)\b[^.]*\bbag\b")
    for t in ("Size, identical in every shot", "never grows"):
        if t.lower() not in low:
            errors.append(f"scale: creative_prompt lacks the size block phrase '{t}'")
    inflate = ["giant", "huge", "oversized", "macro", "extreme close-up", "extreme close up", "fills the frame",
               "filling the frame", "fills the whole frame", "near the lens", "close to the lens", "right in front of the lens",
               "into the lens", "toward the lens"]
    for w in inflate:
        for m in re.finditer(re.escape(w), low):
            ctx = low[max(0, m.start() - 60):m.end()]
            if w in ("into the lens", "toward the lens") and (not prod_re.search(ctx) or
                    re.search(r"(look|looks|looking|smil\w*|gaze\w*|glanc\w*|eyes|up)\W{1,3}(\w+\W+){0,2}$", low[max(0, m.start() - 30):m.start()])):
                continue  # a person looking into the lens is fine; a product pushed at the lens is not
            errors.append(f"scale: size-inflating wording '{w}' in creative_prompt (perspective or framing makes the product read bigger)")
            break
    starts = [m.start() for m in re.finditer(r"(?:Shot|Beat) \d+ \(", prompt)]
    tail = min([i for i in (prompt.find("\nLook:"), prompt.find("\nMusic:")) if i > 0] or [len(prompt)])
    for i, st in enumerate(starts):
        en = starts[i + 1] if i + 1 < len(starts) else tail
        seg = prompt[st:en].lower()
        label = prompt[st:prompt.find(")", st) + 1]
        if not prod_re.search(seg):
            continue
        if not anchor_re.search(seg) and not bag_re.search(seg):
            errors.append(f"scale: {label} shows the product with no size anchor (a whole adult hand under/beside it, or a bag much taller than it)")
        if "whole" not in seg:
            warns.append(f"scale: {label} shows the product but never says it stays whole in frame")
        if not re.search(r"as long as|as tall as|as wide as|longer than|taller than|covering nearly|covers nearly|well under|much taller", seg):
            warns.append(f"scale: {label} has an anchor but no explicit comparison (e.g. 'about as long as her hand')")

    if a.final:
        print(f"FINAL PROMPT: {len(s)} chars (limit {a.limit}); creative {len(prompt)} + lock {len(lock_txt)} + negative {len(final_neg)}; {len(shots)} shots")
    else:
        print(f"{out}: {len(s)} chars (limit {a.limit}); creative_prompt {len(prompt)} chars; {len(shots)} shots")
    for w in warns:
        print("WARN ", w)
    for e in errors:
        print("ERROR", e)
    if not errors:
        print("OK: all hard checks passed")
        if a.final:
            print("===== BEGIN FINAL PROMPT (pass exactly this text as `prompt`) =====")
            print(final)
            print("===== END FINAL PROMPT =====")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
