// From the walkthrough's stored state to the engine's input. The same code runs
// in the browser, where the numbers recompute the instant a tier or a fact
// changes, and in the functions, for the assistant's read-only summary (§5).
import {
  compRecordFromListing, compRecordFromManual, confirmListingRecord, deriveFromPolicies, FACT_CHECKS, identify, normalizeTag, sameUnit,
  type CompInput, type PropertyIdentity, type CompRecord, type DealTerms, type EngineInput, type FactField, type IsoDate,
  type ManualCompFields, type NamedPrice, type OutdoorKind, type ParsedExport, type PropertyFacts, type ReportPropertyType, type Sourced,
} from '../engine/index.ts';
import {
  noteOf, type CallState, type CompJudgment, type CompSource, type DealTermsState, type Entry, type FactOverride, type FactOverrides, type Intake, type TargetState,
} from './state.ts';
import { homeFeatures, homeOutdoorKinds } from './features.ts';

/** An import, parsed: the browser and the server parse the stored file with the same parser. */
export interface ParsedImport {
  importId: string;
  createdAt: string;
  parsed: ParsedExport;
}

/** Where a comp came in: an export, a StreetEasy link, or typed in (§6.2). */
export type CompOrigin = 'export' | 'listing' | 'manual';

/** A comp as the walkthrough shows it: its record, where it came from, and the agent's judgment of it. */
export interface WorkspaceComp {
  /** The engine's comp id: the stable property key, or a row id for a record without one. */
  id: string;
  record: CompRecord;
  origin: CompOrigin;
  /** The export it was read from, for an export's comp. */
  importId: string | null;
  /** A link's comp: the read that made it. */
  readId: string | null;
  /** A link's comp waits for the agent's one-tap confirm; until then it counts in neither result (§6.2). */
  unconfirmed: boolean;
  judgment: CompJudgment | null;
  /** Why the agent can't sort this comp, when they can't. */
  unsortable: string | null;
  /**
   * The record as its source has it, when the agent corrected any of its facts
   * (Dispatch 15): `record` carries the corrections, this keeps StreetEasy's
   * values for "Where it came from". Null when nothing was corrected.
   */
  original?: CompRecord | null;
}

/** The correction's fact: the agent's, "changed", and never a guess (NB-7: it counts as a fact). */
function overrideFact<T>(o: FactOverride, value: T, was: Sourced<unknown> | undefined): Sourced<T> {
  const day = typeof o.at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(o.at) ? o.at.slice(0, 10) : was?.as_of ?? '1970-01-01';
  return { value, source: 'agent', as_of: day, confidence: 'exact', note: 'changed by the agent' };
}

/**
 * A record with the agent's corrections laid over it, as a copy (records are
 * cached and shared). One explicit assignment per key, and only a value the
 * engine would take: never a path built from stored data. Null when there is
 * nothing to lay over, so the caller keeps the record it has.
 */
export function withOverrides(record: CompRecord, overrides: FactOverrides | null | undefined): CompRecord | null {
  if (!overrides) return null;
  const facts: PropertyFacts = { ...record.facts };
  let changed = false;
  const price = overrides.price;
  if (price && FACT_CHECKS.sale_price.check(price.value)) {
    const sold = (record.status.listing_status ?? record.status.evidence_class) === 'sold';
    if (sold) facts.sale_price = overrideFact(price, price.value, record.facts.sale_price);
    else facts.list_price = overrideFact(price, price.value, record.facts.list_price);
    changed = true;
  }
  const size = overrides.size;
  if (size && FACT_CHECKS.area_sqft.check(size.value)) {
    facts.area_sqft = overrideFact(size, size.value, record.facts.area_sqft);
    changed = true;
  }
  const date = overrides.date;
  if (date && FACT_CHECKS.status_date.check(date.value)) {
    facts.status_date = overrideFact(date, date.value, record.facts.status_date);
    changed = true;
  }
  const floor = overrides.floor;
  if (floor && FACT_CHECKS.floor.check(floor.value)) {
    facts.floor = overrideFact(floor, floor.value, record.facts.floor);
    changed = true;
  }
  if (!changed) return null;
  // The agent's size is exact: the source's "~" no longer applies.
  const flags = facts.area_sqft !== record.facts.area_sqft ? { ...record.flags, approx_area: false } : record.flags;
  return { ...record, facts, flags };
}

