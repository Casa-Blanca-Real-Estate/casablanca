# The referral switchboard: which referral accounts cover which neighborhoods

Opened 2026-12-09 from a call between Erez, Derek and Kimani, with David on for part of it. This is a new track, not
part of Lead Accept. It's the start of an operations backend: automation between InCasa (FileMaker) and StreetEasy.
Lead Accept may become one tool in that suite. It's not decided whether this becomes its own tool; Kimani leans that
way, since it tracks different things.

**Sources:**
- The Granola transcript, https://notes.granola.ai/t/1117d679-43f2-4d32-81df-f4eddde18348 ("Referral agent
  neighborhood automation and ratio strategy with Derek"). Its speaker labels are unreliable.
- **The Meet transcript and Gemini notes** ("Conference Room 1 - 2026/12/09 12:54 EST - Notes by Gemini", a Google
  Doc Kimani has): the whole 1h50 call, with real speaker names, including the first hour (HomeStory, tiers,
  rent-stabilized spam) that Granola missed. **The fullest account; prefer it.** The video itself isn't shared yet.
- The two screenshots in `screenshots/`.

**Latest (2026-12-14):** David's export is the snapshot history only (no enquiries). `slice-1/README.md` has the
first pass on it, the ratio set out as a formula, and exactly what's still needed. The full transcript settled
several questions (below, "Settled by the full transcript"). Two emails asking for the rest went out
2026-12-14 from creative@ (contents in `slice-1/README.md`). Erez's second export (Dec 14: the same summary table
for Jun–Dec, plus the *Referral agents* change column) added nothing new, so the enquiry log is what unblocks the
ratio. Derek answered the same day (categories by price, his ratio sheet, no notes kept); see
`slice-1/README.md`, "Derek's answers". A call with Derek, Erez and Kimani on the leads-per-agent target is being
set up.

**Latest (2026-12-15):** David sent the 12-month enquiry log (first pass in `slice-1/README.md`). On the call that
followed, the plan changed: the past can't separate Launch from other leads. So from now on every lead is tagged
(`AI_segment`, `AI_access_tier`), FileMaker sends Claude a nightly neighborhood summary, and Claude shadows Derek for
4–6 weeks before acting. Mirror accounts get their own pause/unpause signal. See `2026-12-15-call.md`.

## Where it stands for the break (2026-12-17, Kimani's last Casa day of the year)

**Done and live**
- **Every lead is tagged** with `AI_Segment` and `AI_AccessTier`, through the lead service's FileMaker push.
  - About 6 leads from Dec 15–17 reached FileMaker without a segment. Some Launch leads also had no tier, because the
    page was read too early. Both were fixed Dec 17 (se-autoaccept #89).
  - So **a blank tier isn't proof an account isn't in Launch** for leads before the fix.
- **The two FileMaker addresses are live** (`/filemaker/nbhd-summary`, `/filemaker/mirror-signal`).
  - Summaries are only stored.
  - The mirror pause is read-only (`settings.mirrorLive` off).
- **The neighborhood list** with aliases (`neighborhoods/`).
- **Built and waiting on data:** `slice-1/match.py` (backfill → Launch yield → draft ratio table) and
  `slice-1/price_squeeze.py`, whose results are already in `slice-1/data/`.
- **The neighborhood read** (se-autoaccept `b8b42c1`, Dec 17). It's read-only and never toggles anything:
  - `POST /admin/neighborhoods {"agent": email}` reads one account: its Launch neighborhoods across every borough
    tab, its Like Listings neighborhoods, its Vertical Living buildings on, whether it's paused, and its tier.
  - `GET /admin/neighborhoods[?agent=]` returns the latest saved reads.
  - `GET /admin/neighborhoods/changes?since=` returns what changed between reads. Ignore anything before
    2026-12-17T16:45Z.
  - `POST /admin/neighborhoods/all {"dryRun": true}` reads all 60 readable accounts, about 90 minutes, as job
    "neighborhoods-all", with the kill switch.

  It was checked on one account (Julie Hill: 7 Launch neighborhoods, 2 Like Listings, 2 buildings, matching her
  page). **Run on a schedule, its change log is the referral-account history InCasa never kept,** with or without
  David's summaries.
  - **First all-accounts capture: started Dec 17 (job f98f1035, version 8c4459b).**
  - Each read also records Townhouse coverage (a third program), each program's opt-in switch (separate from the
    ticked neighborhoods), and the buildings list.
  - **`complete`:** true only when every dialog, borough tab and count checked out.
  - **`GET /admin/neighborhoods/history?agent=&since=&until=`:** places any account's settings at a point in time,
    from Dec 17 on.
  - **No daily sweep** (Kimani, Dec 17: too much activity). Read an account only when there's a reason:
    - **a signal:** David's nightly summary shows a referral account added to or removed from a neighborhood;
    - **piggyback:** the service is already signed in for a lead and the last read is older than about 7 days;
    - **after its own switch:** read the account back to confirm;
    - **one full sweep the day Launch comes back on after the break.**

    After that, a periodic full sweep only as a safety net, and only if Kimani agrees. The learning comes from the
    summaries; the reads confirm them.
