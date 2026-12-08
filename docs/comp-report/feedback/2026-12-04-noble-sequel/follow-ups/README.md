# Noble's second walk: the follow-ups (2026-12-07)

One branch on top of #199 (D28) and #200 (D27): the D28 wiring that #200 listed as "what's left", and the
small D-30 calls built at their **recommended** defaults, because Kimani hadn't answered D-30 yet and Tuesday's
demo is 12-08. Each is one switch or a few lines to undo.

| Item | What's built | To undo |
|---|---|---|
| NS-2 (all paths) | The home is left out whether its row came from an export, a link read from a PDF, a typed-in comp, or was stored before the home had its unit. Add comps says "Left out 61 Eastern Parkway #5G: it's the home." | `workspace/engine-input.ts` (`workspaceComps`, `homeLeftOut`) |
| D28 wiring | A file that isn't a StreetEasy export says so (browser and server) and points at the PDF. A floor read from the unit number shows as `~5`. The new parser notes have plain labels. | — |
| NS-20 | Hubert starts closed, everywhere. A first-run tip beside his tab: "Click here to ask Hubert anything" (gone after he's opened once, or ×). | `HUBERT_OPEN_BY_DEFAULT = true` in `src/views/shell/HubertPanel.tsx` |
| NS-21 | Write it for the client: each comp first, the overview last. | the `order` line in `src/views/send/ClientFlow.tsx` |
| NS-22 | An optional **Your recommendation** box after Things to consider, with Noble's words as its ⓘ. In the email it's its own paragraph just before the next step. Hubert's Draft and Tidy leave it alone. | `send.recommendation` |
| NS-17 | ⓘ tips on Floor, Maintenance / Common charges and Taxes (size already had one). | `tipOf` in `src/views/newcomp/StepBodies.tsx` |
| NS-26 | Done says "Your work is saved: this report stays in your list on Reports." | one line in `Done.tsx` |
| NS-19 | No change: "Plan the offer" already opens an email to the agent, with the report's subject (the recommended answer). | — |

Not built (bigger, or after Tuesday): NS-10's split into two steps, NS-13/23 one comp at a time, NS-18's account
picker, NS-24 sponsor units, NS-25 (teaching, not code), NS-27 (recommended no).

Screens: `before/` is `claude/main` today (no #199 or #200), `after/` is this branch, at 1440 and 2400.
`node tools-src/comp-report/dev/walk-noble-sequel.mjs <base> <out>` makes them (Noble's CSV on his home, the
General step, the client step, Done).
