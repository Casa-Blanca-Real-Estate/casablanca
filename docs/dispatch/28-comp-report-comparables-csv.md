# Dispatch 28: Comp report, StreetEasy's comparables CSV, and the floor from the unit (CR-2.5)

**Dispatched by:** the Noble-sequel orientation thread, for Kimani · 2026-12-05 · **To:** a build thread in Abacus's lane
**Builds from:** `docs/comp-report/feedback/2026-12-04-noble-sequel/notes.md`: NS-1, NS-2 (parser side) and NS-9.
The parser is `tools-src/comp-report/engine/parser/` (`csv.ts`, `columns.ts`, `index.ts`). Its reference
fixture and quirks are in `docs/comp-report/00-orientation.md` §3.
**The new fixture:** `docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv`.
It's Noble's real export, 980 bytes; read it whole first.
**Deadline:** merged by **Monday 2026-12-07** evening (Tuesday's team demo).
**Runs beside:** Dispatch 27 (UI, Mason's lane). Don't touch `src/views/`. Its item 4 uses your home-match result.
**Protocol:** `docs/dispatch/README.md`. **Open a PR to `claude/main` when done; never merge.**

## The goal

An agent who presses StreetEasy's **Export** on the comp report page gets a file the tool reads. Today it
turns into 11 "can't be sorted" rows. Statuses come out right, and the home itself is left out.

## The file

It's a second CSV format beside the 31-column one the parser knows. It has **sections**. Each is a title line,
a header row, rows, then blank lines:

| Section | Status | Columns of note |
|---|---|---|
| `Active Listings` | active | `price` is the ask, `days_on_market` |
| `In-Contract Listings` | in contract | `price` is the last ask |
| `Past Listings` | rentals or off-market (`price_per_month`, `listing_type`) | empty in the fixture. Skip rentals and say so, never sort them as sales |
| `Recorded Sales` | sold | `closing_price` is the sale, `filing_date` the date, `price` the last ask |

Common columns are `address`, `unit` (with `#`), `property_type` (`Co-op`…), `beds`, `bath`, `size_sqft`
(**`0` means unknown**, never 0 sq ft), `cost_per_sqft`, `mtce`, `taxes` and `monthly_costs`. It has **no
listing URL, no photos, no floor and no neighborhood**.

## In scope

1. **Detect the format** from its section titles and read it into the same records the 31-column CSV makes,
   with the status from the section. The 31-column fixture's tests keep passing unchanged.
2. **No URL:** these comps have no link. Whatever needs one (the listing read, photos) skips them cleanly, and
   nothing calls them broken. Say in the PR which screens will show "no link" so Mason's lane knows.
3. **The home is left out (NS-2):** given the report's home address and unit, a row that matches it is dropped
   from the import and reported back ("Left out 61 Eastern Parkway #5G: it's the home"). Normalise "Avenue/Ave",
   "#5G/5G" and case. Apply it to both CSV formats and the PDF path. Return the result where Dispatch 27 can show it.
4. **Size 0 is unknown,** and so is a blank `cost_per_sqft`.
5. **The floor from the unit (NS-9):** when there's no floor, derive it from the unit's leading digits.
   `#5G` → 5, `#204` → 2, `#1202` → 12, `#10A` → 10. Mark it derived, as `~` sizes are, and have the
   tag-facts say "floor from the unit number". Don't derive it for a unit with no leading digits (`#A`, `#PH`,
   `#GARDEN`); `#4FR` → 4 is fine. Units of three or more digits take all but the last two (`#1202` → 12).
   List the tested cases in the PR. If one is ambiguous, leave it blank rather than guess.
6. **A clear message for a file the parser can't read at all,** instead of a stack of "can't be sorted" rows.
   If no section and no known header is found, give one row-level error: "This file isn't a StreetEasy export
   the tool knows. Try the comp report's Print → Save as PDF."

## Out of scope

- The Add comps UI (Dispatch 27).
- Sponsor units (Monday, NS-24).
- Scraping the missing links back from StreetEasy.

## Done when

- `npm run -s test:engine` and `npm run -s typecheck:engine` pass, plus the suites in `docs/dispatch/casanova.md`
  step 6.
- New tests cover the fixture:
  - 3 active, of which the home is left out → 2;
  - 1 in contract;
  - 3 sold, with closing prices 575,000 / 596,500 / 635,000 and filing dates;
  - no rentals;
  - sizes unknown;
  - floors derived as 2 and 2 (active), 4 (in contract), 3, 2 and 3 (sold).
- Mark your Dispatch Ledger line (README rule 11).