- **Seen but not touched:** the Launch neighborhood switch. Campaigns › Experts launch › "Manage neighborhoods" opens
  "Manage your Launch neighborhoods": tabs by borough (Manhattan 27 available, Brooklyn 46, Queens 54…), an "All …"
  checkbox per area, a checkbox per neighborhood, and **Done** to save. It was looked at read-only on one account;
  nothing was clicked. Like Listings has its own "Manage neighborhoods".

**Waiting**
- **David** (off from Dec 17 for the holidays):
  - the nightly summary to `/filemaker/nbhd-summary`;
  - the mirror-only switch and its signal.

  On Dec 17 David confirmed the nightly summary is on his list, **after the holidays**. He didn't mention the
  mirror-only switch, so treat it as not started. He did set up InCasaData access and the Like Listings
  write layouts, which is for claiming: `NEIGHBORHOODREFERRALAGENTS_API`, `NEIGHBORHOODSUMMARY_API`, `CONTACTS_API`.
  Turning Launch referral accounts on and off in InCasa later would need the same kind of layout for the *Referral
  agents* portal.
- **The segment backfill** over the break, on Kimani's go. It reads every inquiry per connection, saves after each
  account, has the kill switch, and is read-only.
- **The Launch break:** Derek turns Launch off for the holidays, so the 4–6 weeks of shadowing really start in
  January.

**In January, in order**
1. Run `slice-1/match.py` on the backfill. This gives Launch yield per neighborhood and a first draft ratio table.
2. **Erez and Derek set the target leads per agent per week** (placeholders: 1 in full-access neighborhoods, 2
   elsewhere). **Check the price squeeze with Derek:** the summaries carry *current* categories.
3. Once David's nightly summaries flow, the referral-account history builds up, and the shadowing starts.
4. **The lead service builds the switch:** first a read of each account's checked Launch neighborhoods, then tick,
   untick and Done. Behind a dry run and the kill switch, and acting only when the shadowing says so.
5. **Switch on mirror pauses** after David's first signals are checked.

## What Derek does by hand today

- **Two sets of accounts:**
  - **Active agents** turn their leads on or off in InCasa. Each has a list of neighborhoods they work.
  - **Referral accounts** are Casa's StreetEasy Experts accounts (Reagan Silvi, Ty Cotton, Abigail Marder, Angela
    Fernandes, Chalour Smith, Darra Landman, Dustin DiSalvo, Hannah Bomze, …). Each referral account has
    neighborhoods switched on in StreetEasy, and leads for those neighborhoods come in through it and get routed to
    active agents.
- **The demand side:** how many active agents have their leads on, per neighborhood. Erez called it supply and
  demand: one side supplies leads, the other takes them.
