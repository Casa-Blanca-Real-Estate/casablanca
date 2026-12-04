// How a comp compares with the target, and what doesn't fit the guidance (comps.md §3–4, 2026-11-18): the
// "vs 17L: +201 sq ft · 7 floors lower · same bedrooms" line on Add comps, and the flags Hubert puts on a comp
// as it lands (a yellow square and a few words on the row; the longer note on Sort's check). Plain arithmetic
// on what the comp's source and the home's details say, written here, never generated: no price, no estimate.
import type { CompOut } from '../../../engine/index.ts';
import type { WorkspaceComp } from '../../../workspace/engine-input.ts';
import { compDistance } from '../../../workspace/distance.ts';
import type { Workspace } from './model.ts';
import type { Intake } from '../../../workspace/state.ts';

/** The guidance (GUIDANCE in AddComps.tsx): a quarter mile, three to six months, three floors either way. */
export const MAX_MILES = 0.25;
export const MAX_MONTHS = 6;
export const FLOOR_BAND = 3;
/** Kara's "size far off" (01-design §6.10): more than about a quarter bigger or smaller. */
export const SIZE_FAR = 0.25;

export interface Where {
  /** The comp is in the home's building. */
  sameBuilding: boolean;
  /** Miles from the home, when worked out. */
  miles: number | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number) => WORDS[n] ?? String(n);

/** The comp's size is its source's estimate (StreetEasy's "~"), unless the agent put in their own. */
export function sizeEstimated(c: WorkspaceComp): boolean {
  const a = c.record.facts.area_sqft;
  return Boolean(a && (c.record.flags.approx_area || a.confidence === 'approx' || a.confidence === 'guesstimate'));
}

/** "+201 sq ft · 7 floors lower · same bedrooms": the comp against the home, what both sides give. */
export function versusLine(c: WorkspaceComp, intake: Intake, where: Where): string {
  const f = c.record.facts;
  const parts: string[] = [];
  if (where.sameBuilding) parts.push('same building');
  const home = intake.areaSqft?.value;
  const size = f.area_sqft?.value;
  if (home && size) {
    const d = Math.round(size - home);
    const est = sizeEstimated(c) ? '~' : '';
    parts.push(Math.abs(d) <= 25 ? 'same size' : d > 0 ? `${est}+${d.toLocaleString('en-US')} sq ft` : `${est}${(-d).toLocaleString('en-US')} sq ft smaller`);
  }
  const hf = intake.floor?.value;
  const cf = f.floor?.value;
  if (hf !== undefined && cf !== undefined && cf !== null) {
    const d = cf - hf;
    parts.push(d === 0 ? 'same floor' : `${plural(Math.abs(d), 'floor')} ${d > 0 ? 'higher' : 'lower'}`);
  }
  const hb = intake.beds?.value;
  const cb = f.beds?.value;
  if (hb !== undefined && cb !== undefined && cb !== null) {
    const d = cb - hb;
    parts.push(d === 0 ? 'same bedrooms' : `${plural(Math.abs(d), 'bedroom')} ${d > 0 ? 'more' : 'fewer'}`);
  }
  return parts.join(' · ');
}

export interface Flag {
  /** On the row: "Floor 10, seven below 17L". */
  short: string;
  /** On Sort's check, in Hubert's note: why, and what he'd do. */
  long: string;
}

