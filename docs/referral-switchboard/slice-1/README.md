# Slice 1: the ratio, first pass on David's export (2026-12-10)

**State: in progress, blocked on the enquiries export.** This export gives the demand side only. A ratio needs the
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

## What's still needed for the ratio

From David. These are unchanged from the 12-09 ask, minus the snapshot history, which this export covers:

1. **Enquiries, 6–12 months**, one row per lead, with:
   - date and time;
   - neighborhood;
   - price;
   - rent or sale;
   - **the referral account it came in through**;
   - **the campaign: Launch, Like Listings or Buildings**;
   - who it was offered to, and who accepted.
2. **Which referral accounts had which Launch neighborhoods, over time.** Possible sources:
   - InCasa's referral agents panel, if it keeps history;
   - an audit log;
   - or, failing both, Derek's twice-daily notes.
3. **Agents' categories** (A02, A04…) and what each takes. Tiers per referral account (Derek is sending these).

With (1) and (2), the ratio per neighborhood is roughly the target flow per agent ÷ the Launch yield per referral
account, capped where the under-$500K share is high and few agents can take those leads. The target flow per agent
is the open question for Erez and Derek. Until (2) exists, a rougher version uses (1) alone: leads per neighborhood
per week against average agents on, from this file. Derek's own ratios will be the check either way.

## Open questions this adds

- Why did agent slots drop from ~150 to ~90 in October 2026?
- Is a sweep of the unmapped spellings David's to do, or Derek's (they come from agents' contact cards)?
- The NBHD Summary's own ratio field: we still don't know where it's set. Moot if the service holds the ratios.

The questions from 12-09 (category meaning, tiers, mirror agents, balance/reconciled, super pause, the holiday
break, where this lives) are still open. Kimani is back on them Monday 12-14. Derek's Meet recording hasn't
come in yet.
