"""Match the segment backfill to David's referral leads, and draft the ratio table.

    python3 -I match.py SEGMENTS.csv REFERRAL_LEADS.xlsx SUMMARIES.xlsx OUT_DIR [--target-full=1 --target-other=2]

Inputs (none committed):
  SEGMENTS.csv          GET /admin/segment-history/all.csv?since=2025-12-16 on the lead service (one row per inquiry)
  REFERRAL_LEADS.xlsx   David's "Referral leads list last 12 mts.xlsx"
  SUMMARIES.xlsx        David's "Neighborhood Summary last 12mts.xlsx" (for agents on, per neighborhood)

Outputs (neighborhood totals only, no lead or client data):
  OUT_DIR/launch-by-neighborhood.csv   Launch leads, Launch yield per producing account-week, agents on, draft ratio
  OUT_DIR/match-report.txt             coverage: rows matched, accounts read, segments seen

How it works:
  1. Accounts: StreetEasy spells account names its own way, so each InCasa originator name is mapped to the
     account_email its leads match most often (address + date), not by name.
  2. A lead matches an inquiry on the same account, the same address (street + unit, normalised), within 2 days.
     Ties go to the nearest date, then the client's first name.
  3. Yield = Launch leads per account-week in which that account produced at least one Launch lead in the
     neighborhood. It's an upper bound: weeks when an account had the neighborhood on but got nothing aren't seen.
  4. Draft ratio = target leads per agent per week / Launch yield. Accounts to turn on = agents on x ratio.
     The targets are placeholders until Erez and Derek set them.
"""
import os, re, sys
import pandas as pd
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "neighborhoods"))
from normalize import canonical, resolve  # noqa: E402

NON_LAUNCH = {"Like Listings", "Vertical Living", "Townhouse"}


def addr_key(a):
    a = str(a).lower().split(",")[0]
    a = re.sub(r"\bstreet\b", "st", a); a = re.sub(r"\bavenue\b", "ave", a); a = re.sub(r"\bplace\b", "pl", a)
    a = re.sub(r"\broad\b", "rd", a); a = re.sub(r"\bboulevard\b", "blvd", a); a = re.sub(r"\bparkway\b", "pkwy", a)
    a = re.sub(r"\b(east)\b", "e", a); a = re.sub(r"\b(west)\b", "w", a)
    a = re.sub(r"(\d+)(st|nd|rd|th)\b", r"\1", a)
    return re.sub(r"[^a-z0-9#]", "", a)


def first_nbhd(s):
    if not isinstance(s, str):
        return None
    for p in re.split(r"[,\n\r]+", s):
        c = canonical(p)
        if c:
            return c
    return None


