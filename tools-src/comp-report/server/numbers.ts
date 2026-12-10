// The numbers as the assistant may see them (get_numbers, CR-3a): the engine
// run on the server from what's stored — the intake, the exports and the
// agent's tiers — then summarised by workspace/summary.ts.
//
// It reads only what it needs. The call itself is never selected: the database
// says whether one exists (the range is revealed), not what it is. The target
// and the deal terms never reach the engine here (§8.4). Once the range is
// revealed, get_numbers adds the client's facts the agent gave (Your client,
// 2026-10-29: financing, the pre-approval, the pace, what's moving them),
// never the client's name (workspace/client.ts).
import { compRecordFromListing, compute, parseExport, type EngineOutput } from '../engine/index.ts';
import { emailComps, engineInput, locationsFrom, removedComps, removedExportComps, secondTierStandsIn, workspaceComps, type ParsedImport, type WorkspaceComp } from '../workspace/engine-input.ts';
import type { CompRecord } from '../engine/index.ts';
import type { Brief, WorkspaceState } from '../workspace/state.ts';
import { numbersSummary } from '../workspace/summary.ts';
import { clientForHubert } from '../workspace/client.ts';
import { onMarket, type OnMarket } from '../workspace/on-market.ts';
import { loadGeocodes, reportBuildings } from './buildings.ts';
import type { Queryable } from './db.ts';
import { hiddenRowsOf, loadJudgments } from './api/workspace.ts';
import { newYorkToday } from './links.ts';

/** Today in New York, the analysis date — the engine has no clock. */
export { newYorkToday };

export interface NeutralNumbers {
  output: EngineOutput;
  /** What the email is built from: `output`, or with the 2nd tier standing in for an empty 1st (emailComps). */
  emailOutput: EngineOutput;
  comps: WorkspaceComp[];
  state: WorkspaceState;
  brief: Brief;
  /** Whether the agent has given their call or skipped it — never what it is. */
  revealed: boolean;
  /** Export rows the agent took out of the report: the only other sales Hubert may point to (Dispatch 14). */
  removed: CompRecord[];
  /** Every comp the agent took out, whatever its source: what edit_comp can put back. Never in the engine's input. */
  removedComps: WorkspaceComp[];
  /** The Co-op/Condo toggle the engine computed with. */
  propertyType: 'condo' | 'coop';
}

/**
 * The engine run on the server from what's stored, with no named prices and no
 * deal terms: the numbers a model may see (§8.4). The call is never selected —
 * only whether there is one — and the target isn't read at all.
 */
export async function neutralNumbers(tx: Queryable, reportId: string, asOf = newYorkToday()): Promise<NeutralNumbers | null> {
  const report = (await tx.query<{ state: WorkspaceState | null; brief: Brief | null; revealed: boolean; property_type: 'condo' | 'coop' }>(
    'select state, brief, property_type, agent_call is not null as revealed from comp_report.reports where id = $1',
    [reportId],
  )).rows[0];
  if (!report) return null;
  const imports = (await tx.query<{ id: string; created_at: Date; as_of: string; filename: string | null; content: Buffer }>(
    `select id, created_at, as_of::text as as_of, filename, content from comp_report.imports where report_id = $1 order by created_at, id`,
    [reportId],
  )).rows;
  const parsed: ParsedImport[] = [];
  for (const i of imports) {
    try {
      parsed.push({
        importId: i.id,
        createdAt: new Date(i.created_at).toISOString(),
        parsed: parseExport(new Uint8Array(i.content), { as_of: i.as_of, ...(i.filename ? { filename: i.filename } : {}) }),
      });
    } catch {
      // Stored only after the same parser read it; if it can't now, it's left out rather than failing the request.
    }
  }
  const judgments = await loadJudgments(tx, reportId);
  const state = report.state ?? {};
  // As the screens list them: without rows taken out on Add comps, or the home's own row (NS-2, NS-3).
  const comps = workspaceComps(parsed, judgments, undefined, { hidden: hiddenRowsOf(state as Record<string, unknown>), home: state.intake ?? null });
  const removed = removedExportComps(parsed, judgments).map((r) => r.record);
  // The buildings' locations, as the screens have them, so distance reads the same here.
  const locations = locationsFrom(await loadGeocodes(tx, (await reportBuildings(tx, reportId)).map((b) => b.key)));
  // No prices, no deal terms: nothing here can carry the call or a target.
  const output = compute(engineInput({ asOf, intake: state.intake, comps, locations, propertyType: report.property_type }));
  // What the email runs on: the same, unless the 1st tier is empty and the 2nd stands in (emailComps).
  const emailOutput = secondTierStandsIn(comps)
    ? compute(engineInput({ asOf, intake: state.intake, comps: emailComps(comps), locations, propertyType: report.property_type }))
    : output;
  return {
    output, emailOutput, comps, state, brief: report.brief ?? {}, revealed: report.revealed, removed,
    removedComps: removedComps(parsed, judgments), propertyType: report.property_type,
  };
}

/** get_numbers. `wide` is the wider read (each comp's features, amenities, building, listing text) from hb-view on. */
export async function numbersFor(tx: Queryable, reportId: string, opts: { asOf?: string; wide?: boolean } = {}) {
  const asOf = opts.asOf ?? newYorkToday();
  const n = await neutralNumbers(tx, reportId, asOf);
  return n ? summaryOf(tx, reportId, n, { asOf, wide: Boolean(opts.wide) }) : null;
}

/** get_numbers' summary of numbers already run (get_view reads one comp of it). */
export async function summaryOf(tx: Queryable, reportId: string, n: NeutralNumbers, opts: { asOf: string; wide: boolean }) {
  const asOf = opts.asOf;
  const summary = numbersSummary({
    output: n.output, comps: n.comps, intake: n.state.intake, revealed: n.revealed,
    // The wider read lists every comp taken out, so edit_comp can put back a link's or a typed-in one too.
    removed: opts.wide ? n.removedComps.map((c) => c.record) : n.removed,
    homeOnMarket: await homeOnMarket(tx, reportId, asOf),
    ...(opts.wide ? { wide: { propertyType: n.propertyType } } : {}),
  });
  // After the reveal only, like the target (§8.4): before it, a budget would anchor his help on Sort.
  const client = n.revealed ? clientForHubert(n.brief, n.state.dealTerms) : null;
  return client ? { ...summary, client } : summary;
}

/** The home's time on the market, from its latest StreetEasy read: null when it has none, or the page can't be read now. */
export async function homeOnMarket(tx: Queryable, reportId: string, asOf = newYorkToday()): Promise<OnMarket | null> {
  const read = (await tx.query<{ url: string; as_of: string | null; extract: unknown }>(
    `select url, as_of::text as as_of, extract from comp_report.link_reads
      where report_id = $1 and purpose = 'subject' and status = 'done' and dismissed_at is null and extract is not null
      order by seq desc limit 1`,
    [reportId],
  )).rows[0];
  if (!read) return null;
  try {
    return onMarket(compRecordFromListing(read.extract, { as_of: read.as_of ?? asOf, url: read.url }).record, asOf);
  } catch {
    return null;
  }
}