/** The comp with its corrections, if it has any: the record the engine reads, and the source's kept beside it. */
function corrected(c: WorkspaceComp): WorkspaceComp {
  const over = c.judgment ? withOverrides(c.record, c.judgment.factOverrides) : null;
  return over ? { ...c, record: over, original: c.record } : c;
}

/**
 * Reading a link's or a typed-in comp is pure, so it's cached by what was read:
 * the same extract, date and link always make the same record.
 */
export type RecordCache = Map<string, CompRecord | null>;

function sourceRecord(source: CompSource, cache?: RecordCache): CompRecord | null {
  if (source.kind === 'export') return null;
  const cacheKey = JSON.stringify(source.kind === 'listing' ? [source.kind, source.asOf, source.url, source.extract] : [source.kind, source.asOf, source.fields]);
  const hit = cache?.get(cacheKey);
  let record: CompRecord | null;
  if (hit !== undefined) {
    record = hit;
  } else {
    try {
      record = source.kind === 'listing'
        ? compRecordFromListing(source.extract, { as_of: source.asOf, url: source.url }).record
        : compRecordFromManual(source.fields as ManualCompFields, { as_of: source.asOf }).record;
    } catch {
      record = null; // a stored source the current parser refuses: shown as unreadable, never guessed
    }
    cache?.set(cacheKey, record);
  }
  if (record && source.kind === 'listing' && source.confirmedAt) return confirmListingRecord(record);
  return record;
}

/**
 * Every comp in the report, each from its newest observation: an export's from
 * the stored file (newest import first), a link's from what its page said, a
 * typed-in one from what was typed. Then the export rows that can't be sorted
 * (no address, a status the engine doesn't know), so the agent sees them too.
 */
export function workspaceComps(imports: ParsedImport[], judgments: CompJudgment[], cache?: RecordCache, rows: ExportRowFilter = {}): WorkspaceComp[] {
  const newestFirst = newestImports(imports);
  const hidden = new Set(rows.hidden ?? []);
  const home = rows.home ? homeIdentity(rows.home) : null;
  const fromExport = exportFinder(newestFirst);

  const out: WorkspaceComp[] = [];
  const seen = new Set<string>();
  for (const j of judgments) {
    // A removed comp counts in nothing, and its export row doesn't come back as a new one (Dispatch 14).
    if (j.removedAt) {
      seen.add(j.propertyKey);
      continue;
    }
    const c = judgedComp(j, fromExport, cache);
    if (!c) continue; // its export couldn't be read here: the export says so
    // The home itself, read from a link in a StreetEasy PDF, or stored before the home had its unit (NS-2).
    if (home && isHomeRecord(home, c.record)) {
      seen.add(j.propertyKey);
      continue;
    }
    out.push(corrected(c));
    seen.add(j.propertyKey);
  }
  for (const imp of newestFirst) {
    for (const record of imp.parsed.comps) {
      const key = record.identity.key;
      const id = key ?? `row-${record.origin?.row ?? out.length}@${imp.importId}`;
      if (seen.has(id)) continue;
      seen.add(id);
      // The agent took this row out on Add comps (NS-3), or it's the home itself in its own export (NS-2).
      if (hidden.has(exportRowId(imp.importId, id)) || (home && isHomeRecord(home, record))) continue;
      const unsortable = !key
        ? 'No address in the export, so it can’t be recorded or sorted.'
        : !record.status.evidence_class
          ? `StreetEasy’s status “${record.status.raw ?? ''}” isn’t one the engine knows, so it can’t be sorted.`
          : null;
      out.push({ id, record, origin: 'export', importId: imp.importId, readId: null, unconfirmed: false, judgment: null, unsortable });
    }
  }
  return out;
}

