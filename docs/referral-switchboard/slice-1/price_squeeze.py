"""The price squeeze, per neighborhood: under-$500K leads against the agents who can take them.

    python3 -I price_squeeze.py REFERRAL_LEADS.xlsx SUMMARIES.xlsx OUT_DIR

Inputs (not committed): David's "Referral leads list last 12 mts.xlsx" and "Neighborhood Summary last 12mts.xlsx".
Output (neighborhood totals only): OUT_DIR/price-squeeze-by-neighborhood.csv

Categories (Derek, 2026-12-14): A01 $0–499,999 (up to $850K when nobody else is free), A02 to $1.2M, A03 to $3M,
A04 $500K and up. So an under-$500K lead can go to A01, A02 or A03, never A04.
Caveat (David, 2026-12-16): the summaries carry each agent's category as it is *now*, not as it was then.

Per neighborhood, over the year:
  avg_agents_on                  average agents with leads on, per summary
  avg_under500_capable_on        of those, A01–A03
  pct_summaries_no_capable       share of summaries with agents on but none A01–A03 (every cheap lead goes nowhere,
                                 or to someone outside the neighborhood)
  under500_leads_wk              referral leads under $500K a week (StreetEasy, not spam)
  under500_per_capable_agent_wk  under500_leads_wk / avg_under500_capable_on: the load on whoever can take them
  over500_per_agent_wk           the rest, over all agents on, for comparison
"""
import os, re, sys
import pandas as pd
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "neighborhoods"))
from normalize import canonical, resolve  # noqa: E402

CAPABLE = {"A01", "A02", "A03"}


def first_nbhd(s):
    if not isinstance(s, str):
        return None
    for p in re.split(r"[,\n\r]+", s):
        c = canonical(p)
        if c:
            return c
    return None


def cats(names):
    if not isinstance(names, str):
        return []
    return [m.group(1) for line in names.splitlines() for m in [re.search(r"\b(A0[1-4])\s*$", line.strip())] if m]


def main(leads_path, summ_path, out):
    os.makedirs(out, exist_ok=True)
    leads = pd.read_excel(leads_path) if leads_path.endswith("xlsx") else pd.read_pickle(leads_path)
    summ = pd.read_excel(summ_path) if summ_path.endswith("xlsx") else pd.read_pickle(summ_path)
    t = "a_GroupTimeStamp"

    summ["nb"] = summ.Neighborhood.map(canonical)
    c = summ.NamesList_Agents.map(cats)
    summ["on"] = c.map(len)
    summ["capable"] = c.map(lambda x: sum(1 for k in x if k in CAPABLE))
    per = summ.groupby([t, "nb"])[["on", "capable"]].sum().reset_index()
    nb = per.groupby("nb").agg(avg_agents_on=("on", "mean"), avg_under500_capable_on=("capable", "mean"))
    with_agents = per[per.on > 0]
    nb["pct_summaries_no_capable"] = (with_agents.assign(z=with_agents.capable == 0).groupby("nb").z.mean() * 100)

    leads = leads[(leads.ReferredBy == "Street Easy") & (leads.Role != "Spam")].copy()
    leads["nb"] = leads.Neighborhoods_List.map(first_nbhd)
    weeks = leads.Record_CreatedTimestamp.dt.to_period("W").nunique()
    under = leads.PriceRange_To < 500000
    nb["under500_leads_wk"] = leads[under].groupby("nb").size() / weeks
    nb["over500_leads_wk"] = leads[~under & leads.PriceRange_To.notna()].groupby("nb").size() / weeks
    nb["under500_share"] = nb.under500_leads_wk / (nb.under500_leads_wk + nb.over500_leads_wk)
    nb["under500_per_capable_agent_wk"] = nb.under500_leads_wk / nb.avg_under500_capable_on.replace(0, np.nan)
    nb["over500_per_agent_wk"] = nb.over500_leads_wk / nb.avg_agents_on.replace(0, np.nan)
    nb["tier"] = [(resolve(i) or {}).get("streeteasy_tier") for i in nb.index]
    nb["ratio_derek"] = [(resolve(i) or {}).get("ratio_derek") for i in nb.index]
    nb = nb[nb.under500_leads_wk.fillna(0) + nb.avg_agents_on > 0].fillna({"under500_leads_wk": 0, "over500_leads_wk": 0})
    nb = nb.sort_values("under500_leads_wk", ascending=False).round(2)
    nb.to_csv(os.path.join(out, "price-squeeze-by-neighborhood.csv"))
    print(nb.head(30).to_string())


if __name__ == "__main__":
    main(*sys.argv[1:4])