- **The neighborhood summary in InCasa (NBHD Summary):**
  - Derek clicks **New** to take a snapshot. The list view has one row per neighborhood, with these columns:
    - *Qty agents*: active agents with that neighborhood and leads on.
    - *Ratio*: currently 1 everywhere. It defaults to 1 and nobody remembers where it's set.
    - *Referrals to turn on*: Qty agents × Ratio.
    - *Referral agents*: per David's reading of the calculation, this snapshot's *Referrals to turn on* minus the
      last snapshot's. Everyone agreed it isn't needed.
    - *Update*: an X where something changed since the last snapshot.
  - Derek scrolls for the X's. See `screenshots/2026-12-09-nbhd-summary-list.webp`.
  - The entry view for one neighborhood (see `screenshots/2026-12-09-nbhd-summary-upper-east-side.webp`) has three
    panels:
    - *Referral agents*: which referral accounts cover it, with each one's active neighborhoods. The + adds one.
    - *Qualified agents at time of snapshot*: the active agents and each one's category (A02, A04…).
    - *Buyer Match / Like Listings*.
  - "It's about adding an agent to a neighborhood, not a neighborhood to an agent." Derek always works from the
    neighborhood summary, never from the contact card.
- **Twice a day** (start and end of day), Derek runs a summary.
  - He writes a note per referral account, e.g. "Reagan: remove Midtown, add Upper East Side".
  - He then logs into each StreetEasy account and changes its neighborhoods: **Experts → Campaigns → Experts Launch →
    Manage Neighborhoods**.
  - When Derek is off, none of this happens.

## Derek's judgment, which is what has to be automated

- **The ratio isn't 1 in practice.**
  - Flatiron gets about one lead every 2 weeks, so it has about 15 referral accounts on for 4 active agents, to pull
    in more.
  - Busy Queens areas like Forest Hills get one referral account.
  - "An art, not a science." Derek will write down his best ratio per neighborhood.
- **Price and category.**
  - Many leads in some neighborhoods are under $500K, and only some agent categories take those: A02 can, A04 can't.
  - Upper East Side, Midtown East and Chelsea have mostly A04 agents. Turning on many referral accounts there would
    pile every under-$500K lead onto the one agent who can take them (Dena). So Derek keeps those low: Upper East
    Side has 2 on.
- **Which referral account to pick.**
  - Only accounts whose tier opens that neighborhood qualify. Experts Launch has three tiers, initial, expanded and
    full, which decide which neighborhoods an account can open. Chelsea needs full coverage.
  - Among the accounts that qualify, it's random but evens out how many neighborhoods each one has on ("not
    critical"). Derek will send David which accounts are which tier.
- **Only Launch is managed.**
  - Like Listings and Buildings, in the same campaign settings, also bring leads. They come from deals closed in that
    account, so the neighborhoods there are the account's own history, e.g. Jackson Heights from $275K and $325K
    deals.
  - Derek leaves those on and only adjusts Launch. Full automation could manage them too.
- **Holiday break:**
  - Derek turns all of Launch off; Like Listings and Buildings keep some flow.
  - The break is about a week and a half out (Dec 9), and Erez isn't expecting this automated before then.
- **Timing matters.**
  - If an agent with Queens turns their leads off and the switch waits 4 hours, a burst of Queens leads goes to
    agents who don't work Queens.
  - Real time is the goal. Only *pausing and unpausing leads* matters: InCasa already knows each agent's
    neighborhoods, and a change to an agent's neighborhoods doesn't need a signal.

## Settled by the full transcript (read 2026-12-14)

- **Tiers come from StreetEasy, not from Derek.** Each account's campaigns page shows its tier next to *Experts*
  ("initial access"…). Erez wants a FileMaker field for it, *StreetEasy NBHD access*: a dropdown of initial, expanded
  and full, shown as 1–3 stars on the list and the agent view. The bot reads it from the account rather than anyone
  typing it in. Derek tells David the field and where it goes. A tier change also shows as a popup when a deal goes
  into contract (Derek is recording that workflow for Kimani).
- **Super pause is obsolete,** a leftover from manual assignment, and is being removed. So is the "latest summary not
  fully reconciled" popup. *Reconciled* and *complete* are relics: the export's complete tick stops in Oct 2024.
