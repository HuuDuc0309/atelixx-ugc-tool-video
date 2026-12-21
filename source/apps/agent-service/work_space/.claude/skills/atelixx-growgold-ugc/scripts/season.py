#!/usr/bin/env python3
"""Which seasonal hooks fit today? Reads assets/seasonal_calendar.json.

Usage:
  python3 season.py [--date YYYY-MM-DD]      # default: today on this machine
Prints ACTIVE events (use as a current hook), UPCOMING (within 21 days, ok as "sắp …"),
and OUT events (only as a past reference, e.g. "hồi khai giảng…").
Also importable: status(date) -> {"active": [...], "upcoming": [...], "out": [...]}, each item an event dict.
"""
import argparse, datetime as dt, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
CAL = json.load(open(os.path.join(HERE, "..", "assets", "seasonal_calendar.json"), encoding="utf-8"))
UPCOMING_DAYS = 21


def _md(year, mmdd):
    m, d = (int(x) for x in mmdd.split("-"))
    return dt.date(year, m, d)


def _windows(ev, year):
    """Yield (start, end) date windows near the given year."""
    if "lunar_by_year" in ev:
        before, after = ev.get("window_days", [21, 0])
        for y in (year - 1, year, year + 1):
            if str(y) in ev["lunar_by_year"]:
                day = _md(y, ev["lunar_by_year"][str(y)])
                yield day - dt.timedelta(days=before), day + dt.timedelta(days=after)
    else:
        s, e = ev["window"]
        for y in (year - 1, year, year + 1):
            start, end = _md(y, s), _md(y, e)
            if end < start:
                end = _md(y + 1, e)
            yield start, end


def status(date=None):
    date = date or dt.date.today()
    res = {"date": date, "active": [], "upcoming": [], "out": []}
    events = list(CAL["events"])
    nd = CAL["ngay_doi"]
    events.append(dict(nd, id="ngay_doi", window=[f"{date.month:02d}-01", f"{date.month:02d}-{min(date.month, 28):02d}"]))
    for ev in events:
        wins = list(_windows(ev, date.year))
        if any(s <= date <= e for s, e in wins):
            res["active"].append(ev)
        elif any(date < s <= date + dt.timedelta(days=UPCOMING_DAYS) for s, e in wins):
            res["upcoming"].append(ev)
        else:
            res["out"].append(ev)
    # a word shared with an active event (e.g. "giao mùa") is never "out"
    live = {w for ev in res["active"] + res["upcoming"] for w in ev["words"]}
    for ev in res["out"]:
        ev["words_out"] = [w for w in ev["words"] if w not in live]
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    a = ap.parse_args()
    d = dt.date.fromisoformat(a.date) if a.date else dt.date.today()
    s = status(d)
    print(f"HÔM NAY {d.isoformat()}")
    print("\nĐANG DIỄN RA (dùng làm hook hiện tại):")
    for ev in s["active"]:
        print(f"  - {ev['name']}: " + " / ".join(f'"{l}"' for l in ev["context_lines"]))
    print("\nSẮP TỚI (≤ 21 ngày, dùng dạng 'sắp …'):")
    for ev in s["upcoming"] or [{"name": "(không có)", "context_lines": []}]:
        print(f"  - {ev['name']}" + (": " + " / ".join(f'"{l}"' for l in ev["context_lines"]) if ev["context_lines"] else ""))
    print("\nNGOÀI MÙA (chỉ được nhắc như chuyện đã qua):")
    print("  " + " · ".join(ev["name"] for ev in s["out"]))
    print("\nLuôn dùng được: " + " · ".join(CAL["always_ok"]))


if __name__ == "__main__":
    main()
