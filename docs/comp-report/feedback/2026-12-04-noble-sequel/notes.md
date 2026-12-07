# Noble's second walk-through, 2026-12-04 ("Comp Tool 2: The Sequel")

**What it was:** Noble ran a real comp, start to finish, on production, screen-sharing with Kimani (6:15–8:35 pm).
The home was **61 Eastern Parkway #5G**: a 1BR/1BA co-op asking $625K, maintenance $1,609/mo. It's a sponsor unit
in a doorman building across from the Brooklyn Museum. This was the evening after Kimani's own local walk
(`../2026-12-04-local-walk/notes.md`, fixed in #196/#197). **Noble saw the current build.** Production
released at `978ade8` at 6:31 pm, and Kimani waited until Netlify showed it live before sending Noble the link.
So every finding below holds against the #196/#197 fixes.

**Source:** Granola note `not_9yplkovu5fwm9o` (Kimani's account): https://notes.granola.ai/t/db1bfda2-8c51-4c73-85e0-d8cf4537c87d-008umkv4.
The transcript is the record. These notes paraphrase it.

**The outcome:** Hubert's read was a $748K median from the sold comps, with the $625K ask already below what the
sales support. Noble guessed $550K–$700K. The home was accepted at $625K, then cash buyers countered and it **sold
at $650K**. The tool called the direction right. Noble called it "really brilliant" and much better UX than Compass.
His estimate: 10 minutes once an agent knows it. The demo took 90 because it was his first run and they talked throughout.

**What's next:** Kimani presents the tool to the whole team on **Tuesday 2026-12-08**. There's no general release
after it, because authorization still needs setting up. A beta runs over the holidays: volunteers on the call, or
Kimani assigns. Hannah named Frankie, who does very thorough comps. The tool tracks clicks, and there are
follow-up calls with every tester in January.

Item ids are **NS-n** (Noble, sequel). Where each goes:
- **D27:** Dispatch 27, the pre-Tuesday UI fixes.
- **D28:** Dispatch 28, the comparables CSV parser.
- **Mon:** a design call for Kimani on Monday (D-30 in `docs/decisions.md`).
- **K:** Kimani himself.

## Bugs

| # | Finding | Where it goes |
|---|---|---|
| NS-1 | **Noble's CSV gave 11 "can't be sorted" rows.** StreetEasy's *comparables* export (the comp report page's Export button) is a different file from the one the parser knows. It's **sectioned**: `Active Listings`, `In-Contract Listings`, `Past Listings`, `Recorded Sales`, each with its own header row. It has **no listing URLs, no photos and no floor**, and `size_sqft` is `0` when unknown. The parser read the section titles and header rows as comps and couldn't tell sold from active from in contract. Noble's file is now the fixture: `docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv` (he emailed it to creative@ at 6:57 pm). | **D28** |
| NS-2 | **The home came in as one of its own comps.** 61 Eastern Parkway #5G is in the CSV's Active Listings. #196 made the server refuse the home's own *link*. The export and PDF paths need the same check, matched on address and unit since this file has no URL. | **D28** (parser side) and **D27**: **Fixed in D27's PR.** An export row matching the home's address and unit is never stored (`server/api/imports.ts`) or listed (`workspaceComps`), whatever the parser reads |
| NS-3 | **"Can't be sorted" rows can't be removed on Add comps,** by hand or by Hubert ("they can't be changed from the add comp step"). Only Sort can remove them. They don't count toward the total (it read 4 correctly), but they confuse. | **D27**: **Fixed.** × on each row, Remove all that can't be sorted, and Hubert's `edit_comp` (removed: true) take them out of the list (`state.hiddenRows`), with Undo. The Add comps count leaves them out |
| NS-4 | **The delete button doesn't appear on hover** on a dropped export or comp on Add comps. Noble wanted to undo the CSV drop and couldn't. | **D27**: **Fixed.** The × was never there on rows that can't be sorted (all of Noble's). Now it is, and shows on keyboard focus; each dropped export gets a × that takes back what it brought |
| NS-5 | **The email preview modal sits under Hubert's panel** (z-order). It must come above. | **D27**: **Fixed, likely cause (not reproduced in Chromium).** z-indexes were right (writer 58, Hubert 45) at 900–1440 px, but the panel held its slide-in's transform (`fill-mode: both`), a composited layer WebKit can paint over a modal. It now ends with none (`backwards`), as #196 did for the screen. Check in Safari |
| NS-6 | **"The mentors never compare the two"** shows to the agent. Kimani read it as backend instructions leaking into Hubert. It's actually UI copy that #196 added (`src/views/workspace/check.ts:141,167-168`, the outdoor-space and size flags). Agents don't know who "the mentors" are. | **D27**: **Fixed.** No "mentors" in agent-facing text; Hubert's per-comp prompt no longer names them either |
| NS-7 | **"Service" in the comp descriptions** ("2 floors lower, weaker views, **less service**…"). Noble flagged it again and again and couldn't tell what it meant. It's the engine's `service_level` factor (doorman, concierge) leaking as a word. | **D27**: **Fixed.** The writer and Hubert's review get "its building has no doorman; the home's has a full-time doorman"; Sort's chip names it; the engine's line label is "Doorman and concierge" (label only) |
| NS-8 | **A comp whose facts were edited kept asking for tags.** Noble edited 400 Lincoln Place 3–4 times before it took. See NS-14 for the blocker itself. | **D27**: **Found.** The save wasn't lost: Noble saved *features* (well kept, smoke-free, a facing), which aren't tags. The card now says so on save; NS-14 makes it skippable |
| NS-9 | **Floor:** when the floor is blank, read it from the unit number (`#5G` → 5, `#204` → 2, `#10A` → 10). Don't guess when the unit is letters only (`#A`, `#PH`, `#GARDEN`) or the building numbers some other way. Mark it as derived, as estimated sizes carry `~`. | **D28** |

## Flow and copy

| # | Finding | Where it goes |
|---|---|---|
| NS-10 | **Step 3's name, "Own or shared"** (`SHARED_NAME`, `src/views/newcomp/steps.ts:34`; Kimani never liked it). Noble didn't know what it covered. His words: label it for agents, "Laundry / Outdoor space", don't be clever. Or make it two steps: 3 Laundry, 4 Outdoor space, "by far the top 2 factors" in price. | **D27**: **Fixed** ("Laundry & outdoor space"). **Mon:** split into two steps? |
| NS-11 | **Add comps' line "…; you check its facts on Sort" is jargon.** Noble: cut everything after the semicolon, because the agent is in the present. It's in `src/views/Hubert.tsx:218` and `src/views/hubert/guides.ts:44`. | **D27**: **Fixed** |
| NS-12 | **The drop zone's text, as two numbered lines:** "1. Drop the StreetEasy comp report export." / "2. Adding more comps? Drop their links here." Merge the box's top and bottom text into those two lines. Drop the real-estate tips ("recent sales close to the home are best", "about three of each status"). Noble: an agent who doesn't know that won't be saved by a tip. | **D27**: **Fixed.** Hubert's "about three of each" tips went with them |
| NS-13 | **"Check the next" on Sort is overkill.** The instinct is to scroll. It fits a one-at-a-time flow, not a scrolled list (Kimani agreed). | **D27**: **Fixed.** **Mon:** the one-at-a-time flow (NS-23) may bring it back |
| NS-14 | **Tags block advancing.** Noble: an agent in a hurry should be able to skip, with a warning ("You haven't added tags to 2 comps. Continue anyway?"). | **D27**: **Fixed.** A missing tier or check still holds Findings; missing tags or notes ask "… Continue anyway?". Revert: `SortReadiness.ready` requires `complete` |
| NS-15 | **The Headline field read as the email's subject.** Label it "Headline (the opening line of your email)". | **D27**: **Fixed** |
| NS-16 | **The text-message template is too formal and signed.** Noble's version: "Hey, just sent your comps report, it's in your inbox." No signature. | **D27**: **Fixed.** Noble's line exactly; no figures, signature or disclaimer (the email carries it) |
| NS-17 | **Interior size needs a hover tip:** "Estimate only if you can get within 25–50 sq ft." Noble wants tips like this on other fields too, as hover tips, not more text. | **D27**: **Fixed** (size). **Mon:** which other fields |
| NS-18 | **"Open in Gmail" opened Noble's personal Gmail,** not his Casa one. He had to switch accounts and click again. Paste also left a duplicate signature, and the headline landed in the body because there's no subject field. | **D27**: **Fixed.** It's Gmail's web URL: `authuser=` the owner's email. **Mon:** an account picker, or Copy only |
| NS-19 | **"Follow up in 2 days if you haven't heard": what does checking it do?** Noble read it as the tool following up for him. And **"Plan the offer"**, the email's call-to-action button: what happens when the client clicks it? | **D27**: **Fixed** (the line under the checklist). **Mon:** what the CTA does |

## Bigger calls for Monday (D-30)

| # | Call | Notes |
|---|---|---|
| NS-20 | **Hubert collapsed by default,** with a first-run tip: "Click here to ask Hubert anything". | Noble barely used the chat during the form ("I'll finish the form; if I'm not getting what I want, I'll rock over to the chat"). Hubert earned his place at the end: he caught that 77 Eastern Pkwy 2D is active, not a sale, and flagged the empty headline, "DTI", off-voice lines and a better subject line. Reversible and small. Recommend **yes, for the beta** |
| NS-21 | **The overview email draft comes after the per-comp review steps, not before.** | Noble: it's the conclusion, easier to write once you've worked through each comp. **This reverses Dispatch 26 item 2** ("the overview first, then one step per comp"). Recommend **yes** |
| NS-22 | **An optional "Your recommendation" field after "Things to consider".** | Noble's draft words: "Not every comps report includes a recommendation, but if you'd like to make one, make it here." Prompt the agent with what comps don't show: competing bids, a best-and-final, how motivated the seller is |
| NS-23 | **Sort and tags one comp at a time** (Kimani's idea in the call). | This is Dispatch 25's direction. Noble's NS-13 and NS-14 point the same way. Decide whether the pre-Tuesday build keeps the scrolled list (it does, with D27's fixes) |
| NS-24 | **Sponsor unit,** a kind between resale and new development. | Noble: buyers skip the board and some financial requirements, so it carries a premium. A sponsor comp is slightly preferred for a sponsor home. Add it to the Basics "kind" picker and the engine's like-for-like? Abacus's lane, after Tuesday |
| NS-25 | **Which StreetEasy export to teach.** | The **PDF** (the comp report page's Print → Save as PDF) has links, photos, a map and stats, and it parsed well. The **CSV** (Export) has none of those, but D28 makes it work. Recommend teaching the **PDF**, with the CSV supported. Noble's teaching approach is to follow the prompts as-is, plus checking the building's StreetEasy page for in-building comps. A short screen recording beats written steps (Noble: "people don't read") |
| NS-26 | **"Is my work saved? Will I find it again?"** | Noble asked after Mark as sent. Reports are saved, and the list shows them. The question means the list and Done need to say so plainly. Small; fold into D27 if it's only copy |
| NS-27 | **Outdoor space size for the home?** | Noble: comps rarely list it, so there's little to compare against. Recommend **no** |

## For Kimani (not code)

- **Send Noble the Hannah-style PDF:** already done (the "Fwd: Comp Report" from creative@, 2026-12-04).
- **Noble's CSV:** received. It's the D28 fixture.
- **Give Noble the comp report in his Studio view.** He has the Studio but not the tool. The Access panel (the
  Studio dashboard, or the comp report's admin) settles it. It's a setting, not a build.
- **A Hubert avatar:** ask Aiden or Edward (Hannah and Rez's kids) to draw one.
- **Tuesday:** ask for beta volunteers (Frankie first), then assign the rest. Release production on Monday after
  D27 and D28 merge, so Tuesday shows the fixes.
- **Noble's "Insert praise" lines:** keep them for the presentation.

## What was live during the walk

Noble used the build with #196/#197 in it, so these were already in place:
- The server refuses the home's own *link* as a comp. NS-2 is the export and PDF path, which that check doesn't cover.
- "Check the next" follows the on-screen order. NS-13 is about the button existing at all.
- A ✕ comp needs no tags.
- The headline field shows its lead-in.
- Dialogs render in a portal.

NS-5 (the modal under Hubert) happened with the portal fix live, so it's a z-index between the portal and
Hubert's panel. NS-6 ("the mentors") is copy that #196 added.
