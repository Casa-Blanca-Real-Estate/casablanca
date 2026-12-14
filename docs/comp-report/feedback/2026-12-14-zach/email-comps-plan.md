# Plan: the agent picks which comps go in the email (ZS-5)

**Status: plan only. Waits on Kimani's go (D-33).** From Zach's walk, 2026-12-14: he had four 1st-tier and three
2nd-tier comps, wanted some of the 2nd tier in the email, and couldn't. Kimani: the agent decides which comps go in,
at any tier, with what they ranked as the default.

## What's true today

- The email's comp boxes are `countedComps()` (`workspace/email.ts`): every comp the engine **included** in the
  range. With a 1st tier, the 2nd isn't included, so it can't be in the email. With no 1st tier, the 2nd stands in
  (`emailComps()`, PR #210).
- The client step (`clientSteps()`) asks for a paragraph for each of those same comps.
- The range comes from the same tiers. That's right and stays.

## The change

**Split "in the range" from "in the email."** The tiers keep driving the numbers. A new per-report choice drives which
boxes the email shows.

1. **State.** `send.emailComps?: { add: string[]; drop: string[] }` (report comp ids), in `workspace/state.ts`. Empty
   means the default: today's set. An override, not a copy, so a re-tier on Sort still flows through for every comp
   the agent didn't touch.
2. **One function decides.** `emailRows(output, result, comps, send)` in `workspace/email.ts`: the default rows, less
   `drop`, plus `add` (any tiered comp, 1st or 2nd; never an excluded or removed one). A comp outside the range gets
   its own line ("sold for $1.2M, outside the range I used") so the client isn't told it set the number. Every caller
   of `countedComps` for the email moves to it: the Designed email, Full and Short, the writer input, the client step,
   and QA's ledger (so an added comp's figures count as grounded).
3. **The picker, on Send.** In the rail, a third card, "Comps in the email": each tiered comp with a tick, its tier,
   price and the agent's note, in the order the email shows them. The default ticks match today's. A 2nd-tier comp
   ticked shows a small "2nd tier" tag. "Back to your tiers" clears the override. Order: the star first, then by
   status as today; drag to reorder can come later if asked.
4. **The client step follows.** Ticking a comp adds its paragraph to the client step; un-ticking keeps any paragraph
   written (so it comes back if re-ticked).
5. **Guards.** At least one comp ticked, or Copy holds with "Pick a comp for the email" (critical: the email would be
   empty). The headline and the range never change with the picker.
6. **Hubert.** `get_email` reports the picked set; a dictated "put 45 East End #10H in the email" becomes an
   `edit_email`-style action later, not in the first cut.

## Size and risk

About a day: one state field, one function with tests (default equals today's set; add a 2nd-tier comp; drop a 1st;
the 2nd-tier-stands-in case unchanged), the rail card, and moving five call sites. Risk is in the call sites:
missing one would show different comps in the preview and in what's copied, so a test compares the Designed rows,
the Full text's comp list and the client steps for the same picks.

## Questions for Kimani (D-33)

- Should an added 2nd-tier comp be labelled as such in the client's email ("also worth a look"), or look the same as
  the rest? Recommendation: same box, no label; the agent's paragraph says why it's there.
- Is a cap on comps in the email wanted (say 6)? Recommendation: no cap, a soft note past 6.