- **The *Referral agents* column** is this snapshot's *Referrals to turn on* minus the last snapshot's (David). Not
  needed.
- **Mirror agents:** an agent mirrored to a referral account gets that account's leads, and can still get leads from
  other accounts. *Restrict to mirror* would limit them to only the mirrored account's. Not a ratio input.
- **Categories in use:** A2, A3 and A4 (written A02, A04… in InCasa). A2 takes under $500K; A4 doesn't. The rest is
  still to define.
- **The ratio:** Erez calls it "an art, not a science". Derek will send his best estimate per neighborhood. Erez is
  looking into FileMaker's export options.
- **Rent-stabilized spam distorts lead counts.** One $199K West Village unit drew about 50 enquiries in 3 months.
  Derek has had Launch off in West Village for about a month because of it, and reports 3–4 such listings a week
  (Upper East Side, Midtown). The plan: the lead bot reads the listing description before accepting. Erez said to
  match any form of "stabiliz". If the bot must accept, it marks the lead spam and leaves it unassigned. Lead Accept
  already *flags* these (detect only, `2d771c7`, Dec 9); passing them and marking them spam is still to build. For the
  ratio, the enquiry export needs the listing and the spam mark, so junk units can be filtered out.
- **Account performance:** Erez wants each referral account's StreetEasy performance decile pulled into the CRM
  instead of calculated. That's worth checking later as a ratio input: does a higher decile bring an account more
  leads?
- **Credentials:** Erez wants portal logins in FileMaker, not only 1Password, so the bot can read them. HomeStory
  portal passwords should match the referral accounts' StreetEasy ones. Relevant to slice 2's sign-ins.
- **HomeStory is out of scope.** It goes back to direct-to-agent routing by each agent's real neighborhoods and the
  pause button. No switchboard needed.

## The plan as discussed

1. **Ratio first (slice 1).**
   - Get the data: an export of the neighborhood summary history (129K rows; likely one per neighborhood per
     snapshot), plus enquiries by neighborhood, price and date for the past 6–12 months. David is looking for an
     export; InCasa's list view has no export button.
   - From it, estimate per neighborhood how many leads came in against how many agents were on and who accepted, and
     propose a ratio for each neighborhood. Derek checks it against his own numbers.
2. **The switch (slice 2).**
   - FileMaker pushes a signal when an agent pauses or unpauses leads, with the neighborhoods affected (real time; no
     more snapshots).
   - The service works out each neighborhood's target number of referral accounts from the ratio, agent categories
     and price mix. It picks accounts by tier and load, signs into each StreetEasy account, and changes Launch
     neighborhoods. Lead Accept already signs in as these accounts.
   - Spot-check it for about a month. It pings a person when a call is close to 50/50.
3. **Notes for David** (Erez asked Derek to send these):
   - The summary list should show only the rows marked X, with the full list still available.
   - Stop keeping every past snapshot: the 129K rows make sorting slow.
   - A push to the service when leads are paused or unpaused.
   - The tier field (*StreetEasy NBHD access*), filled by the bot.
   - Remove super pause and the "not fully reconciled" popup; move *Mentor view on app* to User Prefs.

## Open

- **The enquiry log export** (12 months, with referral account, campaign, listing and spam mark): David and Erez.
  Asked 2026-12-14.
- **Which referral accounts had which Launch neighborhoods, over time.** Ask David whether InCasa keeps it; Derek's
  notes aren't kept, so InCasa is the only source for the past. Asked 2026-12-14.
- **The target leads per agent per week, and whether it differs by category:** a decision for Erez and Derek.
- Whether rentals change what each category takes. (Prices answered 12-14; a new formula waits on Erez's go.)
- **The cap behind the ratios:** how many referral accounts exist, and the most neighborhoods one should carry.
- Why agent demand fell from about 150 to 90 agent-neighborhoods in October 2026.
- Whether this lives in Lead Accept, or in a new Studio tool for the operations backend (Kimani leans toward a new
  tool).
- StreetEasy's Manage Neighborhoods page: not yet looked at by the service (a read-only look first). Tiers can be read
  there too.
