# Claim Deals: StreetEasy deals waiting to be claimed

Opened 2026-12-16 by the Claim Deals session, from that day's call with Erez and Derek (Granola, "Lead segment
tracking and automation for Like Listings and Vertical Living with Derek", the claiming part runs about 12:56–13:27).
Erez picked the Studio as the place to claim deals, so FileMaker doesn't need a field for the closing page's URL.

## Why deals get claimed

Casa's server emails "Deal <id> is complete. <address>" when a deal closes. The deal is then claimed on its
StreetEasy closing page in the account named in the email's **"Agent on the deal"** line. That's a referral account
(the three Dec 15 examples: Arianna Fotinos, Stacey Giambastiani, Marc Josephs). A claimed deal gives the account a
Like Listings neighborhood (a past deal's neighborhood) or a Vertical Living building, which bring in leads.

## The flow

1. **The closing email comes in.** A Gmail filter on casacalliste forwards each closing email to a Make
   mailhook, and Make posts `{subject, text}` to `/api/claim-deals?ingest=1` with the `x-claim-secret` header.
   The deal goes on the list as **waiting** (not claimable yet). (Slice 2: the filter and the scenario.)
2. **The closing page is found.** Derek's way: search StreetEasy for the building number and street, pick the
   building by neighborhood, then find the unit under "view unavailable units". Googling the address with the unit
   is the backup. StreetEasy usually takes about a week after closing. Until it's claimable, it's rechecked daily for
   about two weeks, then quietly up to a month. Once found, the deal is **ready**. (Slice 2. The link can also be
   pasted on the page.)
3. **A person claims it on StreetEasy.** Never automated: StreetEasy shows a "Press & Hold to confirm you are a
   human" check on the last click (five tries on three accounts failed on Dec 15). Nothing in the Studio or the
   lead service may work around it. The VA (Mary Lou) or Derek opens the link, signs in as the agent and claims it,
   then marks it **claimed** on the page.
4. **The morning digest.** One email a day to the VA, cc Derek and Kimani for now: what's ready to claim, what
   was claimed since the last one, and what's still pending. (Slice 2.)
5. **The check.** About 48 hours after the claim, the closing page is read (the lead service's read-only
   `POST /admin/page-peek`). If the agent is still there, the deal is **verified**. If not, the listing agent removed
   them: it's **rejected**, and nobody fights it (Erez). One check for now. (Slice 3, with an off switch.)
6. **Later:** turning on the new Like Listings neighborhood or Vertical Living building, if the building's listings
   (the All tab and the unavailable units) average roughly $400K–$500K or more, and telling FileMaker about a new
   neighborhood (David's fields).

## Where it lives

| What | Where |
|---|---|
| The page | `tools/claim-deals/index.html` (single file). Dashboard: Automations tab |
| The API | `netlify/functions/claim-deals.mts` → `tools-src/claim-deals/api.ts` (tests: `npm run test:claim-deals`) |
| The records | Netlify Blobs store `cb-claim-deals`: `d/<deal number>` each, `index` (the list the page reads), `claimers` |
| The secret | Netlify env `CLAIM_DEALS_SECRET`: Make sends it as `x-claim-secret`. Unset, ingest refuses everything |

**Who gets in:** the Studio team, and the emails on the page's "Who can claim" list (the VA). A claimer can add
the closing page link, mark a deal claimed, say it isn't claimable yet and add notes. Verify, reject, drop, reopen
and the list itself are the team's. A claimer also needs a Studio sign-in (the comp report's Access panel).

**States:** waiting → ready → claimed → verified or rejected; dropped for one that isn't ours. Every change keeps
who and when, so the page shows how long each deal has waited.

## Rules

- Never build anything that clicks or gets around StreetEasy's "Press & Hold" check.
- Agent passwords never go in an email, on this page or in its records.
- Emails to the VA or Derek: Kimani sees the draft first unless he says send.
- Any long-running job (the daily recheck, the 48-hour check) gets an off switch, as in the lead service's
  "Long runs".

## Slices

1. **The page and its records** (this PR): the list, the states and their history, adding by hand, the claimers
   list, and the ingest door for closing emails.
2. **Getting deals in, finding the closing page, the morning digest.** The Gmail filter and Make scenario; a
   read-only "find the closing page" in the lead service (`se-autoaccept`, its own PR there); the daily digest.
3. **The check 48 hours after a claim**, with an off switch.
4. **Later:** Like Listings / Vertical Living, and FileMaker.

## Open

- Mary Lou's email: asked Derek 2026-12-16. Once it's in, add it under "Who can claim" and in the Access panel.
- Whether "Agent on the deal" is always the account to claim for: asked Derek the same day.