function monthsBetween(from: string, to: string): number {
  const a = new Date(`${from.slice(0, 10)}T00:00:00Z`);
  const b = new Date(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
}

/** A comp's type as a flag says it: "a co-op", "a townhouse"; "another type" for a type the page didn't name. */
const TYPE_WORD: Record<string, string> = {
  condo: 'a condo', coop: 'a co-op', condop: 'a condop', townhouse: 'a townhouse', multi_family: 'a multi-family', other: 'another type',
};

/**
 * What doesn't fit the guidance (comps.md §3, and the mentors' rules in 01-design §6.10), first what's missing, then
 * distance, age, the first floor or a floor outside the band, a size far off, an estimated size, a different type,
 * outdoor space on one side only, new development against resale. Never a block. `home` is the home's short name
 * (17L); `type` the report's pricing basis.
 */
export function guidanceFlags(c: WorkspaceComp, intake: Intake, where: Where, home: string, type: 'condo' | 'coop', today: string): Flag[] {
  const f = c.record.facts;
  const out: Flag[] = [];
  const sold = (c.record.status.listing_status ?? c.record.status.evidence_class ?? c.judgment?.evidenceClass) === 'sold';
  // What the page didn't give: a comp without a price, a size or a date can't be weighed, so it says so before Looks right.
  const price = sold ? f.sale_price?.value : (f.list_price?.value ?? f.sale_price?.value);
  const missing = [!price && 'price', !f.area_sqft?.value && 'size', !f.status_date?.value && 'date'].filter(Boolean) as string[];
  if (missing.length) {
    const list = missing.length === 1 ? missing[0]! : `${missing.slice(0, -1).join(', ')} or ${missing[missing.length - 1]}`;
    out.push({
      short: `No ${list}`,
      long: `Its page gave no ${list}, so it can’t be weighed against ${home}${!f.area_sqft?.value ? ' and has no $/ft' : ''}. Fix a fact to fill ${missing.length === 1 ? 'it' : 'them'} in from the listing, or remove it.`,
    });
  }
  if (!where.sameBuilding && where.miles !== null && where.miles > MAX_MILES) {
    const away = `${where.miles.toFixed(1)} mi`;
    out.push({
      short: `${away} away`,
      long: `It’s ${away} from ${home}: outside the quarter mile the guidance asks for. Keep it only if the client asked about that area, and say so in its note.`,
    });
  }
  const date = f.status_date?.value;
  if (date) {
    const m = monthsBetween(date, today);
    if (m > MAX_MONTHS) {
      out.push({
        short: `${sold ? 'Sold' : 'Dated'} ${m} months ago`,
        long: `${sold ? 'Sold' : 'Its date is'} ${m} months ago: past the three to six months the guidance asks for. Prices may have moved since; it can stay as context.`,
      });
    }
  }
  const hf = intake.floor?.value;
  const cf = f.floor?.value;
  const firstFloor = cf !== undefined && cf !== null && cf <= 1 && (hf === undefined || hf > 1);
  if (firstFloor) {
    out.push({
      short: 'First floor',
      long: `It’s on the first floor${hf !== undefined ? `, and ${home} is on ${hf}` : ''}: a different product, with street noise and less light. Leave it out, unless there’s nothing else.`,
    });
  } else if (hf !== undefined && cf !== undefined && cf !== null && Math.abs(cf - hf) > FLOOR_BAND) {
    const d = Math.abs(cf - hf);
    const side = cf > hf ? 'above' : 'below';
    out.push({
      short: `Floor ${cf}, ${word(d)} ${side} ${home}`,
      long: `Floor ${cf} is ${word(d)} floors ${side} ${home}: beyond its band of three either way. Floor changes what a home sells for, so this one may read ${cf > hf ? 'high' : 'low'}. Keep it, and say so in its note.`,
    });
  }
  const hs = intake.areaSqft?.value;
  const cs = f.area_sqft?.value;
  if (hs && cs && Math.abs(cs - hs) / hs > SIZE_FAR) {
    const bigger = cs > hs;
    const pct = Math.round((Math.abs(cs - hs) / hs) * 100);
    out.push({
      short: `${pct}% ${bigger ? 'bigger' : 'smaller'} than ${home}`,
      long: `At ${cs.toLocaleString('en-US')} sq ft it’s ${pct}% ${bigger ? 'bigger' : 'smaller'} than ${home}: more than the quarter either way the mentors allow. Size changes $/ft, so keep it as context, and say so in its note.`,
    });
  }
  if (sizeEstimated(c)) {
    out.push({
      short: 'Size is the listing’s estimate',
      long: 'The listing gives its size as an estimate, so its $/ft counts only in the result with estimates.',
    });
  }
  // Any type but the report's: the engine keeps it out of every number (like for like only), so the comp says so.
  const t = f.property_type?.value;
  if (t && t !== type) {
    const kind = TYPE_WORD[t] ?? 'another type';
    const mine = type === 'coop' ? 'co-op' : 'condo';
    out.push({
      short: `${kind[0]!.toUpperCase()}${kind.slice(1)}, not a ${mine}`,
      long: `It’s ${kind}, and this report prices a ${mine}. Only ${mine}s count in the numbers, so this one is kept as context only: keep it for that, or take it out.`,
    });
  }
  // Private outdoor space on one side only: the mentors' "never compare". Only when both sides are known.
  const ho = intake.outdoorKind?.value;
  const co = f.outdoor_private?.value;
  if (ho !== undefined && co !== undefined && co !== (ho !== 'none')) {
    out.push({
      short: co ? `Has outdoor space; ${home} doesn’t` : `No outdoor space; ${home} has some`,
      long: co
        ? `It has private outdoor space and ${home} doesn’t. The mentors never compare the two: leave it out, or keep it as context and say so in its note.`
        : `${home} has private outdoor space and this one doesn’t. The mentors never compare the two: leave it out, or keep it as context and say so in its note.`,
    });
  }
  // New development against resale, when both sides are known.
  const hn = intake.newDevelopment?.value;
  const cn = f.new_development?.value ?? (f.sale_kind?.value ? f.sale_kind.value === 'new_development' : undefined);
  if (hn !== undefined && cn !== undefined && cn !== hn) {
    out.push({
      short: cn ? `New development; ${home} is a resale` : `A resale; ${home} is new development`,
      long: `${cn ? 'It’s a new development unit, sold by its developer' : 'It’s a resale'}, and ${home} ${hn ? 'is new development' : 'is a resale'}. They sell differently: leave it out, unless there’s nothing else.`,
    });
  }
  return out;
}

/** The tally against the guidance: about three of each status, where there are that many. */
export const TALLY_AIM = 3;

/** Where a comp stands from the home: the same building, or its miles once worked out. */
export function whereOf(ws: Workspace, c: WorkspaceComp, out: CompOut | undefined): Where {
  const home = ws.output?.subject.identity;
  if (!home) return { sameBuilding: false, miles: out?.distance_miles ?? null };
  const d = compDistance(home, c.record.identity, out?.distance_miles ?? null, ws.locations, ws.geocodes);
  return { sameBuilding: d.kind === 'same_building', miles: d.kind === 'miles' ? d.miles : null };
}

/** "From its link", "From the export", "Typed in", "Hubert’s find". */
export function sourceOf(ws: Workspace, c: WorkspaceComp): string {
  const rc = c.judgment?.reportCompId;
  if (rc && ws.reads.some((r) => r.reportCompId === rc && r.foundBy === 'hubert')) return 'Hubert’s find';
  return c.origin === 'export' ? 'From the export' : c.origin === 'listing' ? 'From its link' : 'Typed in';
}

