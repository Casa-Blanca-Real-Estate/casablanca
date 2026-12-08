# Team meeting, 2026-12-08: the Studio and the comp report, to the whole office

**Source:** Google Meet notes and transcript by Gemini, "Team Meeting: New CB Comps Tool & Creative Studio w/
Kimani - 2026/12/08 09:58 EST" (Derek's Drive; Kimani has it). 78 minutes. Kimani presented; Derek, Hannah,
Kara, Noble, Andrew Weiner and Zachary Spiess spoke. Timestamps below are the transcript's.

**What was said, in short.** Kimani walked the office through the Studio (brand assets, watermarker, ISO
request, Instagram builders, business card and ordering guide, property sign, profile pic), then the comp report
end to end on a live StreetEasy listing with Noble's CSV and Hannah's PDF export. Hannah and Kara framed it: the
AI ingests and drafts, the agent thinks (the virtual-doorman example). **The comp report is in beta from today
through January.** Zach, Noble, Ian and Emilia volunteered to test over the holidays. Bugs and ideas go in the
Studio's feedback box. **Every Casa email signs in by end of day** (TM-1).

Status: **Built** in this PR · **Checked** (no change needed) · **Open** (named for later or a question for
Kimani).

## Access

| # | What | Status |
|---|---|---|
| TM-1 | **Anyone with a casa-blanca.com email signs in to the comp report, today** (01:15:20; Next steps). Kimani told the room he invites people individually until it's live (00:00:01). | **Checked:** no Netlify change is needed. Production `/api/comp-report/health` reports `openRegistration: true, google: true`; `server/access.ts` admits every casa-blanca.com address as an agent (rule 3); the access log shows five plain Casa agents let in by domain in the last 30 days. Invites are only for addresses outside Casa. **Built:** the dashboard's comp report card was team only ("In development · team only"), so agents had no way in from the Studio. It now shows to everyone, says Beta, and is a tool in the Access panel's "who sees each" list (`compreport`, default Everyone), so it can be hidden again without a PR. New agents start at the Full level (the `capability` default); set mentees to Practice under Levels. |

## Comp report

| # | What | Status |
|---|---|---|
| TM-2 | **Outdoor space, the home's own, is one pick; make it several** (balcony and terrace and garden) (00:29:20; Next steps "Update Balcony Selection"). | **Built:** Private outdoor space takes several on the home (step 3) and on a comp; None clears the rest. The intake keeps the first in `outdoorKind` (everything that reads one still does) and the full list in `outdoorKinds`; the engine gets every kind. |
| TM-3 | **An Estimate button on the outdoor size**, like the interior size's (00:29:20). | **Built:** the same chip; an estimate counts as a guesstimate, as the interior's does. |
| TM-4 | **Building amenities: a ticked service won't untick** (00:31:40, 00:35:43; Next steps "Fix Amenity Uncheck"). | **Built:** the bug was the building's laundry, which lives on step 3 but is stored with the services: unticking any service added the hidden laundry a second time, so the list looked unchanged and nothing saved. Fixed, with a test. |
| TM-5 | **A virtual doorman toggle** (00:36:51; Next steps). Hannah: StreetEasy says doorman when it's a virtual one (00:33:56). | **Built:** "Virtual doorman" sits beside Doorman in Services (one or the other). A listing that says virtual doorman fills it, not Doorman; the engine already ranks virtual below a staffed door. |
| TM-6 | **Some StreetEasy links "could not be read"** in the demo (00:45:27, 00:48:04; Next steps "Investigate Reading Errors"). | **Checked:** the demo report's nine links all read in the end (20 to 47 seconds each); five earlier attempts failed and were cleared, so they didn't show to inspection. **Built:** inspection now lists cleared reads with their error code, so the next one can be diagnosed. The six CSV comps have no links (StreetEasy's CSV doesn't carry them), so they're never read: expected. **Open:** look at the five codes after release. |
| TM-7 | **Hubert's comp suggestions** after about six comps "might not be working" when the comps came from a CSV with no links (00:46:52). | **Open:** check after release with the cleared-read codes (TM-6). |
| TM-8 | **Tags didn't come up on a Sort card** (00:55:08). | **Built:** an open card shows the tag picker itself; a tap saves, no Edit first. |
| TM-9 | **Put All cash first** in Financing, after Kara: 65% of NYC residential deals are all cash, and cash buyers lowball (00:38:16). | **Built** (reversible): All cash, then Mortgage. |
| TM-10 | **The Send preview didn't show the home up top** on the live demo report (01:06:12); the sample showed it. | **Open:** likely the demo report's state (no anchor photo, run fast); recheck on a fresh report after release. |
| TM-11 | **Connect Done to the CRM** so the offer, contract and closing prices fill themselves (01:08:51). | **Open:** later. |
| TM-12 | **Graduated agents skip steps; dictation fills fields** (01:10:00, 01:11:56): Hannah's office question. | **Checked:** already built (Full level, Skip on the steps, the call's Skip, Hubert fills fields from a dictated message). Worth one line in Noble's training. |
| TM-13 | **Hubert across the Studio** (00:46:52). | **Open:** on the Phase C list already. |

