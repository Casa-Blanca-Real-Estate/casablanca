# Local walk-through of the comp report, 2026-12-04

Kimani and a Claude Code session ran the comp report end to end on a local machine (the offline setup:
the Vite dev server with local PostgreSQL and the project's stand-ins for Anthropic, Firecrawl and
GeoSearch, so Hubert's and the writer's words are the stand-in's, not the model's). The report was a buyer
report on 100 Barclay #17L. It then got 11 links: a duplicate, a bot-wall page, co-ops, a listing with junk
data and the home itself. From there it went through Sort, "your number", Findings, Send, Hubert and
phone width.

At the start, typecheck and the engine tests passed and the comp report tests were 449/450 (the failure
is #29).

Status: **Fixed** (in this PR, branch `claude/comp-report-walk-fixes`), **Open** (not started), or
**Check** (needs a look with the real model or on production).

## Bugs

| # | Finding | Status |
|---|---|---|
| 1 | **"[your name]" goes out in the client email.** The signature card ignored the Signed field and used only the roster or sign-in name, so an agent with no roster entry sent the placeholder while "Before you send" said *All good*. | **Fixed.** Send stops with "The email isn't signed…" (`send/issues.ts`), and the card signs with the agent's name, then Signed (`send/useSendEmail.ts`). |
| 2 | **The home can be added as its own comp.** 17L's own link went under Didn't sell: "same building · same size · same floor". | **Fixed.** The server refuses it: "That's the home's own listing, so it can't be one of its comps." (`server/api/links.ts`) |
| 3 | **Cancel throws away edits despite "✓ Saved as you go".** | **Fixed.** Edit details (which has Cancel, and reverts) no longer shows the label (`newcomp/Window.tsx`). |
| 4 | **Continue on an unfinished report skips setup.** Backing out of step 1 and clicking Continue landed on an empty Sort, and the list said "Sort". | **Fixed.** A report with no comps reads "Add comps" in the list and opens on Add comps (`shell/reports-list.ts`, `workspace/Workspace.tsx`). |
| 5 | **A comp of another type counted as "not a condo" with no flag on it.** 99 John #612 (type "other") was in the "3 comps aren't condos" banner but its own row didn't say why. | **Fixed.** Any type but the report's is flagged on the comp ("Another type, not a condo"), matching the engine, which counts like for like only (`workspace/check.ts`). |
| 6 | **"Check the next" / Looks right skips comps.** After 200 Chambers it opened 99 John and jumped past 40 Bond. | **Fixed.** It follows the order on screen (`workspace/SortStep.tsx`). |
| 7 | **Estimated sizes lose their "~"** in the client email, and 17L's size read "2,000 sq ft, from StreetEasy" on Findings. | **Fixed** in the designed email, its hero line and Findings. |
| 8 | **The header says "now $3,995,000" for a delisted listing.** | **Fixed.** It reads "last $3,995,000 · taken off the market Aug 30, 2025" (`workspace/on-market.ts`). |

## Flow

| # | Finding | Status |
|---|---|---|
| 9 | **Many of the design's flags are missing from Add comps:** much bigger or smaller, bedroom count, outdoor space, first floor, new development, "same building: a good sign". Size shows only later as a Sort tag (`workspace/check.ts`). | **Fixed.** The mentors' rules (01-design §6.10) are now flags: first floor (in place of the floor band), a size more than 25% off, private outdoor space on one side only, new development against resale, each only when both sides are known. Bedrooms and "same building" stay on the vs line ("1 bedroom more", "same building"), not as yellow flags. |
| 10 | **Missing data isn't flagged.** 99 John reads `$620K` with no size, date or $/ft, and Looks right accepts it. | **Fixed.** A comp missing its price, size or date is flagged first ("No size or date"), with Fix a fact or remove in its note. Looks right still works: flags never block (§6.10). |
| 11 | **Removed comps still need tags.** After × on 99 John it still showed Needs tags. | **Fixed.** It was Sort's ✕ tier (out of the numbers), not removal: a ✕ comp no longer needs tags; at the practice level it still needs its note (`workspace/screens.ts`). |
| 12 | **Take them out has no undo.** Removing one comp shows an Undo toast; removing three at once doesn't. | **Fixed.** The type banner's Take them out shows "n comps out of the report" with Undo, and says when any failed (`comp/TypeMismatch.tsx`). |
| 13 | **Findings shows 0 where there are comps.** In contract and Active read 0 / — with 2nd-tier comps in them; Didn't sell shows an empty card. The design says empty sections disappear. | **Fixed.** A status with no comps has no tile; one with only 2nd-tier comps reads "— 1 in the 2nd tier" (`findings/findings.ts`). |
| 14 | **Lead-in headlines look broken.** "The two closest sales put 17L at:" gets the range in the email, but the field never shows it. | **Fixed.** Under the headline field: "In the email: The two closest sales put 17L at $4.23M – $4.54M." |
| 15 | **Sample tools sit on real reports.** "Sort with sample", "Fill with sample" next to Lock it in, and the SAMPLE strip are admin-only but prominent; one misclick fills a real report. | **Fixed in part.** The sample sort (Sort with sample, or All) now asks first on a report with comps of its own, since it marks the report Sample for good and sorts those comps with placeholders. Steps with typed values already asked. Where the buttons sit is Kimani's demo decision (2026-10-22: Fill with sample always on), so they stay. |
| 16 | **Retrying a failed link starts empty.** | **Fixed.** After the home's read fails, the button reads "Try its link again" and opens with the failed link in the box (`newcomp/Window.tsx`). |
| 17 | **"Gmail draft · soon" ships as dead UI** in the Send rail. | **Fixed.** Taken out; it returns with the real Gmail draft (NB-28, NW-102). |

## Kimani's changes on the day

| What | Status |
|---|---|
| Sort's banner: "Hubert read their pages; the facts he read carry a dot. Anything off: Fix a fact, or Remove." goes behind an ⓘ beside the banner's line (and the all-checked line's ★ / ✕ note with it). | **Done** (`workspace/SortStep.tsx`) |
| Obvious subtitles go ("no-shit-Sherlock lines"): deleted, or behind an ⓘ when they carry real how-to. So far: "· the email’s first line" under Headline, and the "Email preview" label. | **Done**, and a standing rule for these sessions |
| A Sort row's "Needs tier" label goes by the tier picker, and the second yellow square beside the picker folds into it: one square per row, under the picker. | **Done** (`sort/SortTable.tsx`, `styles/sort.css`) |

## Layout

| # | Finding | Status |
|---|---|---|
| 18 | **Errors collide with other text.** The start box's link error overlaps the hint under it; on "your number", fixing the error shifts the button, so a click missed Lock it in. | **Fixed.** The start box's message sits under the field in the flow and pushes the list down; "The low is above the high" sits in the gap under the fields, so nothing moves when it comes or goes. |
| 19 | **The Send writer isn't a real overlay.** It's pinned inside the panel: the header and stepper stay live, Next is two scroll levels down, and "Read the full email" shows through. | **Fixed.** The cause: the screen's slide-in held a `translateX(0)`, which made the screen the box every `position: fixed` thing inside it is placed in. The animation no longer holds it (`backwards`), and the writer, Review comps and the shell's dialogs render on the page itself (a portal). |
| 20 | **Hubert overlaps the email when open.** "EMAIL PREVIEW" and Edit run into the email's header. | **Fixed.** When the preview has no room beside the email, Edit sits in a bar above it. The "Email preview" label is gone (an obvious one). |
| 21 | **Widths are inconsistent.** Add comps' bottom bar is narrower and offset; rows still reading are half-width; the page width changes between Sort and Findings. | **Fixed.** The footer was trapped by the same held transform as #19; it now spans the window beside Hubert as designed. Rows still reading measure the same as the rest. Sort and Findings measure the same moving inside the app; a fresh load can differ only by whether Hubert's panel opens. |
| 22 | **The setup modal jumps vertically** between tabs as its height changes. | **Fixed.** The window is anchored to the top, so a step of another height grows down instead of moving it. |
| 23 | **Phones aren't supported** ("Narrow windows aren't laid out yet"; the header overflows). Known. | Open (known) |

## Copy and cleanup

| # | Finding | Status |
|---|---|---|
| 24 | **Read errors are wrapped twice:** "…or type the comp in.. Fill the fields…", the bot-wall message says why twice, and both say "comp" when it's the home (`newcomp/Window.tsx`, `server/links.ts`). | Open |
| 25 | **Small wording bugs:** "1 reports", "All 1 pair", "Terms: None · Buyer's terms" showing empty. | Open |
| 26 | **Money formatting varies:** `$4.3M` beside `$4.23M`; `$6.1M` in one place, `$6.10M` in another. | Open |
| 27 | **Status repeated three times on Sort** ("8 to finish", "8 to check", "0 of 8"); the card keeps saying "Give each a tier, then Review comps" after everything is tiered. | Open |
| 28 | **Smaller copy:** the Findings warning about the home's unit type is jargon beside "Nothing you can fill in"; Hubert's placeholder says "Ask Hubert about the listings…" on every step, Send included; "Things to consider" was drafted from one comp's note, so the same text appears twice in the email. | Open; the last one is **Check** with the real model |

## Code and dev setup

| # | Finding | Status |
|---|---|---|
| 29 | **Paths with a space break dev scripts.** `effects.test.ts` fails; the three stand-ins, the notebook CLI and local server, and the agent-pics import exit silently. `new URL(...).pathname` and `import.meta.url === \`file://${argv[1]}\`` don't decode "%20"; `fileURLToPath` fixes it. | Open |
| 30 | **The design doc has drifted from the build:** 3 setup steps vs 6; Primary/Secondary vs 1st/2nd; the note as the only reason vs tags plus a note. Update `02-screens.md`, or confirm the changes were meant. | Open |
| 31 | **Home and building options don't match.** Building outdoor space has "Other", the home's doesn't; "Corner" is a single chip with no No. | Open |
| 32 | **The dev server logs 404s** for `/api/dev/notebook/session` and the stand-in photo links. Noise that hides real errors. | Open |
| 33 | **Too much is tucked away.** The Access panel holds Studio-wide tool settings inside the comp report; the Mentee tab says "No reports yet" without saying whether there are mentees; "Archived (0)" shows when nothing is archived. | Open |