/**
 * The comps left out because they're the home itself (NS-2, Dispatch 28), as
 * Add comps names it: "61 Eastern Parkway #5G". Named once, whether its export
 * listed it, a link read it, or both.
 */
export function homeLeftOut(imports: ParsedImport[], judgments: CompJudgment[], intake: Intake | null | undefined, cache?: RecordCache): string[] {
  const home = intake ? homeIdentity(intake) : null;
  if (!home) return [];
  const names = new Map<string, string>();
  const name = (r: CompRecord) => [r.identity.address.street, r.identity.unit.raw].filter(Boolean).join(' ') || 'a row';
  for (const j of judgments) {
    if (j.removedAt) continue;
    const c = judgedComp(j, exportFinder(newestImports(imports)), cache);
    if (c && isHomeRecord(home, c.record)) names.set(c.record.identity.key ?? j.propertyKey, name(c.record));
  }
  for (const imp of imports) {
    for (const record of imp.parsed.comps) {
      if (isHomeRecord(home, record)) names.set(record.identity.key ?? `row-${record.origin?.row}`, name(record));
    }
  }
  // Every entry is the home, however each source spelled it: name it once, as the first source did.
  return [...names.values()].slice(0, 1);
}

/**
 * Which export rows not in the report to leave out of the list: the ones the
 * agent took out on Add comps (state.hiddenRows, by `exportRowId`), and the
 * home itself when its own export lists it (Noble's walk, NS-2).
 */
export interface ExportRowFilter {
  hidden?: readonly string[];
  home?: Intake | null;
}

/** An export row not in the report, as state.hiddenRows names it: its import, then its comp id. */
export function exportRowId(importId: string, id: string): string {
  return `${importId}/${id}`;
}

/** A row not in the report that the agent can take out of the list: an export's, with no judgment. */
export function hideableRow(c: WorkspaceComp): string | null {
  return !c.judgment && c.origin === 'export' && c.importId ? exportRowId(c.importId, c.id) : null;
}

/** The home's identity from its details; null without both an address and a unit to match on. */
export function homeIdentity(intake: Intake): PropertyIdentity | null {
  const address = intake.address?.value?.trim();
  const unit = intake.unit?.value?.trim();
  if (!address || !unit) return null;
  const identity = identify({ address, unit });
  return identity.unit.normalized ? identity : null;
}

/** Is this export row the home itself? Same street, city where both have one, and same unit. */
export function isHomeRecord(home: PropertyIdentity, record: CompRecord): boolean {
  return sameUnit(home, record.identity);
}

type FromExport = (key: string, importId: string | null) => { record: CompRecord; importId: string } | null;

const newestImports = (imports: ParsedImport[]) => [...imports].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

/** An export comp's row: from the import it names first, else the newest import that has it. */
function exportFinder(newestFirst: ParsedImport[]): FromExport {
  return (key, importId) => {
    const preferred = importId ? newestFirst.filter((i) => i.importId === importId) : [];
    for (const imp of [...preferred, ...newestFirst]) {
      const record = imp.parsed.comps.find((r) => r.identity.key === key);
      if (record) return { record, importId: imp.importId };
    }
    return null;
  };
}

/** A judged comp from its newest observation; null when its source can't be read here. */
function judgedComp(j: CompJudgment, fromExport: FromExport, cache?: RecordCache): WorkspaceComp | null {
  if (j.source.kind === 'export') {
    const hit = fromExport(j.propertyKey, j.source.importId);
    if (!hit) return null;
    return { id: j.propertyKey, record: hit.record, origin: 'export', importId: hit.importId, readId: null, unconfirmed: false, judgment: j, unsortable: null };
  }
  const record = sourceRecord(j.source, cache);
  if (!record) return null;
  const listing = j.source.kind === 'listing' ? j.source : null;
  return {
    id: j.propertyKey,
    record,
    origin: j.source.kind,
    importId: null,
    readId: listing?.readId ?? null,
    unconfirmed: Boolean(listing && !listing.confirmedAt),
    judgment: j,
    unsortable: null,
  };
}