## Leftovers from this morning (Kimani, before the meeting)

| # | What | Status |
|---|---|---|
| TM-14 | **Sponsor units as an option beside the property type.** | **Built:** a "Sponsor unit" chip beside Condop / Townhouse / House on step 1. It's the flag the read already fills (`sponsorUnit`): a label, never a pricing input, shown in the header as "Sponsor unit · Condo". |
| TM-15 | **Sort and tag one comp at a time** (NS-13/NS-23). | **Built:** Review comps (Dispatch 25) was that flow already; Kimani (12-08, after the meeting): Sort should open straight into it, with a way to the whole list. Sort now opens into it once per visit while any comp is unreviewed; "See the whole list" (or ✕, Esc) closes it and it stays closed until the agent leaves Sort. |

## The Studio

| # | What | Status |
|---|---|---|
| TM-16 | **Profile pic: instructions on what image to use** before it opens to agents (00:18:11; Next steps "Add Profile Instructions"). | **Open:** Kimani's (content). The tool stays team only until then. |
| TM-17 | **The dashboard's next-workshop date is out of date** (00:03:45). | **Open:** Kimani edits it on the dashboard (Edit beside the schedule). |
| TM-18 | **In contract / Just closed builders need a clean-up; Just closed should suit one agent better** (00:08:08, 00:10:28). | **Open:** after the beta; folds into "one deal carousel builder" (Phase C). |
| TM-19 | **For sale roundup is incomplete** (00:10:28). | **Open.** Set it to Admins only in the Access panel until it's done, if agents shouldn't see it. |
| TM-20 | **Email signature "isn't fully set up"** (00:17:06). | **Open:** it's built (PR #190, team only); say what's missing. |
| TM-21 | **Property sign order email: CC creative and accounting** (00:15:42). | **Built:** every order email CCs accounting@casa-blanca.com after the agents (Kimani, 12-08). It didn't CC creative before either; say if it should. |
| TM-22 | **New business card designs** (00:12:34). | **Open:** later. |
| TM-23 | **Derek: the Studio is linked from the Casa agent manual** (00:06:59). | Noted. |

## Kara's notes after the meeting (by email to Kimani, 2026-12-08)

| # | What | Status |
|---|---|---|
| TM-24 | **Decorative fireplace** as another kind of fireplace. | **Built:** Fireplace is Working / Decorative / No. Decorative is `fireplace: false` for the engine (a decorative one was never counted) with `fireplaceDecorative`, which Hubert sees. |
| TM-25 | **Exposure: one direction per exposure.** A northeast exposure is North or East, with the detail in the notes. | **Built:** the Exposure row says so under its label. It stays several picks: a corner or a wrap-around faces more than one way. |
| TM-26 | **Part-time doorman**, beside Virtual doorman. | **Built:** Doorman, Part-time doorman, Virtual doorman: one of the three; a part-time tag on a listing fills it; the engine gets `part_time`. |

## Kimani's to-dos from this round

- **PostHog** (Kimani, 12-08): built (`src/usage.ts`), off until Netlify has `VITE_POSTHOG_KEY` (and `VITE_POSTHOG_HOST` for the EU cloud) and a deploy. Kimani sets it up; it stays on his to-do list until done.