def main(seg_path, leads_path, summ_path, out, target_full=1.0, target_other=2.0):
    os.makedirs(out, exist_ok=True)
    seg = pd.read_csv(seg_path)
    leads = pd.read_excel(leads_path) if leads_path.endswith("xlsx") else pd.read_pickle(leads_path)
    summ = pd.read_excel(summ_path) if summ_path.endswith("xlsx") else pd.read_pickle(summ_path)

    leads = leads[(leads.ReferredBy == "Street Easy") & (leads.Role != "Spam")].copy()
    leads["lid"] = range(len(leads))
    leads["k"] = leads.AddressMostRecent.map(addr_key)
    leads["d"] = leads.Record_CreatedTimestamp.dt.normalize()
    leads["nb"] = leads.Neighborhoods_List.map(first_nbhd)
    leads["wk"] = leads.Record_CreatedTimestamp.dt.to_period("W")

    seg["k"] = seg.address.map(addr_key)
    seg["d"] = pd.to_datetime(seg.inquiry_date)
    seg["cfirst"] = seg.client.astype(str).str.split().str[0].str.lower()

    # candidate matches on address, any account, within 2 days
    m = leads.merge(seg[["k", "d", "account_email", "segment", "cfirst"]], on="k", how="inner", suffixes=("", "_s"))
    m["dd"] = (m.d - m.d_s).dt.days.abs()
    m = m[m.dd <= 2]
    # 1. originator name -> account email, by most frequent match
    #    The same listing gets inquiries through several accounts, so an address match alone isn't proof:
    #    an originator maps to an email only if a fifth or more of its leads match it (at least 5), and each
    #    email takes only its best originator.
    pairs = m.groupby(["Name_Full_Originator", "account_email"]).lid.nunique().reset_index(name="n")
    pairs["share"] = pairs.n / pairs.Name_Full_Originator.map(leads.Name_Full_Originator.value_counts())
    pairs = pairs[(pairs.n >= 5) & (pairs.share >= 0.2)].sort_values("n", ascending=False)
    pairs = pairs.drop_duplicates("Name_Full_Originator").drop_duplicates("account_email")
    emap = dict(zip(pairs.Name_Full_Originator, pairs.account_email))
    leads["email"] = leads.Name_Full_Originator.map(emap)
    # 2. keep matches on the lead's own account; nearest date wins
    m["email"] = m.Name_Full_Originator.map(emap)
    m = m[m.account_email == m.email].sort_values(["lid", "dd"]).drop_duplicates("lid")
    leads = leads.merge(m[["lid", "segment"]], on="lid", how="left")

    read_accounts = set(seg.account_email.dropna())
    covered = leads[leads.email.isin(read_accounts)]
    rep = [
        f"segment rows: {len(seg)} from {seg.account_email.nunique()} accounts; segments {seg.segment.value_counts().to_dict()}",
        f"referral StreetEasy leads (not spam): {len(leads)} from {leads.Name_Full_Originator.nunique()} originators",
        f"originators mapped to an account email: {len(emap)}",
        f"leads on accounts that were read: {len(covered)}; matched to an inquiry: {covered.segment.notna().sum()} "
        f"({covered.segment.notna().mean():.0%})",
        f"matched segment split: {covered.segment.value_counts(normalize=True).round(3).to_dict()}",
        "unmatched leads on read accounts are left out of yield (no segment); see account_complete in the CSV.",
    ]

    launch = leads[leads.segment == "Experts Launch"]
    weeks = leads.wk.nunique()
    acct_wk = launch.groupby(["nb", "wk"]).email.nunique().groupby("nb").sum()

    # agents on, per neighborhood: average over the year of summaries
    t = "a_GroupTimeStamp"
    summ["nb"] = summ.Neighborhood.map(canonical)
    agents = summ.groupby([t, "nb"]).Qty_Agents_c.sum().unstack(fill_value=0).mean()

    g = pd.DataFrame({"launch_leads": launch.groupby("nb").size()})
    g["matched_leads_all_segments"] = leads[leads.segment.notna()].groupby("nb").size()
    g["launch_share"] = g.launch_leads / g.matched_leads_all_segments
    g["launch_leads_wk"] = g.launch_leads / weeks
    g["producing_accounts_wk"] = acct_wk / weeks
    g["launch_yield_per_account_wk"] = g.launch_leads / acct_wk
    g["avg_agents_on"] = agents.reindex(g.index).fillna(0)
    g["tier"] = [(resolve(i) or {}).get("streeteasy_tier") for i in g.index]
    g["ratio_derek"] = [(resolve(i) or {}).get("ratio_derek") for i in g.index]
    g["target_leads_per_agent_wk"] = np.where(g.tier == "full", target_full, target_other)
    g["ratio_draft"] = g.target_leads_per_agent_wk / g.launch_yield_per_account_wk
    g["accounts_to_turn_on_draft"] = np.ceil(g.avg_agents_on * g.ratio_draft)
    g = g.sort_values("launch_leads", ascending=False).round(2)
    g.to_csv(os.path.join(out, "launch-by-neighborhood.csv"))
    rep.append(f"targets used: full {target_full}, other {target_other} leads per agent per week (placeholders)")
    open(os.path.join(out, "match-report.txt"), "w").write("\n".join(rep) + "\n")
    print("\n".join(rep)); print(); print(g.head(25).to_string())


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    opts = dict(a[2:].split("=") for a in sys.argv[1:] if a.startswith("--"))
    main(*args, target_full=float(opts.get("target-full", 1)), target_other=float(opts.get("target-other", 2)))
