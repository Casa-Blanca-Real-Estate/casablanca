# Slice 1: the ratio, first pass on David's export (2026-12-10)

**State (2026-12-14): in progress, blocked on the enquiry log export.** This export gives the demand side only. A ratio needs the
supply side too: leads per neighborhood, and the referral account each came through.

## What David sent

One sheet, 129,305 rows: the whole NBHD Summary history, one row per neighborhood per snapshot. Kimani has the
`.xlsx`; it isn't committed (4.4 MB of raw data). Columns:

| Column | What it holds |
|---|---|
| `a__Serial` | The record's ref no |
| `a_GroupTimeStamp` | The snapshot it belongs to |
| `Neighborhood`, `Neighborhood\|ParentOrSelf` | The name as entered, and the neighborhood it maps to |
| `Qty_Agents` | Active agents with that neighborhood and leads on |
| `LeadRequestRatio` | Always 1, or empty when the name didn't map |
| `Qty_ReferralsToBeTurnedOn` | Qty × ratio |
| `Flag_Complete` and its timestamp | Ticked only Feb–Oct 2024 (see below) |
| `Flag_Update` | Only on the latest snapshot: the X isn't kept |

**Not in it:**
- enquiries;
- which referral accounts were on, at any point;
- agent categories;
- tiers.

Without the first two, no yield per referral account can be measured, so no ratio comes out of this file.

## What it does show

Numbers are from the last 12 months (Dec 2025 – Dec 2026, 402 snapshots), unless marked otherwise.
`analyze.py` makes the tables in `data/`.

1. **Coverage.** The export runs from 2024-02-09 to 2026-12-09 and holds 1,276 snapshots: about two per weekday
   (9am and 3–4pm), none at weekends.
2. **The switching load is high.** On average, **27.5 neighborhoods change agent count between one snapshot and the
   next.** The busiest Manhattan neighborhoods change about 20–25 times a month: Midtown East, UES, Flatiron, UWS,
   Greenwich Village and Gramercy. Every change is a set of StreetEasy edits for Derek today, and for the service in
   slice 2.
3. **57% of changes wait overnight or over a weekend.** The median gap between snapshots is 6h within a day, 18h
   overnight and 66h over a weekend. This is the real-time case in numbers: more than half the time, a pause sits
   unanswered for most of a day.
4. **Demand per neighborhood** is in `data/demand-by-neighborhood-12m.csv`. For each neighborhood it has:
   - agents now, and the average, minimum and maximum agents on;
   - the share of time with nobody on;
   - changes per month, and the share of changes that waited overnight.

   UES and Midtown East average about 7 agents and peak at 15–16. Most outer-borough neighborhoods average 1–2 and
   sit at zero 15–45% of the time.
5. **Agent slots are down.** Agent slots means agent × neighborhood with leads on. They ran 140–160 through most of
   2026 and peaked at 198 in September. Since October they've been 83–98; 98 at the last snapshot, across 40
   neighborhoods. Worth asking Derek whether that's seasonal, or a policy or roster change.
6. **Misspelled neighborhoods fall out silently.** When an agent's neighborhood doesn't map to a parent, the ratio is
   empty and *Referrals to turn on* is 0. Examples:
   - Bed-Stuy, Bronx and Brooklyn are still live on 2026-12-09;
   - older ones include "Tribeca." and "Kips Bay. Sending Out Another Message To".

   The volume is small (a fraction of an agent on average), but those agents' pauses never move a referral account.
   The list is in `data/unmapped-spellings.csv`. This is a fix for David.
7. **`Flag_Complete` was a done-tick, used only in 2024.** It was ticked on 7,856 rows across 257 snapshots between
   Feb and Oct 2024, at a median of 8 minutes after the snapshot. If Derek still ticked it, it would date each change.
   It doesn't help for 2025–26.

## The ratio, as a formula (2026-12-14)

Kimani's framing: **referral accounts (A) supply leads; active agents (B) demand them.** For each neighborhood:

- **B**: active agents with the neighborhood on and leads on. We have this, live and in the export.
- **T**: the leads per agent per week that count as "enough". A business decision for Erez and Derek, possibly by
  category.
- **Y**: Launch leads per week from one referral account with the neighborhood on. **The missing number.**
- **F**: leads that arrive anyway from Like Listings and Buildings. Derek leaves those on, so they're free supply.

