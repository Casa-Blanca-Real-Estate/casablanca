"""Neighborhood names: one canonical name per neighborhood, every known spelling as an alias.

    from normalize import resolve
    resolve("UPPER East Side")   -> {"kind": "neighborhood", "name": "Upper East Side", ...}
    resolve("Lenox Hill")        -> {"kind": "neighborhood", "name": "Upper East Side", ...}  (StreetEasy sub-neighborhood)
    resolve("Brooklyn")          -> {"kind": "borough", "name": "Brooklyn"}  (a whole borough, not a neighborhood)
    resolve("Tribeca.")          -> {"kind": "neighborhood", "name": "Tribeca", ...}
    resolve("Is the owner open") -> None  (not a neighborhood; log it, don't guess)

CLI: python3 -I normalize.py "name" ["name" ...]
"""
import json, os, re, sys

_HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(_HERE, "neighborhoods.json")) as f:
    DATA = json.load(f)

BOROUGHS = {"manhattan": "Manhattan", "newyork": "Manhattan", "brooklyn": "Brooklyn", "queens": "Queens",
            "bronx": "Bronx", "thebronx": "Bronx", "statenisland": "Staten Island"}


def key(s):
    """Spelling-insensitive key: case, punctuation, spaces, hyphens and a trailing '.'+junk don't matter."""
    s = str(s).strip().lower()
    s = re.sub(r"\.\s.*$", "", s)          # "Kips Bay. Sending out another message to" -> "kips bay"
    s = s.replace("&", "and").replace("-", " ")
    s = re.sub(r"\bon\b", " ", s)       # "Hastings On Hudson" == "Hastings-on-Hudson"
    s = re.sub(r"\bst\b\.?", "street", s)
    return re.sub(r"[^a-z0-9]", "", s)


_INDEX = {}
for n in DATA["neighborhoods"]:
    for spelling in [n["name"], *n.get("aliases", [])]:
        _INDEX.setdefault(key(spelling), n)


def resolve(name):
    if name is None or not str(name).strip():
        return None
    k = key(name)
    if k in _INDEX:
        n = _INDEX[k]
        return {"kind": "neighborhood", **n}
    if k in BOROUGHS:
        return {"kind": "borough", "name": BOROUGHS[k]}
    return None


def canonical(name):
    r = resolve(name)
    return r["name"] if r and r["kind"] == "neighborhood" else None


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        print(f"{arg!r} -> {resolve(arg)}")
