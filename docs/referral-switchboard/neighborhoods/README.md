# Neighborhood names: one name each, every spelling an alias

InCasa's neighborhoods come in irregular spellings, typed by agents or carried over from StreetEasy:
- "UPPER East Side", "Bed-Stuy", "DUMBO", "Tribeca.", "GREENPOINT " and "Kips Bay. Sending Out Another Message To";
- StreetEasy's sub-neighborhoods, such as "Lenox Hill" and "Hudson Square".

Unmapped, they silently ask for zero referral accounts. So we resolve every name on our side instead of waiting on
InCasa.

- **`neighborhoods.json`:** 199 canonical neighborhoods, using InCasa's own names (its *Neighborhood|ParentOrSelf*).
  Each one has:
  - `borough`;
  - `streeteasy_tier`: the lowest Launch tier that opens it, from StreetEasy's public lists. `null` for
    Westchester.
  - `ratio_derek`: Derek's Dec 14 ratio. `null` for Westchester.
  - `aliases`: 139 in all.
- **`normalize.py`:** `resolve(name)` returns the neighborhood, or `{"kind": "borough"}` for a whole borough
  ("Brooklyn", "Manhattan", "New York"), or `None` for text that isn't a neighborhood. Never guess on `None`; log it.
  - Matching ignores case, punctuation, spaces, hyphens, the word "on" ("Hastings-on-Hudson" matches "Hastings On
    Hudson") and anything after a full stop.
  - CLI: `python3 -I normalize.py "Bed-Stuy"`.
- **`build.py`:** rebuilds the JSON from the snapshot export, Derek's ratio sheet and the tier lists in the script.
  The inputs aren't committed.

**Checked 2026-12-15:**
- **Snapshot history:** all 194 names resolve. 4 are whole boroughs ("Bronx", "Brooklyn", "Manhattan", "Queens").
- **David's 12-month lead log:** all 188 names resolve. One is a borough ("New York"), and two are message text
  pasted into the neighborhood field, which correctly come back `None`.
- **No alias points at two neighborhoods.**

**To add a spelling:** add it to `HAND` in `build.py` and rebuild, or add it straight to the JSON's `aliases`.

**Open:**
- **Whole-borough picks.** An agent who picks "Brooklyn" wants the whole borough, but the summary can't count that
  against any one neighborhood. For now `resolve` flags it as a borough. Whether to spread it over the borough's
  neighborhoods is a question for Derek.
- **Rockaway.** "Far Rockaway" is folded into InCasa's "Rockaway All".
