# Zach Spiess, 2026-12-14: a real report to real buyers, and what got in the way

**Source:** Kimani's call with Zach (agent, z.spiess@), 2026-12-14, after Zach used the comp report on a live
buyer deal: 55 East End Ave #5H (Riverview South), a 2 bd / 2 ba co-op asking $1,095,000, report
`c0e67ef0`, made 12-13. Kimani's voice note to this thread is the record of the call. Also used: Zach's Slack DM
to Kimani (two screenshots, and the PDF he sent his clients instead of our email), the report as stored
(inspection API, `text=1`), the activity log, and PostHog rage clicks. Zach's files are in the project files,
`zach-feedback-2026-12-14/from-zach/`; the PDF names the clients, so it stays out of the repo.

**In short.** Zach got to the end and couldn't copy the email: four QA items held Copy, nothing said so when he
pressed it, and he took the "Send" step for a send button. He found the email too thin on data, rebuilt the report
in ChatGPT/Claude as a two-page PDF with charts, and sent that. He wanted 2nd-tier comps in the email and couldn't
add them. Hubert's client paragraphs said two comps had worse views (and parking) than the home, which wasn't true.
And it still takes too long. Kimani: a fantastic round; clarity is most of it.

Status: **Built** in this PR · **Plan** (scoped, waits on Kimani) · **Open** (a question, or for later).

