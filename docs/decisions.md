# Pending decisions

Everything waiting on Kimani, across every track. **The quickest way to answer is the Casa Answer Sheet**
(https://claude.ai/artifact/AMbuGGXf2FFfszUpZtARmA), which carries all of this plus PR questions and team
feedback; Casanova records what you pick here. **Or answer inline:** open this file on GitHub, click
the pencil, replace a *type here* placeholder with your answer (a letter is enough where there are
options), and commit. Casanova folds each answer into the right design doc, logs it there, and moves
it to **Resolved** at the bottom.

**Urgency:** `Now` · `Soon` (before the named dispatch reaches it) · `Later` · `Parked` (a paused
track). **Size:** `Quick` — pick one · `Think` — needs a real look.

Last updated 2026-10-29 (answer sheet of 2026-10-28: AC-1/5/6, CR-2, FB-1 to FB-5, NB-26, PP-4 to PP-12, TD-18;
new on the sheet: HB-1 to HB-7 from `docs/comp-report/hubert-plan.md`, CR-7, TD-19 to TD-22).

**What blocks the next builds:** nothing. Dispatch 13 (the writer, CR-5) and Dispatch 12 (the profile
pic roster) can run now. One setting of yours unlocks more: the Jev key, for Dispatch 10's phase 2.

## Index — open

| ID | Decision | Urgency | Size | Blocks |
|---|---|---|---|---|
| D-17 | Two questions for counsel | Later | Quick (counsel) | the pilot; factor 18 |
| D-25 | The fair-housing list, and "appraisal contingency" | Soon — before agents copy writer drafts | Think (Hannah) | QA's compliance list (Dispatch 13) |
| D-26 | Moving Casa's work onto Casa-owned accounts | Later — after the comp report settles; keys sooner | Think (with Erez) | `docs/casa-accounts-transfer.md` |
| D-27 | The design port: what the handoff changes | Now — Mason builds on the defaults (Dispatch 14) | Quick (object only) | Noble's walk-through |
| D-28 | Noble's walk-through: 28 calls (NB-1 to NB-10 answered 2026-10-21, NB-23 on 2026-10-27, NB-14 A and NB-15 A on 2026-10-29; the rest of NB-11 to NB-28 open, plus NB-29, buyer urgency) | Soon — Phase A builds on the defaults | Quick each | Dispatches 15–24 |
| D-29 | The bosses' demo: what changes (answered 2026-10-22) | Now — Dispatches 25 and 26 build on it | — | Dispatches 25, 26 |
| D-30 | Noble's second walk: Monday's design calls (NS-20 to NS-27) | Now — Monday 12-07, before Tuesday's team demo | Quick each | Dispatch 25/26 order; the beta |
| D-31 to D-34 | Zach's walk (2026-12-14): the step's label, the deeper data, picking comps for the email, the flow's length | Soon — the holiday beta | Quick (31, 33), Think (32, 34) | ZS-3 to ZS-7 |

Answered on 2026-09-29: D-1 to D-11, D-13, D-14, D-16, D-18 to D-23. They're in **Resolved**, with where
each was applied.

## Your actions

- [x] ~~Protect Netlify's non-production deploys.~~ Done: deploy previews answer 401 (Mason, #53).
- [x] ~~Name and start the three new sessions.~~ Surveyor, Mason and Abacus, all merged.
- [x] ~~Tell Casanova which Netlify plan the site is on.~~ Credit-based.
- [x] ~~Enable Netlify Identity.~~ On, with email confirmation and Google.
- [x] ~~Set `CR_ADMIN_EMAILS`.~~ Done, and you're signed in as an admin.
- [x] ~~Finish CR-1's step 6.~~ You've tried a Gmail that's on no list. Mason confirms the refusal from
  the sign-up log and closes CR-1.
- [ ] **Now — walk the new comp report on production** (#57). Make a new comp from 100 Barclay
  #17L's link, add five comps by link and confirm them, then tier and note them on Sort. Give your
  number on Findings, then pick a headline and copy the email on Send. Leave notes with Ctrl+. as you go.
- [ ] **Soon — confirm CR-1's step 6 in Netlify's log.** Go to **Logs → Functions → identity-signup** (or
  `identity-validate`) and find one line with `"allowed":false` from your Gmail test. No session can
  read those logs.
- [ ] **Soon — skim Jev's seven questions** (wording at the end of #56's description). Phase 2 goes live
  on the reviewed text. Casanova has read them and found nothing to change.
- [ ] **Optional — brand the Google sign-in.** Google's screen says "Netlify Identity" because sign-in
  uses Netlify's default Google client. To make it say Casa Blanca, paste your Google Cloud client's
  ID and secret into Netlify → **Identity → Registration → External providers → Google**, not into
  environment variables.
- [x] ~~Delete the 11 merged branches, and `samplepics`.~~ Done (`samplepics` 2026-11-05, TD-8).
- [x] ~~Give Casa sessions their own cloud environment.~~ Done 2026-10-13: no `DATABASE_URL` in it.
  The old one still carries it, for any track still running there. It holds MindBinder's database address, and every Casa session carries it.
- [ ] **Soon — label 30 listings for Jev's calibration** (Dispatch 10 phase 2), once Arbiter's phase 2 PR
  merges. The sheet is `docs/comp-report/jev-labels.csv`, and how to fill it in is in
  `docs/comp-report/jev-calibration.md`. It takes about 20 minutes, and Hannah could do it instead. It
  doesn't need the key: do it before any Jev output exists.
- [x] ~~Set up the dev notebook (#54).~~ Done: `DEV_NOTEBOOK_KEY` is in the Casa cloud environment and
  works (2026-10-13).
- [ ] **Now — sort the team Feedback list:** FB-1 to FB-5 routed 2026-10-28 (all A: FB-1 with the profile pics
  work, split into project threads as needed; FB-2 the roster's Instagram field now, builder tag lines later; FB-3
  and FB-4 the post builders' first dispatch; FB-5 queued for the post builders after the live run). FB-6 is open.
  Then
  on the notebook page (*Team feedback*) **Make a note** on
  anything worth acting on. Sessions now read the list too (`--feedback`, without emails), so Casanova
  can propose the sort; the button is yours, because notes are.
- [ ] **Later — build the house glossary with Noble and the mentors.** The draft is ready:
  `docs/comp-report/research/glossary-draft.md`, with 152 entries and 12 questions for Noble at the top.
- [x] ~~The Jev keys.~~ Done 2026-10-21: `AI_GATEWAY_API_KEY` (Casa's Vercel team) and `CR_DECIDE_KEY` in Netlify and
  the cloud environment. Production reads them: the decide readout shows `jevKey` and `sessionKey` true, and zero
  retention on until the next deploy: Casa's Vercel team isn't on Pro, so `CR_JEV_ZDR=off` is now set. Jev stays
  off until Casanova builds the admin toggle Kimani asked for in place of `CR_JEV_MODE`, and Arbiter's go/no-go passes.
- [x] ~~Change the credential in the email-signatures doc.~~ Done (Kimani, 2026-10-20).
- [ ] **Later — for Noble, the thresholds that flag most comps:**
  - the floor band (±3, from Frankie's email) flags 8 of Hannah's 11 comps;
  - Kara's ½ mile flags 6 of the sample's 11, five of them Primary.

  Noble sets them, or confirms them.
- [ ] **Later — show Noble the "differences between comps" approach** (design §6.6). It replaces
  house adjustment values with what the comps themselves show, and it builds on his point that prices
  already carry their features.
- [ ] **Queued behind the comp report — when you want them back:**
  - **The Stories motion-graphic generator,** for Instagram Stories: parked on
    `claude/motion-graphic-stories-hlpirk` (`docs/parked/`). It's a Vite-built React prototype to port
    into the studio.
  - **The agent CMS and agent sites:**
    - Slice 5 (SEO and Google reviews) is ready to dispatch.
    - Slices 2–3 (the visual port) wait on your Wix capture.
    - The CMS holds 1 agent of about 110; Dispatch 12 seeds the roster.
    - Yours: Sam Valk's bio and neighborhoods, and confirming the production origin.
  - **The QR generator:** merge it when there's a gap (D-16).
  - **Your caption tracker** (a Claude artifact, linked from the carousel builders): it may become part
    of the studio later.
- [x] ~~Noble's way in.~~ Done 2026-10-15: invited by email, signed in with a password (his Google sign-in was refused; see NB-28).
- [x] ~~The Casa account move.~~ Done 2026-10-20/21: the repo is `Casa-Blanca-Real-Estate/casablanca`, sessions run in the Casa Blanca Claude account, and the keys are on Casa accounts (the Key Maker tracks them). D-26's open questions remain below.
- [x] ~~The last of TD-14.~~ Done 2026-10-21: `CR_INSPECT_KEY` and `CR_TEST_KEY` are in the cloud environment too.
  A session confirms them in the Casa environment when Dispatch 23 items 3–4 start.
- [x] ~~Sit down with Noble (TD-9).~~ Done (Kimani, 2026-10-21). What came of it (the glossary's questions, the
  thresholds, the differences approach) isn't recorded yet: tell Casanova, or leave a dev note.
- [ ] **Turn off the GitHub Pages copy of the studio before the move** (D-26 Q7, AC-7). Not used (2026-11-05);
  you're flipping it yourself.
- [ ] **Soon — a co-op and its StreetEasy export** for the co-op sample (TD-15); **test an invite end to end** (TD-16);
  **Noble on the size-scale bands** (TD-17); **record the next walk-through** (TD-13).
- [x] ~~Swap the Anthropic key in Make (TD-18).~~ Done 2026-10-28. The connection "My Anthropic Claude connection" feeds
  the live **Mailchimp ISO Blast Automation** (its three Claude steps). Give it its own key from Casa's Anthropic
  workspace, update the connection, check one run, then revoke the old key.
- [x] ~~`CB_PICS_TOKEN` and `CB_CMS_TOKEN`.~~ Done 2026-10-21. Production now answers 401, not 503, for the roster and the CMS.
- [ ] **Soon — read the writer's house voice and its eval drafts** (Dispatch 13, phase 1's PR). CR-3, 2026-10-21:
  "Wait for the eval drafts first": the writer doesn't write enough yet to judge the voice; it seems fine, and it
  may not need much more than it has. The
  style file is `tools-src/comp-report/server/house-voice.ts`, quoted in the PR. `CR_EVAL_ANTHROPIC_API_KEY` is in the
  cloud environment (2026-10-21), so Mason can run the real eval in a new session (well under a dollar).
  Your first read (CR-3, 2026-10-21): "It seems fine, but there's not enough writing yet to tell. That may be all it needs."
  **The eval drafts are in (2026-10-29):** `docs/comp-report/writer-eval-2026-10-29.md`, twelve real drafts (two
  reports, three lengths), with a short read at the top. 11 of 12 pass QA. Four things you might want changed in a new
  voice version: it adds its own points to Things to consider; one headline names a single price; carrying-cost lines
  repeat on every comp; the text message carries the email frame. Answer: keep the voice as is, or revise it.
  **Answered (CR-3, default A, 2026-10-29): revise it.** All four fixed in a new voice (`house-2026-10-29`,
  prompt `cr5-2026-10-29`) and rerun: `docs/comp-report/writer-eval-2026-10-29-rerun.md`. Left: read the rerun.
- [ ] **Parked — profile pic:** 3–5 hard portraits for the Phase 1 re-cut, then the outpaint key.

---

## Open

### D-17 · Two questions for counsel
`Later — (1) before the pilot, (2) before factor 18 gets a value` · `Quick — forward to counsel or a closing attorney`

CR-R (Surveyor) found two legal questions research can't settle. Both are in
`docs/comp-report/research/adjustments.md`, with sources.

1. **Is a CMA an "appraisal" under New York law?** Executive Law §160-a defines appraisal broadly. The
   Department of State's appraiser FAQ and the §160-jjjj(3) carve-out come close to excluding a
   comparative market analysis by a licensed agent, but no DOS page says so outright. The disclaimer
   (D-13, approved) says it isn't one.
2. **Sponsor sales: does transfer tax the buyer pays count toward the taxable consideration?** A NYC law
   firm says it raises it; the TP-584 instructions say it's excluded. This only matters if the tool
   ever computes the sponsor arithmetic (factor 18).

**Answer →** _type here — who it went to, or their answer_

---

### D-25 · The fair-housing list, and "appraisal contingency"
`Soon — before agents copy writer drafts` · `Think — Hannah, or counsel through her`

QA's one hard block is compliance (D-2). Dispatch 13 asks for "a fixed, reviewed list" of fair-housing
terms, and nothing else. Mason drafted the list from HUD's advertising guidance and New York City's
Human Rights Law: `tools-src/comp-report/workspace/fair-housing.ts` (version `fh-2026-10-14`).

1. **The list needs a reviewer.** A term on its hard list blocks Copy outright ("adults only",
   "perfect for young professionals", "no Section 8", "school district", "safe neighborhood"). A word
   on its near list ("family", "church", "school") warns, and the agent acknowledges it before copying.
   Who reviews it: Hannah, or counsel through her? School zones are on the hard list because design
   §14 keeps them out of client copy until Hannah approves wording.
2. **"Appraisal contingency."** "Appraisal" in client copy is a hard block (§9.3), so an agent who
   writes about waiving the appraisal contingency in the next step can't copy the email. Keep that,
   or allow the phrase as a deal term?

**Answer →** **Q2 (CR-2), Kimani 2026-10-28: A, keep it blocked.** Keep a note for the day Casa does appraisal
work, so the block can be loosened where it's needed: this line is that note. Q1 (who reviews the list) is open.

---

### D-31 to D-34 · Zach's walk: the calls it raised
`Soon — during the holiday beta` · `Quick (D-31, D-33) · Think (D-32, D-34)`

Zach Spiess ran a real buyer report (12-13) and walked Kimani through it (12-14). Findings and what was built:
`docs/comp-report/feedback/2026-12-14-zach/notes.md`.

| # | Call | Recommended | Your answer |
|---|---|---|---|
| D-31 (ZS-3) | The progress row's 4th step: "Email" (built), "Review & send", or "The email"? | Email | *type here* |
| D-32 (ZS-4) | The deeper data: a PDF the agent attaches, or a link to a read-only page; which pieces (the comp table, the home's listing history, price by contract date); and one chart in the email (the home's listing history?). With Noble and Hannah | Settle the pieces with Noble and Hannah first; then a link page | *type here* |
| D-33 (ZS-5) | Build the email-comps picker as planned (`email-comps-plan.md`): the agent ticks comps at any tier, the tiers stay the default and keep driving the range | Yes; same box for an added 2nd-tier comp, no cap | *type here* |
| D-34 (ZS-7) | Is the flow too long? Zach's 5H report: 61 min to Send (details 12, add comps 19, Sort 22, your number 7). What did agents say at the holiday party? | Wait for the party's answers; tags are already your rework | *type here* |

### D-30 · Noble's second walk: Monday's design calls
`Now — Monday 2026-12-07, at the office` · `Quick each`

Noble ran a real comp on 2026-12-04. The full findings are in
`docs/comp-report/feedback/2026-12-04-noble-sequel/notes.md`. The bugs and copy fixes are already out as
Dispatches 27 (UI) and 28 (the comparables CSV). These are the calls left for you. Each has context in the
notes under its NS number.

| # | Call | Recommended | Your answer |
|---|---|---|---|
| NS-10 | Step 3 as two steps, Laundry, then Outdoor space? (D27 renames it "Laundry & outdoor space" meanwhile) | A — keep one step, renamed. Split only if the beta shows confusion | *type here* |
| NS-13 / NS-23 | Sort and tags one comp at a time (Dispatch 25's direction), or keep the scrolled list for the beta? | Keep the list for the beta (D27 fixes it). Run 25 after | *type here* |
| NS-14 | Tags and notes are skippable with a warning (D27 builds this; it touches NB-8) | Yes | *type here* |
| NS-17 | Which other fields get hover tips like interior size's | Only where an agent would hesitate: size, floor, monthly costs | *type here* |
| NS-18 | "Open in Gmail": an account picker, or Copy only? (D27 adds `authuser`) | Keep both; `authuser` covers most cases | *type here* |
| NS-19 | What the email's "Plan the offer" button does for the client | Opens a reply to the agent, with a subject line | *type here* |
| NS-20 | Hubert collapsed by default, with a first-run "Ask Hubert anything" tip | Yes, for the beta | *type here* |
| NS-21 | The overview after the per-comp steps (reverses Dispatch 26 item 2) | Yes | *type here* |
| NS-22 | An optional "Your recommendation" field after Things to consider | Yes, optional, with Noble's prompt text | *type here* |
| NS-24 | Sponsor unit, as a kind beside resale and new development | Yes, after Tuesday (Abacus) | *type here* |
| NS-25 | Which export to teach: the PDF (Print → Save as PDF) or the CSV | The PDF, plus a short screen recording | *type here* |
| NS-27 | The home's outdoor space size | No | *type here* |

### D-29 · The bosses' demo: what changes
`Answered 2026-10-22 — Dispatches 25 and 26 build on it`

Kimani demoed the comp report to Erez, Hannah and Kara on 2026-10-22. The capture and his decisions are in
`docs/comp-report/feedback/2026-10-22-bosses-demo/notes.md`; **its last section is the record.** In short:

1. **The target stays for both sides;** the buyer's is labelled "Client's budget". D-4 is unchanged.
2. **A per-comp review on Sort, the human first** (reverses D-27 item 6 for the per-comp take): a modal
   flow, one comp per step, for every comp, before it's tiered, because the reasoning is how the agent picks
   the tier. Practice agents write their reasoning, get Hubert's feedback, then may see his take. Full agents
   see his take first and edit it. The agent always sets the tier. Hubert flags a weak comp. Dispatch 25.
3. **The Designed email is the report:** first on Send, a box per comp with a real photo, an overview on top,
   no price table in it. **The client's words are a separate step on Send,** written for the client from the
   whole process: practice agents write them and get feedback first; full agents edit the writer's draft.
   Text follows the email; Full and Short stay as fallbacks. Still a pasted email; a hosted page, PDF and the
   Gmail draft (NW-102) come later. Dispatch 26.
4. **Optional fields stay;** the tool is part of agent training.
5. **Order:** the live listing read fix, then 25, then 26, then 21, then 23.

**Answer →** Kimani, 2026-10-22, in the debrief thread: as above. The two questions raised there are answered:
the per-comp review covers every comp, before tiering; the client paragraph is its own step at Send, not the
Sort note.


---

### D-28 · Noble's walk-through: the calls it raised
`Soon — Phase A (Dispatches 15–24) builds on the recommended defaults; answer to change one` · `Quick each`

Noble walked the comp report on 2026-10-15; Kimani's notes after it are 102 numbered points in
`docs/comp-report/feedback/2026-10-15-noble/00-items.md`, triaged in reports 01–07, planned in `09-plan.md`,
with the Claude Design handoff in `08-claude-design-handoff.md`. The 28 calls it needs are on the answer sheet
as **NB-1 to NB-28**, each with its context and a recommended default. The biggest:

- **NB-13:** Hubert sees the target and the agent's own number after the reveal (revisits D-4's "never").
- **NB-8 / NB-9:** whether full agents still need a note when they've tagged (revisits D-27 item 3), and
  whether tags the data settles are suggested or pre-filled.
- **NB-18 / NB-20:** what Hubert may write (propose and confirm), and whether the writer moves to Collister.
- **NB-22 / NB-23:** sessions read production through a keyed, redacted inspection API; mentors see every
  report, read-only.
- **NB-25:** the tracks already running start Phase A now; new tracks and production keys wait for the
  Casa account.
- **NB-28:** Gmail drafts through a Casa-internal Google client (Phase B).

**What waits for your answer, not the default:** NB-1 (NW-002's relabel), NB-2 (the type model, NW-018 a) and
NB-8 (NW-046, which changes D-27's Save rule) are built only on an A answer. Dispatch 22a doesn't merge until
NB-23: deploying it lets every mentor read every report (answered A, 2026-10-27: 22a can merge). Samples stay admin-only on the server until NB-24.
Dispatch 21 item 1 builds on NB-19 A (B moves it to Collister). Dispatch 23 items 3–4 (the inspection and test
keys) wait on NB-22 and TD-14, and run from Casa's account only.

**Answer →** **Kimani, 2026-10-21 (answer sheet), NB-1 to NB-10.** Four differ from the defaults: NB-3, NB-4,
NB-5 and NB-9.

| NB | Item | Answer | Applied |
|---|---|---|---|
| NB-1 | NW-002, the target | A: one number, relabelled. "Might revisit after the next walk-through with Hannah, and add a range toggle. One number works for now." | Dispatch 20 builds the relabel |
| NB-2 | NW-018 a, the type model | A: condo or co-op stays the pricing basis; a type label with sponsor and HDFC flags | Dispatch 16 (#80) |
| NB-3 | NW-020 b, email photos | **B: copy them into Blobs at copy time**, served from a public unguessable route. "We'll want to hold on to these photos per listing anyway for future reference." Replaces the design of record's "linked" | phase B; the listing read keeps full image URLs |
| NB-4 | NW-012, the condition step | **B: "Well kept"**, not "Good" | Dispatch 16 (#80) |
| NB-5 | NW-028, the word for "tag" | **C: "Tags", with an ⓘ** | Dispatch 15 (#79) |
| NB-6 | NW-026, ★ and tier | A: ★ sets 1st; 2nd or ✕ clears it | Dispatch 15 (#79), as built |
| NB-7 | NW-044 b, an overridden fact | A: a fact, marked "changed", StreetEasy's value kept | Dispatch 15 (#79), as built |
| NB-8 | NW-046, note and tags | A: practice agents need both; full agents need tags, the note optional. Reverses D-27's Save rule. "Open to C (a note only when a comp has no tags): hold it as a future alternative" | Dispatch 15 (#79), as built |
| NB-9 | NW-059 b, derived tags | **C: pre-filled for full agents, suggested for practice agents**; contradictions clear themselves | Dispatches 16 (#80) and 20 |
| NB-10 | NW-045, 059, the size scale | A: Similar within ±10%; smaller or bigger 10–25%; much past 25% (house-method configuration; TD-17, Noble's word, still open) | Dispatch 16 (#80) |

**Kimani, 2026-10-27 (answer sheet), NB-23.** As recommended.

| NB | Item | Answer | Applied |
|---|---|---|---|
| NB-23 | NW-088 a, what mentors see | A: every agent's report, read-only (no assignment to keep up). Agents are told in the list's copy that mentors and admins can read their reports | Dispatch 22a, mergeable once reviewed |

Then, the same day, in the thread: everyone's reports go on a tab of their own, apart from your own, for admins and
mentors; and each mentor keeps a list of their mentees, picked by name, which Everyone's filters to by default
(All agents is one click). The list is a filter, not a permission: mentors still read every report. Built in 22a (#101).

The rest of NB-11 to NB-28 are still open on the sheet.

---

### D-27 · The design port: what the handoff changes
`Now — Dispatch 14 builds on these; object on the answer sheet (DP-…) before it merges` · `Quick`

Your design handoff (`docs/comp-report/design-port/`, 2026-10-14) is newer than the design of record, so
**where they differ, the handoff wins** (Casanova's reading: it's your own later design). What that
changes, as Dispatch 14 builds it:

1. **The Gate** replaces D-1's skippable call: `practice` agents can't skip and write a why of 100+
   characters; `full` agents can skip.
2. **Tier labels 1st / 2nd / ✕** replace D-20's Primary / Secondary / Excluded, held until Noble's testing.
3. **Findings locks until every comp has a tier, a note and a tag** (02-screens had nothing required on
   Sort). Tags are new: the prototype's list, at least one per comp.
4. **Co-op is in, and the default** (01-design had co-ops "next"), with no-SF hiding everywhere.
5. **The target price moves to the first modal**; D-4's rule is unchanged (Hubert sees it only after the
   neutral result; never in the email).
6. **The assistant is Hubert**, guide only.
7. **A fourth email format, Designed;** **one ★ anchor per report;** **shared-feature pickers** on the
   home and every comp; **a Done screen** with typed-in outcomes (D-19's fallback; automatic later).

**Kept from the design of record:** Buyer stays the default side (the screenshots show Seller); D-21 (Copy
waits for a headline); D-4; no invented listings from Hubert; "True estimate" on Findings only, never in
the email.

**Where the handoff left it open, Dispatch 14 built it this way** (object to any in a dev note; each is a
small change):
- **Saving a comp needs a note and a tag for every agent.** The handoff's form asks both levels; only the
  Gate's why differs by level. Save is a real disabled button until both are in.
- **A tier can't be cleared once given**, only changed (the reasons are append-only). ✕ is the way out.
- **"True estimate" is the range** (the 48px figure is low–high, as the screenshot draws it); the engine's
  point estimate is under "How this was worked out".
- **Hubert's chips that promise what he can't do were reworded** to the nearest thing he can answer (he
  never sees the agent's number or the email, can't redraft, and can't search the market): for example
  "Find more sales like X" became "Which comps are most like X?". The rest are the prototype's words.
- **The progress row locks with the CTA:** Findings until every comp has a tier, a note and a tag; Send
  until the agent has given their number or skipped.
- **Send's Full and Short are plain text** (the source of truth, which QA reads); Designed is the
  branded view of the Full draft. One edited draft at a time: editing another length starts over.
- **The Text tab keeps the disclaimer** (QA requires it), so a text runs to about 500 characters.
- **Done's first tile reads "What the sales support",** not "True estimate" (Findings only).
- **Reports' third column is headed "Side"** (the prototype's "Client" sat over Buyer/Seller; the
  client's name is under the address).
- **A co-op report counts co-op comps only** (the engine's like-for-like rule): condo comps in a co-op
  report count in nothing, and Sort and Findings say so with a one-click switch. Set the type to match
  the comps.
- **A co-op shows no per-SF figure even with a size** (the engine prices co-ops without $/sq ft), and a
  condo without a size shows none anywhere, the email and Hubert's draft lines included.

**Answer →** **Kimani, 2026-10-15 (answer sheet): all eight as built** (DP-1 to DP-8), and DP-6 adds free-text tags as well as the prototype's list. Built in #77; free-text tags go with Dispatch 13 phase 2. Mason's case for a Condo default is on the sheet (DP-9) for after Noble.

---

### D-26 · Moving Casa's work onto Casa-owned accounts
`Later — after the comp report settles (question 1 sooner)` · `Think — some are Erez's`

Erez asked for a Casa Claude account, and for the repo and services to move to Casa accounts. The plan,
inventory and problems are in `docs/casa-accounts-transfer.md`, with the claude.ai side added from the Casa
Blanca Project. Settled so far: `casacalliste@gmail.com` **stays** Casa's identity, made Casa-held
(Kimani, 2026-10-14); the Post Log **is** the caption tracker (Casanova). Still open, for you or Erez:

1. **Move the API keys first?** Anthropic, the AI Gateway (Jev) and Firecrawl process comp report data.
   Moving them to Casa accounts before the pilot widens is independent of GitHub and Claude. And make
   every new key (Jev, the writer's eval key) on a Casa account from now on.
2. **Which Claude plan Casa buys, and who's the second admin,** with enough headroom for parallel tracks.
3. **Erez's line on the two accounts:** status and planning readable from your personal Claude (through
   the repo), with client data, agents' details and comp reports kept in Casa's?
4. **The Casa desk:** move it, or keep it personal and free of work data?
5. **What stays yours** (reusable patterns, anything your contractor agreement covers)?
6. **A second owner** on the GitHub organization and each service account: who?
7. **Is the GitHub Pages copy still used?** If not, it's turned off before the move.

**Answer →** **Kimani, 2026-10-21 (answer sheet):**
- **Q2 (AC-2):** "For now, Pro for $20/mo. Will upgrade to Max 5x if weekly use demands it." No second admin
  yet; `success@casa-blanca.com` later if needed.
- **Q3 (AC-3):** A, that line: status and planning readable from the personal Claude through the repo; client
  data, agents' details and comp reports stay in Casa's account.
- **Q4 (AC-4):** "Moved already, no?" Yes: the Casa desk is in the Casa account
  (https://claude.ai/artifact/PyiLHNqBZhCyyQYZRXWZco), so it's work-only from here. The personal copy goes in
  the clean-out.
- **Q7 (AC-7), 2026-11-05:** not used. Turn it off before the move; Kimani flips it himself (on **Your actions**).

- **Q1 (AC-1):** done already (the keys moved, 2026-10-21).
- **Q5 (AC-5), 2026-10-28:** methods and patterns (the dispatch method, skill structure, tool design systems) are
  how he works, not Casa IP; his contract's IP clause was scoped to the media he makes. The Answer Sheet and the
  Dispatch Ledger were first made in his personal Claude, with dated proof; some pieces were adapted from MindBinder
  work. "Don't worry so much about what stays mine."
- **Q6 (AC-6), 2026-10-28:** the second owner is Kimani himself, on his personal Google address (kjocalliste@gmail.com).

All seven are answered.

---

## Resolved

### Answered by Kimani, 2026-09-29 — applied in design v0.5 (`01-design.md`) and `02-screens.md`

| ID | Decision | Answer | Applied |
|---|---|---|---|
| D-1 | When the agent gives their call | "Agreed, C." Before the reveal, skippable | §3, §3.1; `02-screens.md` Findings |
| D-2 | Compliance as the only hard block in QA | "Sure A, for now." | §9 |
| D-3 | How agent estimates are worded for clients | "Agreed, A." "agent's estimate" | §9.5 |
| D-4 | When the assistant first sees a target price | "Yes A." Hidden until the neutral result exists | §8.5; Findings |
| D-5 | How much the tool coaches versus drafts | "A. We'll loosen it over time by the count of the user's comps in the tool." | §8.3 rule 9 |
| D-6 | When to ask what kind of argument they want | "Yep, A." Only when ambiguous | §8.3 rule 10 |
| D-7 | The client profile's dimensions | "Agreed, B now, A later." | §8.6 |
| D-8 | Voice samples: attestation and visibility | "Attestation is good, and mentors/admins should be able to see an agent's samples and style profile." | §8.7 |
| D-9 | Keeping property records across agents | "A." Kept and suggested across agents | §12, §14 |
| D-10 | Deal-terms modules in v1 | "B." Buyer traditional purchase and seller pricing | §6.7 |
| D-11 | The training gate's rules | "1. We'll gate it to their first 5 actual deals. Once they close their 5th and graduate out of mentorship, they'll unlock the tool in full. 2. Either. 3. Both. 4. Yes." | §11 |
| D-13 | Disclaimer wording | "Approved." | §14 |
| D-14 | When to research interaction magnitudes | "Might not be necessary anymore" (Noble: prices already carry features). Closed: no magnitude research; the interaction map stays as structure | §6.6 |
| D-18 | Order and compounding of adjustments | Kimani asked how adjustments come from comps, and for a way to see how much two similar listings differ in price and why, for buyers above all. Replaced by "the differences between comps" | §6.6 |
| D-19 | Recording each report's outcome | "Yes B." Automatic first, a one-tap ask second, never a block | §12 |
| D-12 | The MindBinder Jev handoff | Kimani had a MindBinder session package it instead of adding the repo. In: `docs/comp-report/sources/jev/` | Dispatch 10 |
| D-16 | Branches | "QR: merge later, stories: park, samplepics: delete. Otherwise done i think." The 11 merged ones are deleted; `samplepics` is Kimani's to delete; the QR generator waits for a small dispatch | `docs/parked/` |
| D-20 | Tier labels agents see | "Hold on A for now, we'll revisit later." Primary / Secondary / Excluded | `02-screens.md` |
| D-21 | A headline before the email can be copied | "Sure, A. We'll revisit once we start testing with Noble properly and other agents after that." | `02-screens.md` Send; §10.2 |
| D-22 | Where the client's name is asked | "A, the new comp modal. Should be asked at the earliest point we can make sense of, alongside buyer or seller." | `02-screens.md` The home |
| D-23 | "Didn't sell" as a fourth group | "Sure, yeah A." | §6.3; Dispatch 08 phase 2 |

### D-24 · Where agents' contact details come from — answered 2026-10-21
Dispatch 12's one-time roster import (about 110 agents: names, titles, emails, phones). **Kimani (PP-1): A, the
email-signatures doc, for now.** His longer view: Casa builds its own store of agent info and headshots, with
the CMS serving the whole Creative Studio, the comp report included; an Agent Character Poll on the studio,
where signed-in agents fill in their own details (possibly gating the tools behind it, decided once the poll
exists), prefilled from the signatures doc. Alternatives: a FileMaker export (he'd need a walkthrough), or
better, FileMaker's API if it has one. Already-filed photos import as **placed** (PP-2, 2026-10-15).
**Applied:** Dispatch 12 phase 2 parses the doc; the poll and FileMaker are new work, not dispatched.
**The import's review (PP-4 to PP-12), Kimani 2026-10-28:** Annika Yan as `a.yan@` (inactive); Vega-Gorsun;
Franceiry; the agents sharing a phone (PP-7) and the two with none (PP-8) import with no phone; Cecilia Rubenstein
not linked to `cecilia-c` (unsure); Emma Caldicott as **Emma Liuzzi**, same email, and the roster gains a field for
former names and aliases so Caldicott stays searchable; everyone with photos but no signature is added (he toggles
the inactive ones in the CMS); already-filed photos dated Sept 29 for now. PP-3 (Esther Wang) is open, defaulting
to the doc. FB-2 adds an Instagram handle field to the roster now.

### D-15 · The esbuild / `@netlify/blobs` rule — resolved 2026-09-28
The rule was wrong. Netlify bundles every v2 function with `nft` whatever `node_bundler` says, and that
ships `@netlify/blobs` fine. The one setting that did take effect, `node_bundler = "none"` on
`agent-store`, was written to obey the rule and shipped no `node_modules` at all, so the agent CMS
backend returned 502 in production. Evidence: `docs/comp-report/cr1-esbuild-blobs.md` (Mason, CR-1).
**Applied** in `bd30b53`: the override is gone, and `CLAUDE.md` and `casa-blanca.md` carry the corrected
rule. A repo rule, so Casanova's call; nothing needed from Kimani.