/**
 * The comps the agent took out of the report (Dispatch 15's "Removed" fold),
 * oldest removal first, each from its newest observation, so it reads as it
 * did in Sort. One whose source can't be read here is left out.
 */
export function removedComps(imports: ParsedImport[], judgments: CompJudgment[], cache?: RecordCache): WorkspaceComp[] {
  const fromExport = exportFinder(newestImports(imports));
  return judgments
    .filter((j) => j.removedAt)
    .sort((a, b) => (a.removedAt! < b.removedAt! ? -1 : a.removedAt! > b.removedAt! ? 1 : 0))
    .map((j) => judgedComp(j, fromExport, cache))
    .filter((c): c is WorkspaceComp => c !== null)
    .map(corrected);
}

/** How an entry is sourced: the agent's, or read from the home's StreetEasy page (the agent confirmed it on the details screen). */
function how(entry: Entry<unknown>): Pick<Sourced<unknown>, 'source' | 'as_of' | 'confidence' | 'note'> {
  const listing = entry.from === 'listing';
  return {
    source: listing ? 'listing' : 'agent',
    as_of: entry.asOf,
    confidence: entry.estimate ? 'guesstimate' : entry.approx ? 'approx' : 'exact',
    ...(entry.sample ? { note: 'sample value (walkthrough)' } : listing ? { note: 'from the home’s StreetEasy page, confirmed by the agent' } : {}),
  };
}

function sourced<T>(entry: Entry<T> | undefined, field: FactField, value?: T): Sourced<T> | undefined {
  if (!entry) return undefined;
  const v = value ?? entry.value;
  if (!FACT_CHECKS[field].check(v)) return undefined; // never hand compute() a value it would refuse
  return { value: v, ...how(entry) } as Sourced<T>;
}

/** The subject's facts from the intake form, each attributed to the agent (§2). */
export function subjectFacts(intake: Intake | undefined, asOf: IsoDate, propertyType: ReportPropertyType = 'condo'): PropertyFacts {
  const i = intake ?? {};
  const facts: PropertyFacts = {
    property_type: { value: propertyType, source: 'agent', as_of: asOf, confidence: 'exact' },
  };
  const put = <K extends FactField>(field: K, value: PropertyFacts[K] | undefined) => {
    if (value !== undefined) facts[field] = value;
  };
  put('area_sqft', sourced(i.areaSqft, 'area_sqft'));
  put('beds', sourced(i.beds, 'beds'));
  put('baths', sourced(i.baths, 'baths'));
  put('rooms', sourced(i.rooms, 'rooms'));
  put('floor', sourced(i.floor, 'floor'));
  put('list_price', sourced(i.askingPrice, 'list_price'));
  put('year_built', sourced(i.yearBuilt, 'year_built'));
  put('new_development', sourced(i.newDevelopment, 'new_development'));
  // A co-op's monthly charge is its maintenance (Details labels the same field "Maintenance"): what the engine's carry reads.
  if (propertyType === 'coop') put('maintenance_monthly', sourced(i.commonCharges, 'maintenance_monthly'));
  else put('common_charges_monthly', sourced(i.commonCharges, 'common_charges_monthly'));
  put('taxes_monthly', sourced(i.taxes, 'taxes_monthly'));
  put('central_air', sourced(i.centralAir, 'central_air'));
  put('dishwasher', sourced(i.dishwasher, 'dishwasher'));
  put('fireplace', sourced(i.fireplace, 'fireplace'));
  put('laundry', sourced(i.laundry, 'laundry'));
  put('views', sourced(i.views, 'views'));
  const outdoor = i.outdoorKind;
  if (outdoor) {
    const none = outdoor.value === 'none';
    const kinds: OutdoorKind[] = none ? [] : (homeOutdoorKinds(i).filter((k) => k !== 'none') as OutdoorKind[]);
    if (FACT_CHECKS.outdoor_kinds.check(kinds)) {
      const sourcing = how(outdoor);
      facts.outdoor_private = { ...sourcing, value: !none } as Sourced<boolean>;
      facts.outdoor_kinds = { ...sourcing, value: kinds } as Sourced<OutdoorKind[]>;
      if (!none) put('outdoor_area_sqft', sourced(i.outdoorSqft, 'outdoor_area_sqft'));
    }
  }
  Object.assign(facts, buildingFacts(i));
  return facts;
}

