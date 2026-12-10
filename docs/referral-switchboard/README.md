# The referral switchboard: which referral accounts cover which neighborhoods

Opened 2026-12-09 from a call between Erez, Derek and Kimani, with David on for part of it. This is a new track, not
part of Lead Accept. It's the start of an operations backend: automation between InCasa (FileMaker) and StreetEasy.
Lead Accept may become one tool in that suite. It's not decided whether this becomes its own tool; Kimani leans that
way, since it tracks different things.

**Sources:**
- The Granola transcript, https://notes.granola.ai/t/1117d679-43f2-4d32-81df-f4eddde18348 ("Referral agent
  neighborhood automation and ratio strategy with Derek"). Its speaker labels are unreliable.
- Derek's Google Meet recording. The share is pending; Derek named it after neighborhoods and HomeStory. Prefer it to
  Granola once it lands.
- The two screenshots in `screenshots/`.

**Latest (2026-12-10):** David's export is the snapshot history only (no enquiries). The first pass is in
`slice-1/README.md`: switching load, overnight lag, demand per neighborhood, and what's still needed for the ratio.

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
   - The referral accounts' tiers.

## Open

- Derek's ratio per neighborhood, and the tier for each referral account.
- The export: what David can give, and in what shape.
- Whether this lives in Lead Accept, or in a new Studio tool for the operations backend (Kimani leans toward a new
  tool).
- What "category" means exactly (A02, A04…): price bands? Erez or Derek to confirm.
- StreetEasy's Manage Neighborhoods page: not yet looked at by the service (a read-only look first).