> **Referral accounts to turn on = (B × T − F) ÷ Y.** The ratio per agent is roughly T ÷ Y.

The formula is then adjusted three ways:

- **Price cap.** P is the share of a neighborhood's leads under $500K. Cap the count so those leads don't swamp the
  few agents who can take them (Dena in Upper East Side, Midtown East and Chelsea).
- **Tier ceiling.** Only accounts whose tier opens the neighborhood count. A low-yield neighborhood stops at whatever
  that allows. With Derek's own numbers, Flatiron gets about 1 lead per 2 weeks with 15 accounts on, so Y ≈ 0.03 per
  account per week. Feeding 4 agents 1 lead a week each would take about 120 accounts.
- **Diminishing returns.** If StreetEasy splits a fixed pool across more accounts, Y falls as accounts are added.
  Lead counts compared across different numbers of accounts on will show whether it does.

**Why the campaign matters.** Launch is the only lever. Counting Like Listings and Buildings leads in Y overstates
what switching an account on adds. Those leads belong in F instead.

**Why the listing matters.** Rent-stabilized junk units (see the brief) can inflate a neighborhood's lead count many
times over. We need to filter them out.

## What's still needed

| # | What | Gives | From |
|---|---|---|---|
| 1 | **Enquiry log, 12 months.** One row per lead: date and time, neighborhood, price, rental or sale, listing (StreetEasy ID or address and unit), **referral account it came through**, **campaign (Launch, Like Listings or Buildings)**, offered to, accepted by (or nobody), marked spam | Y, F and P | David, with Erez (he's looking into FileMaker exports) |
| 2 | **Which referral accounts had which Launch neighborhoods, over time** | How many accounts were on when the leads came in: the bottom half of Y | David, if InCasa keeps it; else Derek's notes |
| 3 | **T**, and whether it differs by category | The target | Erez and Derek: a decision |
| 4 | **What A2, A3 and A4 can take, by price** | The price cap | Derek |
| 5 | **Derek's ratio estimates per neighborhood** | The check on the data | Derek (he offered on the call) |

Tiers are no longer on this list: the bot reads them from each account (see the brief).

**If (2) doesn't exist:** the bot can log each account's Launch neighborhoods every day from now on, read-only, using
the sign-ins Lead Accept already has. That logging costs Derek nothing. But Launch is all off over the holiday break,
so useful data only starts in January. For the past, Derek's notes are the better bet.

## The two emails (sent 2026-12-14 from creative@)

**1. To David, cc Erez: "Referral switchboard: enquiry log export".** It asks for:
- item 1, with the referral account, campaign and listing columns marked as the ones that matter most;
- item 2: does InCasa keep the *Referral agents* panel per snapshot? If so, export that table, and the *Qualified
  agents at time of snapshot* table with categories. If not, say so.

**2. To Derek, cc Erez: "Referral switchboard: a few answers from you".** It asks for:
- items 3–5;
- whether Derek still has his twice-daily notes, even rough ones going back a few months;
- and tells him no tiers are needed.

## Derek's answers (email, 2026-12-14)

1. **T, the leads per agent per week:** he'd rather talk it through on a call ("pretty nuanced"). Kimani and Erez are
   setting one up.
2. **Categories, by lead price:**

   | Category | Takes leads |
   |---|---|
   | A01 | $0–499,999. Up to $850K if no A02–A04 agent in that A01's neighborhood is available. Above that, the lead goes to an A02–A04 agent whatever their neighborhoods. |
   | A02 | $0–1,199,999 |
   | A03 | $0–2,999,999 |
   | A04 | $500K and up |

   So under-$500K leads can go to A01, A02 and A03 agents, but not A04. Derek has written a newer formula that David
   will build once Erez says go. Whether rentals differ wasn't answered.
3. **His ratios:** "NBHD ratios.xlsx" on Drive (file `1fCqZzUcZHEYPJiQMPY982YK2EtcYT8Ja`). It has one row per ZIP,
   neighborhood and sub-neighborhood, each with a ratio. `derek_ratios.py` collapses it to neighborhoods and applies
   it to the snapshots.
   - **7:** Soho, Tribeca.
   - **5:** Dumbo, Cobble Hill, Greenpoint, Central Park South, Midtown South.
   - **4:** Williamsburg, Carroll Gardens, Columbia St Waterfront, Flatiron, Chinatown, Nolita, Little Italy,
     Roosevelt Island.
   - **3:** Gowanus, Park Slope, Windsor Terrace, Boerum Hill, Prospect Heights, Kensington, Prospect Park South,
     Red Hook, Gramercy, Financial District, Civic Center, Stuy Town, West Village, Midtown, East Harlem, Battery
     Park City, Long Island City.
   - **2:** most of the rest of Brownstone Brooklyn and Manhattan below Inwood, plus Astoria.
   - **1:** Midtown East, Upper East Side, every other Queens neighborhood, the Bronx and Staten Island.
   - **Blank:** a few rows (LIC 11101, Elmhurst 11380, Far Rockaway).
4. **His notes:** he deletes them as he goes. So the account history can only come from InCasa (David), or from
   logging that starts once Launch is back on in January.

**The ratios applied:**

| Snapshot | Agent-neighborhoods with leads on | Account-neighborhoods to turn on (Derek's ratios) | Old 1:1 |
|---|---|---|---|
| Dec 9, 2:14pm | 98 in 40 neighborhoods | 289 | 98 |
| Dec 14, 9am | 58 in 33 neighborhoods | 153 | 58 |
| September average | 199 in 90 neighborhoods | 603 | 199 |

**What this shows:**
- **The totals are big.** On Dec 9, Soho alone would need 42 accounts (6 agents × 7) and Tribeca 35.
- **There's probably a hidden cap.** The totals likely exceed the number of referral accounts, and Derek said about
  10 neighborhoods on one account is a lot. So in practice the ratio is capped, either by how many accounts there are
  or by how many neighborhoods one account can carry. Ask him what the cap is.
- **The price cap is separate.** Upper East Side comes to 6 (6 agents × 1), but Derek keeps it at 2 because most
  of its agents are A04. The ratio sheet doesn't capture this; the category rule above has to.
- **No ratio below 1.** The sheet can't say "fewer accounts than agents". Forest Hills is 1, though Derek described
  turning on about one account there whatever the agent count. Ask whether some neighborhoods should be a fixed
  number instead of a ratio.

**For the call:**
- T, put plainly: "when is a neighborhood covered?"
- How many referral accounts exist, and the most neighborhoods one account should carry.
- Fixed counts versus ratios for busy neighborhoods.
- Whether rentals change the categories.
- When the new category formula goes live.

## David's enquiry export (2026-12-15), first pass

The export is "Leads list last 12 mts.xlsx", from David's email of Dec 15. It isn't committed. It has 9,025 leads,
Dec 15 2025 – Dec 15 2026, with these columns:
- date, created timestamp;
- neighborhoods (StreetEasy's sub-neighborhood names, sometimes several per lead);
- price from and to;
- role (spam is a role);
- most recent address;
- originator (the StreetEasy account the lead came through);
- referred by;
- assigned agent;
- status.

**Not in it:** the campaign (Launch, Like Listings or Buildings), rental or sale (role only shows *Renter*), and
the listing ID (the address is there instead). David asked what "campaign" means; Kimani answered that it's the
StreetEasy Experts campaign. Account history (item 2) is going to a call with David.

`leads.py` makes `data/leads-by-neighborhood.csv` and `data/leads-by-source-account.csv`. It counts StreetEasy leads
that aren't spam (8,024) and maps sub-neighborhoods to Derek's parents.

- **Volume:** about 150 StreetEasy leads a week. It peaked in January (≈900 a month) and has fallen to ≈520 in
  November.
- **Originators are never the assigned agent** (0%). So every originator is acting as a referral account. 89 of
  them produced leads in the year, 42–67 in any one month, each covering about 11 neighborhoods (median).
- **Leads per agent per week, by neighborhood** (leads a week ÷ average agents on). This is T as it actually
  happened:
  - **High:** Upper East Side 3.8 (27 leads a week), Astoria 4.2, Forest Hills 3.1, Upper West Side 2.7, Midtown
    East 2.6.
  - **Low:** Soho 0.24, Flatiron 0.29, Midtown 0.49, Lower East Side 0.53.
- **Derek's ratios follow it.** Where a neighborhood's lead flow per agent is low, his ratio is high: rank
  correlation −0.53 across 38 neighborhoods. The median leads per agent per week by ratio:
  - ratio 1: 2.55;
  - ratio 2: 1.02;
  - ratio 3: 0.87;
  - ratio 4: 0.57;
  - ratio 7: 0.24.

  So his "art" is roughly *more accounts where each agent gets fewer leads*. The data could set it, given T.
- **Under $500K:** 44% of all StreetEasy leads. Upper East Side 55%, Midtown East 57%, Midtown West 60%, and
  Queens 75% or more.
- **Unassigned:** 12% overall. Upper East Side 17%, Forest Hills 18%, Bushwick 21%.

## David's second export (2026-12-16): referral leads only, and a year of summaries

Two files, neither committed:

- **"Referral leads list last 12 mts.xlsx":** the same columns as before. It has 7,525 leads, all through the 70
  accounts InCasa treats as referral accounts. That's the list to use; the 89 "originators" in the first export
  included agents' own StreetEasy accounts. 7,080 are StreetEasy and not spam.
- **"Neighborhood Summary last 12mts.xlsx":** 400 summaries, Dec 16 2025 – Dec 16 2026, about 138 neighborhoods each.
  Per neighborhood: referral agents (count and names), qualified agents (count and names *with category*), and the
  three new segment counts, which are empty because they only start now.
  - **The referral-agent lists have no history.** All 17 neighborhoods with referral agents show the same list in
    every one of the 400 summaries. So it's today's panel stamped onto every row, not a record of what was on. This
    confirms InCasa never kept it, and the nightly summaries are the only way to build it from here on.
  - **The qualified-agent lists *are* history,** with names per summary. Their categories are each agent's
    *current* category, not the category at the time (David).

`data/referral-leads-by-neighborhood.csv` gives, per neighborhood:
- referral leads a week;
- average active agents;
- leads per agent per week;
- distinct referral accounts producing a lead per week;
- **leads per producing account per week**, a rough upper bound on yield: it only counts weeks where the account got
  at least one lead there;
- the share under $500K, the StreetEasy tier, and Derek's ratio.

Names are resolved with `neighborhoods/normalize.py`.

**What it shows:**
- **Yield sits in a narrow band, about 1.1–3.2 leads per producing account per week.**
  - Lowest in full-access Manhattan: Soho 1.2, Flatiron 1.1, Greenwich Village 1.4.
  - Highest in initial-access Queens: Forest Hills 3.2, Sunnyside 2.4, Woodside 2.3.
- **Lead flow per agent varies far more:** about 0.2 to 4 a week. That's why Derek turns on many more accounts in
  Soho and Flatiron.
- **Upper East Side:** about 22 referral leads a week from about 9 producing accounts. Midtown East: 16 from about 8.

**The ratio, roughly:** accounts to turn on ≈ agents × T ÷ yield. With yield about 1.2 in Soho, giving 4 agents 1 lead
a week each takes about 3 accounts *producing*. More need to be on, because quiet weeks aren't counted. The real
yield needs the Launch-only split: join the segment backfill (auto-accept thread) to these leads by originator,
address and created time.

## Ready for the backfill, and the price squeeze (2026-12-16)

### `match.py`: backfill → Launch yield → draft ratio (ready, waiting on the run)

```
python3 -I match.py SEGMENTS.csv "Referral leads list last 12 mts.xlsx" "Neighborhood Summary last 12mts.xlsx" OUT_DIR [--target-full=1 --target-other=2]
```

`SEGMENTS.csv` is the lead service's `GET /admin/segment-history/all.csv?since=2025-12-16`.

- **Matching leads to inquiries.** A lead matches an inquiry on the same account, at the same address (street and
  unit, normalised), within 2 days. Ties go to the nearest date.
- **Matching account names.** StreetEasy spells account names its own way, so each InCasa originator is matched to
  the account email its leads match most often. It needs at least 5 matches covering a fifth of its leads, and each
  email takes only one originator. This rule matters: the same listing gets inquiries through several accounts, so
  without it one account "owned" 11 originators.
- **What it writes:**
  - `launch-by-neighborhood.csv`, with, per neighborhood:
    - Launch leads, and the Launch share of matched leads;
    - producing accounts a week;
    - Launch yield per producing account-week;
    - agents on;
    - tier and Derek's ratio;
    - a draft ratio: target ÷ yield;
    - accounts to turn on: agents × ratio.
  - `match-report.txt`, for coverage.
- **Targets are placeholders:** 1 lead per agent per week in full-access neighborhoods, 2 elsewhere, until Erez and
  Derek set them.
- **Tested on the only account read so far** (Giambastiani, read before the service's fix for multi-inquiry
  connections): 87 of his 246 leads matched, split 63% Launch, 29% Like Listings, 8% Vertical Living. The rest should
  match after the re-run, which reads every inquiry per connection.

### `price_squeeze.py`: under-$500K leads against the agents who can take them (done)

Output: `data/price-squeeze-by-neighborhood.csv`, over the year of summaries and referral leads. A01–A03 take under
$500K; A04 doesn't. **Caveat:** categories are each agent's *current* one (David), so this is approximate.

- **The squeeze is real in Upper Manhattan, not just Upper East Side.** The share of summaries where agents were on
  but none could take an under-$500K lead:
  - Inwood: 77% of the time (89% of its leads are under $500K);
  - Washington Heights: 45%;
  - Hamilton Heights: 31%;
  - East Village: 26%; Soho: 23%; Clinton Hill and Bed-Stuy: about 21%.
- **Load on whoever can take them, per agent per week:**
  - Inwood: 4.5;
  - Upper East Side: 2.6 (12.8 under-$500K leads a week, about 4.9 A01–A03 agents on);
  - Washington Heights: 2.5; Midtown East: 2.1; Forest Hills: 2.0.

  Compare about 1.3 over-$500K leads per agent in Upper East Side.
- Upper East Side shows more capable agents than Derek's Dec 9 example (one A02). That's probably because of the
  current-category caveat, or A03s he wasn't counting. Worth checking with him before the cap is set.

How it feeds the ratio: cap the accounts in a neighborhood so that
(under-$500K share × accounts × yield) ÷ capable agents stays under their target.

## Derek's actual ratio, Dec 17 (`compare_now.py`)

`data/ratio-now-by-neighborhood.csv` compares two things per neighborhood:
- **Launch accounts live:** the account is opted in, not paused, and has the neighborhood ticked. From the Dec 17
  all-accounts read.
- **Agents on:** from the latest summary in David's export, Dec 16 at 9:26.

**The read finished at 20:23 UTC: 58 of 60 accounts.** Two had sign-in problems (y.domeneck, a.mora).
- 8 accounts had leads paused, so StreetEasy won't open their neighborhood dialogs. They count as not live here.
- Totals: 34 accounts live with Launch ticked somewhere. The numbers below are from the full read, and the picture
  didn't change from the partial one.

- **Where Derek turns on more, his sheet is about right, or he turns on even more:**

  | Neighborhood | Actual (accounts per agent) | Sheet |
  |---|---|---|
  | Flatiron | 7.5 (15 for 2) | 4 |
  | Central Park South | 6 (12 for 2) | 5 |
  | Midtown South | 5.5 (11 for 2) | 5 |
  | Midtown | 4 | 3 |
  | Financial District | 3.5 | 3 |
  | Williamsburg | 5 | 4 |
  | Battery Park City | 10 (for 1 agent) | 3 |

- **The price squeeze, live.** Upper East Side has 2 accounts for 4 agents (sheet 1); Midtown East has 1 for 4.
  Derek holds them low, as he described. Both have the most Like Listings accounts (22 and 18), so cheap and dear
  leads still arrive there that way.
- **Far below his sheet:** Soho has 1 for 3 (sheet 7), and Tribeca 1 for 2 (sheet 7). Both are full-access only.
  Still true after the full read, so it's Derek's choice, or few full-tier accounts are free. Ask him.
- **Accounts on, no agents on (Dec 16):**
  - Boerum Hill: 8 Launch accounts;
  - Bed-Stuy, Brooklyn Heights, Clinton Hill: 2 each;
  - Dumbo, Greenpoint, Fort Greene, Nolita: 1 each.

  Either agents paused between the two dates (the holidays), or these are leftovers sending leads to nobody.
- **Agents on, no Launch accounts seen:** Sunnyside, West Village, Forest Hills, Inwood, Washington Heights,
  Hamilton Heights, Lower East Side and others. West Village matches Derek switching it off over the
  rent-stabilized listing.

## Open questions this adds

- Why did agent slots drop from ~150 to ~90 in October 2026?
- Is a sweep of the unmapped spellings David's to do, or Derek's (they come from agents' contact cards)?
- The NBHD Summary's own ratio field: we still don't know where it's set. Moot if the service holds the ratios.
- Does an account's StreetEasy performance decile change its Y? Check once the decile is in the CRM.
