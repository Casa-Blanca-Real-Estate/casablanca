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
| The records | Netlify Blobs store `cb-claim-deals`: `d/<deal number>` each, `index` (the list the page reads), `claimers`, `settings` |
| Closing emails in | Make **"Casa closing emails → Claim Deals"** (7478713): a mailhook, then `POST /api/claim-deals?ingest=1` (subject, text) for subjects with "is complete" |
| The daily look | The lead service (`se-autoaccept`): `GET /api/claim-deals?due=1`, a read-only look at each closing page, `POST ?report=1` per deal. 6:30–9 AM New York |
| The morning digest | Make **"Claim Deals → morning digest email"** (7478727): daily 8:00, `GET /api/claim-deals?digest=1`, sends from creative@ when the answer says `send` |
| The machines' key | The lead service's key: `SE_AUTOMATION_SECRET` here, `CASA_SECRET` on Railway, Make's "Casa lead service (x-casa-secret)". Nothing new to set. `CLAIM_DEALS_SECRET` (`x-claim-secret`) also works for ingest, optional |

**Who gets in:** the Studio team, and the emails on the page's "Who can claim" list (the VA). A claimer can add
the closing page link, mark a deal claimed, say it isn't claimable yet and add notes. Verify, reject, drop, reopen,
the list itself and the two switches are the team's. A claimer also needs a Studio sign-in (the comp report's
Access panel).

**States:** waiting → ready → claimed → verified or rejected; dropped for one that isn't ours. Every change keeps
who and when, so the page shows how long each deal has waited.

**The switches (page, Automations; both off until the team turns them on):**
- *Daily look at closing pages.* Off, `?due` answers nothing and the lead service does nothing. Its own kill switch
  stops a run in hand: `POST /admin/jobs/stop {"kind": "claim-sweep"}` on the service.
  - A waiting deal is looked at daily for 14 days after it comes in, then every third day to 30 days, then not again
    (it stays on the page). Claimable → **ready**. "Deal claimed" already showing → **claimed** (by "lead service").
  - A claimed deal is looked at once 48 hours after the claim: still "Deal claimed" → **verified**; the Claim deal
    button back → **rejected**. A look that doesn't settle it is tried the next day, three times at most.
- *Morning digest.* To the "To" list (blank: everyone under "Who can claim"), cc Derek and Kimani. Sent only when
  something is ready, was claimed, was checked or came in since the last one. "Preview this morning's email" shows
  it without sending or marking anything.

## Rules

- Never build anything that clicks or gets around StreetEasy's "Press & Hold" check.
- Agent passwords never go in an email, on this page or in its records.
- Emails to the VA or Derek: Kimani sees the draft first unless he says send.
- Any long-running job (the daily recheck, the 48-hour check) gets an off switch, as in the lead service's
  "Long runs".

## Slices

1. **The page and its records**: the list, the states and their history, adding by hand, the claimers list, and the
   ingest door for closing emails.
2. **Getting deals in, finding the closing page, the morning digest, and the 48-hour check** (the check came with
   the sweep, since it's the same look): the Make scenarios, the lead service's sweep (`se-autoaccept`, its own PR),
   the switches and the digest preview.
4. **Later:** Like Listings / Vertical Living, and FileMaker.

## Slice 4 notes: adding the account to FileMaker's Like Listings (from Leader, 12-17)

David set it up on Dec 17 ("Re: Referral switchboard: enquiry log export"). Leader checked it read-only through the lead
service; nothing has been written.
- File **InCasaData**, the same "Claude" FileMaker account the lead service already holds; David confirmed it can read and
  write this layout (12-17). Nothing new to set.
- Write layout **NEIGHBORHOODREFERRALAGENTS_API**. A new row: `a_NeighborhoodSummaryID|BuyerMatchLikeListings` (the
  `a__Serial` of the neighborhood's newest NEIGHBORHOODSUMMARY, the highest serial), `Neighborhood|BuyerMatchLikeListings`
  (the name), `a_ContactID_Agent|BuyerMatchLikeListings` (the agent's `a__Serial` in CONTACTS), `Flag_On` (1: the account
  is on for that neighborhood, Derek 12-17; new rows go in with 1). The Data API's create commits it, as David asks.
- Lookups: NEIGHBORHOODSUMMARY_API (`a__Serial`, `Neighborhood`) and CONTACTS_API (`a__Serial`, `Email`, `Name_Full`).
  Find the contact by the lead service account's email first, then by `Name_Full`.
- The portal seems to relate by neighborhood name, not summary ID, but set the newest ID anyway. Check for an existing
  row with the same neighborhood and contact first, so it's never added twice.
- Reading: `GET /admin/filemaker/incasadata?layout=…` on the lead service (se-autoaccept #88, read-only). Writing needs a
  new lead-service endpoint, or Leader.

## Setup still to do (Kimani)

1. Merge both PRs and release; the lead service deploys on merge.
2. In Make, open "Casa closing emails → Claim Deals", click the mail trigger, **Add** a mailhook, and copy its
   address. Turn the scenario on.
3. In the inbox the closing emails reach, add a Gmail filter: `subject:("is complete") from:(noreply@email.casa-blanca.com OR d.prestly@casa-blanca.com)`
   → forward to that address. Gmail first sends a confirmation code there: it shows in the scenario's run history
   (or ask a Claude session to read it).
4. Turn on "Claim Deals → morning digest email" in Make.
5. On the page: put `emma.brooks@email.casa-blanca.com` in the digest's To (and under "Who can claim"), preview the digest, then turn on the daily look and the digest.

## Answered

- **The account to claim for** (Derek, 12-16): "Agent on the deal" is the account the lead came from. On a personal
  (non-StreetEasy) lead it's the agent who worked the deal; the sweep reports "no account matches" for an agent the
  lead service doesn't have, and the deal stays for a person to look at.
- **The digest goes to `emma.brooks@email.casa-blanca.com`** (Derek, 12-16): put it in the digest's To on the page,
  and under "Who can claim" if the VA signs in with it.