/**
 * StreetEasy's own words for the picker options it names differently
 * (07-streeteasy-taxonomy.md), so the home's amenities and policies read like
 * a comp's tags. Every other option is StreetEasy's word already.
 */
const SE_WORDS: Readonly<Record<string, string>> = {
  Storage: 'storage space', Pool: 'swimming pool',
  'Pied-à-terre allowed': 'pied-a-terre allowed', 'Co-purchasing allowed': 'co-purchase allowed', 'Gifting allowed': 'gifts allowed',
};
const seWord = (label: string) => normalizeTag(SE_WORDS[label] ?? label);
/** Services and facilities the engine reads as their own facts, not as amenities. */
const OWN_FACT = new Set(['Doorman', 'Part-time doorman', 'Virtual doorman', 'Concierge', 'Parking']);

/**
 * The home's Building and Policies pickers (Dispatch 16) as the engine's
 * subject facts (NW-077 b), the way the parser reads a comp's tags: door
 * service and concierge, parking, shared outdoor space, the other amenities,
 * and the policies with pets and smoke-free. A picked option is there; one not
 * picked isn't, because the agent saw the whole list. A group never opened
 * (no entry) stays unknown.
 */
function buildingFacts(i: Intake): PropertyFacts {
  const facts: PropertyFacts = {};
  const building = i.building;
  if (building) {
    const picked = new Set(building.value);
    const sourcing = how(building);
    const shared = homeFeatures(i).shared_outdoor ?? [];
    const sharedSet = new Set(shared);
    facts.service = { ...sourcing, value: { doorman: picked.has('Doorman') ? 'hours_unspecified' : picked.has('Part-time doorman') ? 'part_time' : picked.has('Virtual doorman') ? 'virtual' : 'none_listed', concierge: picked.has('Concierge') } };
    facts.parking = { ...sourcing, value: picked.has('Parking') ? ['parking'] : [] };
    facts.outdoor_shared = { ...sourcing, value: shared.length > 0 };
    facts.amenities = { ...sourcing, value: [...new Set(building.value.filter((o) => !OWN_FACT.has(o) && !sharedSet.has(o)).map(seWord))].sort() };
  }
  const policies = i.policies;
  if (policies) {
    const sourcing = how(policies);
    const p = deriveFromPolicies(policies.value);
    facts.policies = { ...sourcing, value: [...new Set(policies.value.map(seWord))].sort() };
    facts.pets = { ...sourcing, value: p.pets };
    facts.smoke_free = { ...sourcing, value: p.smoke_free };
  }
  for (const field of Object.keys(facts) as FactField[]) if (!FACT_CHECKS[field].check(facts[field]!.value)) delete facts[field];
  return facts;
}

