# Dispatch 27: Comp report, Noble's second walk, the fixes before Tuesday (CR-9a)

**Dispatched by:** the Noble-sequel orientation thread, for Kimani · 2026-12-05 · **To:** a build thread in Mason's lane
**Builds from:** `docs/comp-report/feedback/2026-12-04-noble-sequel/notes.md`. Every NS-n marked **D27** is
yours. Read that file first, then `../2026-12-04-local-walk/notes.md` (what #196/#197 already fixed).
**Deadline:** merged by **Monday 2026-12-07** evening. Kimani shows the tool to the whole team on Tuesday 12-08.
**Runs beside:** Dispatch 28 (the parser, Abacus's lane). Don't touch `engine/parser/`. If an item needs it, say so in your PR.
**Protocol:** `docs/dispatch/README.md`. **Open a PR to `claude/main` when done; never merge.**

## The goal

Everything Noble tripped on that's plainly a bug or plainly copy gets fixed. Then Tuesday's demo doesn't show
it, and the holiday beta starts clean. Anything that's a design call waits for Kimani on Monday (D-30, notes
NS-20 to NS-27). Don't build those.

## In scope

Work in this order. The bugs come first, so a partial PR is still worth merging.

1. **NS-3:** a "can't be sorted" row can be removed on Add comps, by its × and by Hubert. Add a "Remove all
   that can't be sorted" action when there are any.
2. **NS-4:** the remove control on Add comps rows (a dropped file and a single comp) shows on hover and on
   keyboard focus. Find why it doesn't.
3. **NS-5:** the email preview modal stacks above Hubert's panel. Reproduce it on `claude/main` first: #196
   moved dialogs into a portal, so this may already be gone, or it may be a z-index between the portal and
   Hubert's panel.
4. **NS-2 (drop path):** a dropped export or PDF never adds the home itself. Use the parser's result from
   Dispatch 28 if it has merged. If not, match the address and unit on the server, where #196's link check
   lives (`server/api/links.ts`).
5. **NS-6:** no agent-facing text says "the mentors" (`src/views/workspace/check.ts`; grep the rest). Say the
   rule in plain words. For example: "It has private outdoor space and 5G doesn't. Outdoor space moves price a
   lot, so leave it out, or keep it as context and say why in its note."
6. **NS-7:** "service" stops appearing in comp descriptions as a bare word. Find the source: the writer's
   prompt, `tag-facts.ts`'s labels or the factor's name in `engine/catalog/factors.ts`. Say "doorman" /
   "no doorman" / "concierge". If the fix is in the engine's words, keep it to labels and tell Abacus in the PR.
7. **NS-8:** reproduce a comp that keeps "needs tags" after its facts are saved. Fix it, or write down why
   it can't be reproduced.
8. **NS-14:** Continue past unfinished tags or tiers asks first ("2 comps have no tags. Continue anyway?")
   instead of refusing. Gate rules that change the numbers (a comp with no tier) stay as they are. Only tags
   and notes become skippable. Put it in the PR in one line, so Kimani can revert it if NB-8 says otherwise.
9. **Copy (NS-10, 11, 12, 15, 16, 17, 19):**
   - Step 3's name is **"Laundry & outdoor space"** (`SHARED_NAME`). Update its Hubert line to match.
   - Add comps: cut "; you check its facts on Sort" and the tips. The drop zone reads as two numbered lines:
     "1. Drop the StreetEasy comp report export." / "2. Adding more comps? Drop their links here." Merge the
     top and bottom texts.
   - Headline: "Headline (the opening line of your email)".
   - The text message: "Hey, just sent your comps report, it's in your inbox." No signature, no subject line.
     Keep the client's first name if the template has one.
   - Interior size gets an ⓘ hover tip: "Estimate only if you can get within 25–50 sq ft."
   - Done's checklist: one line saying it's the agent's own list and nothing is sent.
   - Kimani's standing rule applies: no obvious subtitles. Anything new goes behind an ⓘ or isn't said.
10. **NS-13:** take "Check the next" off the scrolled Sort.
11. **NS-18:** if "Open in Gmail" uses Gmail's web compose URL, add `authuser=` with the signed-in agent's email,
    so it opens their Casa account when they're signed into it. If it's a `mailto:`, leave it and say so in
    the PR. Don't build an account picker (Monday).

## Out of scope

- NS-20 to NS-27 (Hubert collapsed, the overview's place, a recommendation field, one-at-a-time Sort, sponsor
  units, which export to teach): Monday's calls.
- The parser (Dispatch 28).
- Phones.

## Done when

- Every suite in `docs/dispatch/casanova.md` step 6 passes. Add a test where an item has logic: NS-2, NS-3, NS-8, NS-14.
- Walk the flow once locally on Noble's home (Basics from the fixture's 61 Eastern Parkway #5G row; drop
  `docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv`). Before 28 merges
  it still shows "can't be sorted" rows, so check that you can remove them. Put screenshots in the PR.
- The PR lists each NS-n: fixed, already fixed on `claude/main`, or not reproduced.
- Update the "Where it goes" column in the notes for your items. Mark your Dispatch Ledger line (README rule 11).