| # | What | Status |
|---|---|---|
| ZS-1 | **Copy stayed greyed after he'd read the whole email.** Four items in Before you send held it, and he hadn't answered them. Kimani: once the agent has scrolled to the end, those items shouldn't block unless something is truly critical. | **Built.** The four were `$45K` and `$95K` (his headline's "$45K–$95K above market", ask less the range, which QA can't trace), `16M` (the unit #16M, read as $16M) and `$1.025M` (a rounding). He answered all four with Keep it on 12-14, during the call. Now only what can't go to a client holds Copy: appraisal language, a hard fair-housing term, the headline placeholder, a missing name or headline, a missing disclaimer. A number QA can't trace, a rounding, the estimates note and a near fair-housing term are listed "to check" and marked in the email, and Copy works. And each false alarm is fixed at its root (Kimani, 12-14): a unit (#16M, or 16M when a comp is unit 16M) isn't a figure; the gap between the ask and the range's ends (as they are, as the email writes them, or rounded to $5K/$10K) or the agent's own figures is a known figure ($45K = $1.095M less his $1.05M; $95K = less the $999K low end, called $1M); and a range end written more finely than the range's own figure ($1.025M for $1.03M) is right. Run against his stored report, his sent email now raises none. |
| ZS-2 | **A greyed button gave no reason when pressed.** PostHog: 5 rage clicks on the locked copy buttons (12-13 18:28 to 18:39, and 12-14 13:37). | **Built.** Pressing a greyed Copy (the rail's, the step button's, or Copy full) opens a card under it with what's in the way, and outlines those items in Before you send. Before reading to the end it says to scroll, or press Read the full email ↓. |
| ZS-3 | **He thought the "Send" step was a button that sends the email.** PostHog: 6 rage clicks on "Send 4" in the progress row, 12-13 18:27 to 18:40. | **Built (light), label is Kimani's call (D-31).** The step reads **Email**, the Findings button reads **Email →**, and the step you're on is underlined rather than boxed, so it reads as a place, not a button. Alternatives: "Review & send", "The email". |
| ZS-4 | **Not enough data in the email.** He re-ran everything through ChatGPT/Claude and sent a 2-page PDF instead: a stats row (median sold, typical sale vs ask, median maintenance, the ask), an indicative value, a table of every comp by tier and contract date (ask, sold, sold vs ask, maintenance), and charts (price by contract date with peak seasons, ask vs sold, peak vs off-peak, monthly maintenance, the home's own listing history). Casa's view: much of that is too much for a client who isn't an agent. | **Plan, needs Noble and Hannah (D-32).** An attachment or link with the deeper data (the table and a few charts), and maybe one chart in the email itself. See "The deeper data" below. |
| ZS-5 | **He wanted his 2nd-tier comps in the email**, but with a full 1st tier the email shows only the 1st, and there's no way to add, remove or swap comps at any tier. Kimani: a strong want. The agent picks which comps go in, the ranking is the default. | **Plan, waits on Kimani's go (D-33).** `email-comps-plan.md`. |
| ZS-6 | **Hubert wrote things that weren't true,** like one view being better than another. Zach thought Hubert carried a note from one comp over to the others. | **Built (the cause was clear).** Not a note carried over. Hubert's client-paragraph drafts said 10H's "views and parking aren't as good as the home's" and 3H's "views not as good as yours", and his feedback said "the facts say 16M's views are worse than 5H's". All three are in 5H's own building. The source is the engine's comparison of the listings: Zach gave 5H City/Open/Water views and the building's Parking; the comps' listings said "View: City" or no view, and listed no parking. The writer reads that as "Views: not as good as the home's". Zach took those lines out himself. Now the writers aren't told a qualitative better-or-worse that rests on what a listing didn't list, nor, for a comp in the home's building, its views or the building's things (door, amenities, era, parking). New prompts `client-draft-2026-12-14` and `client-feedback-2026-12-14` add: a feature a listing doesn't mention is unknown, not missing. The engine's numbers are unchanged. |
| ZS-7 | **It still takes too long.** | **Open (D-34).** Kimani is asking agents at the holiday party (12-15). Zach's numbers below. |
| ZS-8 | **12-12: "I clicked send to email and the content wasn't there, the email was empty"** (Slack, 9:05 ET). | **Open.** Report `493eca81` copied Full four times between 14:03 and 14:09 UTC. Not reproduced; ask Zach what he pasted into, and where it came up empty. |
| ZS-9 | Earlier rage clicks, smaller: **Done** in Review comps (12-09), the note box in Review comps (12-12), a tag chip on Sort (12-13). | **Open.** Tags are Kimani's own rework (12-09). |

## How long it took him (activity log)

| Report | Comps | Start to Send | To copy | Where the time went |
|---|---|---|---|---|
| 12-09, `8793ae57` | 3 | 19 min | (didn't copy) | Sort 6 min; all three tiered 2nd (the empty-email bug, PR #210) |
| 12-12, `493eca81` | 6 | 56 min | 69 min | Sort 15 min, then back to Add comps and Sort again (another 10) |
| 12-13, `c0e67ef0` (5H) | 7 | 61 min | 71 min | Details 12 min · Add comps 19 · Sort 22 · Your number 7 · Send 10 |

On 5H he copied the **Short plain text** at 23:29 UTC: the Designed email was the one held, so he took the fallback. He
then went back and forth between Findings, Send and Done until 00:13 UTC.

## The deeper data (ZS-4): what to settle with Noble and Hannah

From his PDF, in the order an agent would likely keep them:

1. **Every comp in one table**: tier, contract and closed dates, last ask, sold, sold vs ask, maintenance. Most of it
   the engine already has (sold vs ask, days, maintenance where the listing gives it). Contract date needs the
   listing history, which the read already pulls.
2. **The home's own listing history** (listed, price cut, withdrawn, now): in the read's `history`; one small chart.
   Kimani's pick for the one chart in the email.
3. **Price by contract date**, with the peak seasons shaded.
4. Ask vs sold, per comp; peak vs off-peak; monthly maintenance against the median. Likely attachment-only, if at all.

Shape to decide: a PDF attached by the agent, or a link to a read-only page (no attachment to forget, always the
latest, but a public URL with client data needs care). Whichever, the email stays the short read, and the deeper
data is one click further.

## Builds in this round

- `src/views/send/issues.ts`: which issues hold Copy. `useSendEmail.ts`: `copyable` is no longer QA's "ready".
- `src/views/workspace/SendStep.tsx`, `styles/send.css`: a greyed Copy answers a press.
- `workspace/grounding.ts`: units aren't figures.
- `src/views/workspace/screens.ts`, `shell/progress.ts`, `styles/shell.css`, `hubert/guides.ts`: Email.
- `workspace/writer-input.ts`, `workspace/review.ts`, `server/client-words.ts`: ZS-6.
- `dev/shot-send-unblock.mjs`: the screenshots (project files, `zach-feedback-2026-12-14/screens/`).
