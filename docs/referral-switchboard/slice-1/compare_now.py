"""Derek's actual ratio, today: Launch referral accounts on vs active agents on, per neighborhood.

    python3 -I compare_now.py NEIGHBORHOODS.json SUMMARIES.xlsx OUT_DIR [LEAD_FLOW.csv]

Inputs:
  NEIGHBORHOODS.json  GET /admin/neighborhoods on the lead service (latest read per account)
  SUMMARIES.xlsx      a neighborhood-summary export; the latest summary in it gives agents on
  LEAD_FLOW.csv       optional: data/referral-leads-by-neighborhood.csv, for leads per agent per week
Output (neighborhood totals only): OUT_DIR/ratio-now-by-neighborhood.csv

An account counts as Launch-on in a neighborhood when the neighborhood is ticked in its Launch dialog, its Launch
card is opted in, and the account isn't paused ("Pause all leads" showing means it's live). Reads that aren't
`complete` are counted but listed.
"""
import json, os, re, sys
import pandas as pd
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "neighborhoods"))
from normalize import canonical, resolve  # noqa: E402


def nb_of(entry):
    return canonical(re.split(r"\s*[›>]\s*", entry)[-1])


def main(nb_path, summ_path, out, flow_path=None):
    os.makedirs(out, exist_ok=True)
    d = json.load(open(nb_path))
    accts = d["accounts"]
    rows, incomplete, unresolved = [], [], set()
    for a in accts:
        if not a.get("complete"):
            incomplete.append(a.get("agent"))
        live = str(a.get("pauseButton", "")).lower().startswith("pause")
        opted = (a.get("optedIn") or {})
        for prog in ("launch", "likeListings", "townhouse"):
            for e in a.get(prog) or []:
                n = nb_of(e)
                if not n:
                    unresolved.add(e); continue
                rows.append({"nb": n, "prog": prog, "agent": a["agent"],
                             "on": bool(opted.get(prog, True)) and live})
    r = pd.DataFrame(rows)
    on = r[r.on]
    g = on.pivot_table(index="nb", columns="prog", values="agent", aggfunc="nunique").fillna(0)
    for c in ("launch", "likeListings", "townhouse"):
        if c not in g:
            g[c] = 0
    g = g.rename(columns={"launch": "launch_accounts_on", "likeListings": "like_listings_accounts_on",
                          "townhouse": "townhouse_accounts_on"})

    summ = pd.read_excel(summ_path) if summ_path.endswith("xlsx") else pd.read_pickle(summ_path)
    t = "a_GroupTimeStamp"
    last = summ[summ[t] == summ[t].max()].copy()
    last["nb"] = last.Neighborhood.map(canonical)
    agents = last.groupby("nb").Qty_Agents_c.sum()
    g = g.join(agents.rename("agents_on"), how="outer").fillna(0)
    g["ratio_actual"] = g.launch_accounts_on / g.agents_on.replace(0, np.nan)
    g["ratio_derek"] = [(resolve(i) or {}).get("ratio_derek") for i in g.index]
    g["tier"] = [(resolve(i) or {}).get("streeteasy_tier") for i in g.index]
    g["accounts_by_derek_ratio"] = g.agents_on * g.ratio_derek
    if flow_path:
        f = pd.read_csv(flow_path, index_col=0)
        g = g.join(f[["leads_per_agent_wk"]], how="left")
    g = g[(g.launch_accounts_on > 0) | (g.agents_on > 0)]
    g = g.sort_values(["agents_on", "launch_accounts_on"], ascending=False).round(2)
    g.to_csv(os.path.join(out, "ratio-now-by-neighborhood.csv"))
    print(f"accounts read: {len(accts)}; incomplete: {len(incomplete)}; summary used: {summ[t].max()}")
    print(f"accounts live with Launch on somewhere: {on[on.prog == 'launch'].agent.nunique()}")
    if unresolved:
        print("unresolved neighborhood names:", sorted(unresolved))
    print(g.to_string())


if __name__ == "__main__":
    main(*sys.argv[1:5])