/** The deal-terms module (§6.7), as the engine takes it. Financing only when it's complete, and never for cash. */
export function dealTermsInput(terms: DealTermsState | null | undefined): DealTerms | undefined {
  if (!terms) return undefined;
  const n = (e: Entry<number> | undefined) => (e && Number.isFinite(e.value) ? e.value : undefined);
  const money = (e: Entry<number> | undefined) => {
    const v = n(e);
    return v !== undefined && Number.isSafeInteger(v) && v > 0 ? v : undefined;
  };
  if (terms.template === 'seller_pricing') {
    return {
      template: 'seller_pricing',
      ...(money(terms.sellerTarget) !== undefined ? { seller_target: money(terms.sellerTarget) } : {}),
      ...(terms.timing?.value ? { timing: terms.timing.value } : {}),
      ...(terms.flexibility?.value ? { flexibility: terms.flexibility.value } : {}),
    };
  }
  const price = money(terms.price);
  const deposit = n(terms.depositPercent);
  const down = n(terms.downPaymentPercent);
  const rate = n(terms.ratePercent);
  const term = n(terms.termYears);
  // A cash buyer gets no mortgage, even with rate, down payment and term still stored (NW-074 a).
  const financing = terms.financing?.value !== 'cash' && down !== undefined && rate !== undefined && term !== undefined && down >= 0 && down <= 100 && rate >= 0 && term > 0
    ? { down_payment: { percent: down }, annual_rate_percent: rate, term_years: Math.round(term) }
    : undefined;
  return {
    template: 'buyer_traditional',
    ...(price !== undefined ? { price } : {}),
    ...(deposit !== undefined && deposit >= 0 && deposit <= 100 ? { deposit: { percent: deposit } } : {}),
    ...(financing ? { financing } : {}),
    ...(terms.targetClosing?.value ? { target_closing: terms.targetClosing.value } : {}),
  };
}

/**
 * The prices the reveal evaluates: the call's low and high, and the target.
 * Evaluated against the results, never an input to them. The browser adds
 * them; the assistant's summary never does (§8.4).
 */
export function namedPrices(call: CallState | null | undefined, target: TargetState | null | undefined): NamedPrice[] {
  const prices: NamedPrice[] = [];
  const ok = (v: number | undefined): v is number => v !== undefined && Number.isSafeInteger(v) && v > 0;
  if (call && !call.skipped && ok(call.low) && ok(call.high)) {
    prices.push({ id: 'call_low', label: 'Your call, low', kind: 'call', price: call.low });
    prices.push({ id: 'call_high', label: 'Your call, high', kind: 'call', price: call.high });
  }
  if (target && ok(target.price.value)) prices.push({ id: 'target', label: 'Target', kind: 'target', price: target.price.value });
  return prices;
}

/** Who maps the buildings (Dispatch 11). */
export const MAPPED_BY = 'NYC Planning GeoSearch';

/** A building's mapped location (Dispatch 11): the geocoder's point for its street address. */
export interface Location {
  lat: number;
  lng: number;
  /** The day it was looked up. */
  asOf: IsoDate;
  /** The geocoder's own address for it. */
  matched: string | null;
}

/** The located buildings, by building key, from the server's geocodes: only a match is a location. */
export function locationsFrom(geocodes: readonly { buildingKey: string; status: string; lat: number | null; lng: number | null; matched: string | null; lookedUpAt: string | null }[]): Map<string, Location> {
  const out = new Map<string, Location>();
  for (const g of geocodes) {
    if (g.status !== 'matched' || g.lat === null || g.lng === null || !g.lookedUpAt) continue;
    out.set(g.buildingKey, { lat: g.lat, lng: g.lng, asOf: g.lookedUpAt.slice(0, 10), matched: g.matched });
  }
  return out;
}

/** The coordinates fact: a building's point, not the unit's, so approximate. */
export function coordinatesFact(l: Location): Sourced<{ lat: number; lng: number }> {
  return {
    value: { lat: l.lat, lng: l.lng }, source: 'geocoder', as_of: l.asOf, confidence: 'approx',
    note: `the building’s mapped location (${MAPPED_BY})${l.matched ? `: ${l.matched}` : ''}`,
  };
}

/** A record with its building's location, where it has none of its own. A copy: records are cached. */
function located(record: CompRecord, locations: ReadonlyMap<string, Location> | undefined): CompRecord {
  const l = record.identity.building_key ? locations?.get(record.identity.building_key) : undefined;
  if (!l || record.facts.coordinates) return record;
  return { ...record, facts: { ...record.facts, coordinates: coordinatesFact(l) } };
}

