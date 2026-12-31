"""Spoken lines of assets/pools.json: a line is a plain string, or a dict with conditions (pools.json > _luat_cau).

Shared by compose.py (which enforces the conditions) and check_script.py (approved copy, conditions after a rewrite).
"""


def parse(pools):
    """Replace every dict line with its text, in place. Returns {text as written in pools.json: its rule dict}."""
    rules = {}
    for group in ("lines", "lines_fill"):
        for value in pools.get(group, {}).values():
            if isinstance(value, list):
                for i, x in enumerate(value):
                    if isinstance(x, dict):
                        rules[x["text"]] = x
                        value[i] = x["text"]
    return rules
