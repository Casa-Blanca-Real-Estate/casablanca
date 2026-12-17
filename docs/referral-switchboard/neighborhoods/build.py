import sys, json, re, pandas as pd
snap, ratios, out = sys.argv[1], sys.argv[2], sys.argv[3]
a = pd.read_pickle(snap); r = pd.read_excel(ratios)
def k(s):
    s = str(s).lower().replace("&", "and").replace("-", " ")
    s = re.sub(r"\bon\b", " ", s)
    return re.sub(r"[^a-z0-9]", "", s)
FULL = "Financial District,Tribeca,Soho,Gramercy Park,Chelsea,Greenwich Village,Upper West Side,Upper East Side,West Village,Flatiron,Nolita".split(",")
EXP = ("Roosevelt Island,Civic Center,Stuyvesant Town/Pcv,Little Italy,Lower East Side,Chinatown,Battery Park City,East Village,Midtown,"
       "Central Park South,Midtown South,Midtown East,Midtown West,Morningside Heights,Hamilton Heights,West Harlem,Central Harlem,"
       "Greenpoint,Williamsburg,Downtown Brooklyn,Fort Greene,Brooklyn Heights,Boerum Hill,Dumbo,Bedford-Stuyvesant,Bushwick,Red Hook,"
       "Park Slope,Gowanus,Carroll Gardens,Cobble Hill,Windsor Terrace,Prospect Heights,Columbia St Waterfront District,Clinton Hill,"
       "Greenwood,Long Island City").split(",")
tier = {k(n): "full" for n in FULL} | {k(n): "expanded" for n in EXP}
WESTCHESTER = {"Ardsley","Armonk","Bedford","Bronxville","Croton On Hudson","Dobbs Ferry","Hastings On Hudson","Irvington","Mamaroneck",
               "Mount Vernon","New Rochelle","Pelham","Purchase","Rye","Scarsdale","Tarrytown","Yonkers"}
names = {}  # key -> record
def add(name, borough=None):
    kk = k(name)
    if kk not in names:
        names[kk] = {"name": name, "borough": borough, "streeteasy_tier": None, "ratio_derek": None, "aliases": set()}
    elif borough and not names[kk]["borough"]:
        names[kk]["borough"] = borough
    return names[kk]
# 1. InCasa's own canonical names (Neighborhood|ParentOrSelf)
for n in sorted(set(a["Neighborhood|ParentOrSelf"].dropna().str.strip())):
    add(n, "Westchester" if n in WESTCHESTER else None)
# 2. Derek's sheet: parents (with borough + ratio) and sub-neighborhoods as aliases
for _, row in r.iterrows():
    parent = str(row["Neighborhood"]).strip()
    if parent.isupper(): parent = parent.title()
    rec = add(parent, str(row["Borough"]).strip().title())
    if rec["name"] != parent: rec["aliases"].add(parent)
    if pd.notna(row["Ratio"]): rec["ratio_derek"] = int(row["Ratio"])
    sub = row["Sub Neighborhood"]
    if isinstance(sub, str) and sub.strip(): rec["aliases"].add(sub.strip())
# 3. Spellings seen in the snapshot history, mapped by InCasa or by hand
for _, row in a[["Neighborhood","Neighborhood|ParentOrSelf"]].dropna().drop_duplicates().iterrows():
    if row.Neighborhood.strip() != row["Neighborhood|ParentOrSelf"].strip():
        names[k(row["Neighborhood|ParentOrSelf"])]["aliases"].add(row.Neighborhood.strip())
HAND = {"Bedford-Stuyvesant": ["Bed-Stuy","Bed Stuy","BedStuy"], "Greenpoint": ["GREENPOINT"], "Tribeca": ["TriBeCa","Tribeca."],
        "Midtown East": ["Kips Bay","Murray Hill","Turtle Bay","Sutton Place","Beekman"], "Dumbo": ["DUMBO","Vinegar Hill"],
        "Soho": ["SoHo","Hudson Square"], "Hastings On Hudson": ["Hastings-on-Hudson"], "Croton On Hudson": ["Croton-on-Hudson"],
        "Stuyvesant Town/Pcv": ["Stuyvesant Town/PCV","Stuy Town","Peter Cooper Village"], "Co-Op City": ["Co-op City"],
        "Upper East Side": ["UES","Lenox Hill","Yorkville","Carnegie Hill","Upper Carnegie Hill"],
        "Upper West Side": ["UWS","Lincoln Square","Manhattan Valley"], "Financial District": ["FiDi","Fulton/Seaport"],
        "Greenwich Village": ["Noho"], "Flatiron": ["NoMad"], "Midtown West": ["Hell's Kitchen","Hudson Yards"],
        "Chelsea": ["West Chelsea"], "Lower East Side": ["LES","Two Bridges"], "Long Island City": ["LIC","Hunters Point"]}
for canon, al in HAND.items():
    names[k(canon)]["aliases"].update(al)
names.pop(k("City"), None)  # the sheet's second header row
fr = names.pop(k("Far Rockaway"), None)  # Derek lists it under Rockaway All
names[k("Rockaway All")]["aliases"].update(["Far Rockaway"] + list(fr["aliases"] if fr else []))
for rec in names.values():
    rec["streeteasy_tier"] = tier.get(k(rec["name"]), "initial" if rec["borough"] not in (None, "Westchester") else None)
    rec["aliases"] = sorted(a for a in rec["aliases"] if k(a) != k(rec["name"]))
out_data = {"_about": "Canonical neighborhoods (InCasa's names) with every known spelling as an alias. Built 2026-12-15 from "
            "InCasa's NBHD Summary history, Derek's NBHD ratios.xlsx and StreetEasy's Launch access-tier lists. "
            "streeteasy_tier: the lowest Launch tier that opens it (null outside StreetEasy's NYC lists). "
            "ratio_derek: Derek's ratio (referral accounts per active agent), Dec 14. Resolve names with normalize.py.",
            "neighborhoods": sorted(names.values(), key=lambda x: x["name"])}
json.dump(out_data, open(out, "w"), indent=1)
print(len(names), "neighborhoods")