/**
 * The engine's input. An unsorted comp counts toward nothing: the agent's
 * judgment is structural (§4.6), so the scaffold never tiers a comp for them.
 * `locations` are the buildings' mapped locations, for distance (§6.10).
 */
export function engineInput(args: {
  asOf: IsoDate;
  intake: Intake | undefined;
  dealTerms?: DealTermsState | null;
  comps: WorkspaceComp[];
  prices?: NamedPrice[];
  locations?: ReadonlyMap<string, Location>;
  /** The report's type (the Co-op/Condo toggle, Dispatch 14). Condo when not given, as before. */
  propertyType?: ReportPropertyType;
}): EngineInput {
  const i = args.intake ?? {};
  const comps: CompInput[] = args.comps.map((c) => {
    const tier = c.judgment?.tier ?? 'excluded';
    const latest = c.judgment?.reasons.at(-1);
    // The agent's note is the tier's reason once it's in (a tier given first records "(no note yet)").
    const reason = c.unsortable ?? (c.judgment?.tier ? noteOf(c.judgment) ?? latest?.reason : 'Not sorted yet');
    return {
      id: c.id,
      record: located(c.record, args.locations),
      tier,
      ...(reason ? { tier_reason: reason } : {}),
      ...(c.judgment?.anchor && tier === 'primary' ? { anchor: true } : {}),
    };
  });
  const deal = dealTermsInput(args.dealTerms);
  const identity = identify({ address: i.address?.value ?? null, unit: i.unit?.value ?? null });
  const propertyType = args.propertyType ?? 'condo';
  const facts = subjectFacts(args.intake, args.asOf, propertyType);
  const home = identity.building_key ? args.locations?.get(identity.building_key) : undefined;
  if (home) facts.coordinates = coordinatesFact(home);
  return {
    as_of: args.asOf,
    property_type: propertyType,
    subject: { identity, facts },
    comps,
    ...(args.prices && args.prices.length ? { prices: args.prices } : {}),
    ...(deal ? { deal_terms: deal } : {}),
  };
}

/**
 * The comps the agent took out of the report that came from an export: the
 * only sales Hubert may point back to ("You might also look at", Dispatch 14).
 * Each is data already in the report, never a listing Hubert found.
 */
export function removedExportComps(imports: ParsedImport[], judgments: CompJudgment[]): { judgment: CompJudgment; record: CompRecord }[] {
  const out: { judgment: CompJudgment; record: CompRecord }[] = [];
  for (const j of judgments) {
    if (!j.removedAt || j.source.kind !== 'export') continue;
    const record = imports.map((i) => i.parsed.comps.find((r) => r.identity.key === j.propertyKey)).find(Boolean);
    if (record) out.push({ judgment: j, record });
  }
  return out;
}

/**
 * The email's comps (2026-12-09, Zach's report): with nothing in the 1st tier, the 2nd tier stands in for it in
 * the email, so the email has a range and a box per comp rather than the template's placeholder. Findings
 * keeps the agent's tiers as they are; only what Send builds from (the email, its QA, the writer, the client's
 * words) runs on these.
 */
export function secondTierStandsIn(comps: readonly WorkspaceComp[]): boolean {
  const tiered = comps.filter((c) => !c.unsortable && c.judgment?.tier);
  return !tiered.some((c) => c.judgment!.tier === 'primary') && tiered.some((c) => c.judgment!.tier === 'secondary');
}

/** The comps the email's numbers run on: the agent's, or with the 2nd tier as the 1st when the 1st is empty. */
export function emailComps(comps: WorkspaceComp[]): WorkspaceComp[] {
  if (!secondTierStandsIn(comps)) return comps;
  return comps.map((c) => (c.judgment?.tier === 'secondary' && !c.unsortable ? { ...c, judgment: { ...c.judgment, tier: 'primary' as const } } : c));
}
