// The StreetEasy comp export parser (§6.2). CSV and XLSX, one schema.
//
// - Columns are found by header name, never by position. Unknown columns are
//   kept (each comp's `extra_columns`) and reported; missing ones are warnings.
// - "$4,650,000", "2,201 ft²", "~1,840 ft²" are read as whole numbers; a
//   leading "~" marks the value approximate.
// - The export's `$/Sqft` column is never used: StreetEasy switches it from
//   sale price to asking price by status and truncates it. The engine
//   recomputes $/sqft itself, with its basis.
// - A /closing/ URL is a public-record closing without listing data. It's
//   flagged, and its zeros (days on market, views, saves, shares) are read as
//   "no data", not zero.
// - Features, amenities and policies are split into tags; views, outdoor
//   presence, service level, parking and unit type are derived from them.
// - Every comp gets a stable property key (§12).
//
// The export date is an input: the engine has no clock.
//
// Two CSV layouts are read (Dispatch 28): the 31-column comp export above, and
// StreetEasy's sectioned comparables export (comparables.ts), told apart by
// its section titles. Both give the same records. Given the report's home,
// either drops the row that is the home and says so (`left_out`, home.ts).

import { EXPORT_SCHEMA, PARSER_VERSION } from '../version.ts';
import { ParseError, type ParseWarning } from './errors.ts';
import { FACT_CHECKS } from '../facts-schema.ts';
import { isIsoDate, type IsoDate } from '../util/dates.ts';
import { cp1252Decode, utf8DecodeStrict } from '../util/utf8.ts';
import type { CompRecord, Confidence, PropertyFacts, Sourced } from '../types.ts';
import { readCsv } from './csv.ts';
import { COLUMNS, mapColumns, type ColumnMapping } from './columns.ts';
import { EXPORT_TAG_NAMES, tagFacts, unitLabelSuggestions } from './tag-facts.ts';
import { identify } from './property-key.ts';
import {
  cellText, isBlank, readArea, readCount, readDate, readFloor, readHalfCount, readMoney,
  readPropertyType, readStatus, readTags, type Cell, type Read,
} from './values.ts';
import { COMPARABLES_MISSING, findSections, isRentalRow, mapComparablesColumns, SECTION_STATUS, type Section } from './comparables.ts';
import { leaveOutHome, type HomeRef, type LeftOut } from './home.ts';
import { floorFromUnitFact } from './tag-facts.ts';
import { isZip } from './xlsx/zip.ts';
import { readFirstSheet } from './xlsx/workbook.ts';

export { identify, normalizeStreet, normalizeUnit, sameBuilding, sameUnit, PROPERTY_KEY_VERSION } from './property-key.ts';
export { COLUMNS } from './columns.ts';
export { homeIdentity, homeWords, isHome, leaveOutHome, type HomeRef, type LeftOut } from './home.ts';
export { FLOOR_FROM_UNIT_NOTE, floorFromUnitFact, isFloorFromUnit } from './tag-facts.ts';

export interface ParseOptions {
  /** The date the export was pulled from StreetEasy — every value's as-of date. */
  as_of: IsoDate;
  /** Shown in warnings; optional. */
  filename?: string;
  /**
   * The report's home. A row that is the home is left out of `comps` and
   * listed in `left_out` (NS-2). Without it, nothing is left out.
   */
  home?: HomeRef | null;
}

/** The message for a file that's neither export (Dispatch 28, item 6). */
export const UNRECOGNISED_FILE_MESSAGE =
  "This file isn't a StreetEasy export the tool knows. Try the comp report's Print → Save as PDF.";

export { ParseError, type ParseWarning, type ParseWarningCode } from './errors.ts';

export interface ParsedExport {
  parser: { version: string; schema: string };
  format: 'csv' | 'xlsx';
  /**
   * Which StreetEasy file it is: the 31-column comp export, StreetEasy's
   * sectioned comparables export (no links, photos, floors or neighborhoods),
   * or neither (`comps` is empty and one `unrecognised_file` warning says so).
   */
  layout: 'comp_export' | 'comparables' | 'unrecognised';
  as_of: IsoDate;
  filename: string | null;
  columns: {
    mapped: { id: string; header: string; index: number }[];
    unknown: string[];
    missing: string[];
  };
  comps: CompRecord[];
  /** Rows left out of `comps`: today only the home itself (NS-2). */
  left_out: LeftOut[];
  warnings: ParseWarning[];
}

/** Parses an export from its bytes, CSV or XLSX (detected from the content). */
export function parseExport(bytes: Uint8Array, options: ParseOptions): ParsedExport {
  if (isZip(bytes)) return parseXlsxExport(bytes, options);
  const warnings: ParseWarning[] = [];
  let text = utf8DecodeStrict(bytes);
  if (text === null) {
    text = cp1252Decode(bytes);
    warnings.push({
      code: 'encoding',
      message: 'the file is not UTF-8; read it as Windows-1252, which is what Excel writes when it re-saves a CSV',
    });
  }
  const parsed = parseCsvExport(text, options);
  parsed.warnings.unshift(...warnings);
  return parsed;
}

export function parseCsvExport(text: string, options: ParseOptions): ParsedExport {
  const { rows, notes } = readCsv(text);
  return build('csv', rows, false, notes, options);
}

export function parseXlsxExport(bytes: Uint8Array, options: ParseOptions): ParsedExport {
  const sheet = readFirstSheet(bytes);
  return build('xlsx', sheet.rows, sheet.date1904, sheet.notes, options);
}

function build(
  format: 'csv' | 'xlsx', rows: Cell[][], date1904: boolean, fileNotes: string[], options: ParseOptions,
): ParsedExport {
  if (!isIsoDate(options.as_of)) throw new ParseError(`as_of must be an ISO date (YYYY-MM-DD), got ${JSON.stringify(options.as_of)}`);
  const warnings: ParseWarning[] = fileNotes.map((message) => ({ code: 'file_note' as const, message }));
  if (!rows.some((r) => r.some((c) => !isBlank(c)))) throw new ParseError('the file is empty');
  const sections = findSections(rows);
  if (sections) return buildComparables(format, sections, warnings, options);
  const headerIndex = findHeaderRow(rows);
  if (headerIndex < 0) return unrecognised(format, warnings, options);
  const skipped = rows.slice(0, headerIndex).filter((r) => r.some((c) => !isBlank(c))).length;
  if (skipped > 0) {
    warnings.push({ code: 'file_note', message: `skipped ${skipped} line${skipped === 1 ? '' : 's'} above the column headers` });
  }
  const headers = rows[headerIndex]!.map((c) => cellText(c));
  const dataRows = rows.slice(headerIndex + 1);
  const mapping = mapColumns(headers);
  // A column with no header is only worth reporting if something is in it.
  mapping.unknown = mapping.unknown.filter((u) => headers[u.index]!.trim() !== '' || dataRows.some((r) => !isBlank(r[u.index] ?? null)));
  reportColumns(mapping, warnings);

  const comps: CompRecord[] = [];
  const seenKeys = new Map<string, number>();
  dataRows.forEach((cells, i) => {
    if (!cells.some((c) => !isBlank(c))) return;
    const rowNumber = i + 1;
    if (cells.length > headers.length && cells.slice(headers.length).some((c) => !isBlank(c))) {
      warnings.push({ code: 'ragged_row', row: rowNumber, message: `row ${rowNumber} has more cells than there are headers; the extra cells were kept as unnamed columns` });
    }
    const comp = buildComp(cells, rowNumber, headers, mapping, date1904, options.as_of, warnings);
    if (comp.identity.key) {
      const earlier = seenKeys.get(comp.identity.key);
      if (earlier !== undefined) {
        warnings.push({ code: 'duplicate_property', row: rowNumber, message: `row ${rowNumber} is the same property as row ${earlier} (${comp.identity.key})` });
      } else {
        seenKeys.set(comp.identity.key, rowNumber);
      }
    }
    comps.push(comp);
  });
  const { kept, left_out } = leaveOutHome(comps, options.home);
  reportLeftOut(left_out, warnings);
  if (comps.length === 0) warnings.push({ code: 'no_rows', message: 'the export has a header row but no comps' });

  return {
    parser: { version: PARSER_VERSION, schema: EXPORT_SCHEMA },
    format,
    layout: 'comp_export',
    as_of: options.as_of,
    filename: options.filename ?? null,
    columns: {
      mapped: mapping.mapped.map(({ id, header, index }) => ({ id, header, index })),
      unknown: mapping.unknown.map((u) => u.header),
      missing: mapping.missing.map((m) => m.header),
    },
    comps: kept,
    left_out,
    warnings,
  };
}

function reportLeftOut(leftOut: readonly LeftOut[], warnings: ParseWarning[]): void {
  for (const l of leftOut) {
    warnings.push({ code: 'home_left_out', ...(l.row !== null ? { row: l.row } : {}), message: l.message });
  }
}

/** Neither export: no comps, and one message that says what to do instead. */
function unrecognised(format: 'csv' | 'xlsx', warnings: ParseWarning[], options: ParseOptions): ParsedExport {
  warnings.push({ code: 'unrecognised_file', message: UNRECOGNISED_FILE_MESSAGE });
  return {
    parser: { version: PARSER_VERSION, schema: EXPORT_SCHEMA },
    format,
    layout: 'unrecognised',
    as_of: options.as_of,
    filename: options.filename ?? null,
    columns: { mapped: [], unknown: [], missing: [] },
    comps: [],
    left_out: [],
    warnings,
  };
}

/**
 * StreetEasy's comparables export (comparables.ts): each section's rows built
 * as comp-export rows are, with the section's status. A row's number is its
 * line in the file. Rentals in Past Listings are skipped and counted; a size
 * of 0 is unknown; a floor comes from the unit number, marked derived.
 */
function buildComparables(
  format: 'csv' | 'xlsx', sections: Section[], warnings: ParseWarning[], options: ParseOptions,
): ParsedExport {
  const comps: CompRecord[] = [];
  const seenKeys = new Map<string, number>();
  const mapped = new Map<string, { id: string; header: string; index: number }>();
  const unknown = new Set<string>();
  let rentals = 0;
  let unknownSizes = 0;
  for (const section of sections) {
    if (section.rows.length > 0 && section.headers.length === 0) continue;
    const { mapping, statusIndex } = mapComparablesColumns(section.headers);
    for (const m of mapping.mapped) if (!mapped.has(m.id)) mapped.set(m.id, { id: m.id, header: m.header, index: m.index });
    for (const u of mapping.unknown) unknown.add(u.header);
    const headers = [...section.headers, 'Listing Status'];
    const sqftIndex = mapping.index.get('sqft');
    for (const { line, cells: raw } of section.rows) {
      if (section.kind === 'past' && isRentalRow(section.headers, raw)) { rentals++; continue; }
      const cells: Cell[] = section.headers.map((_, i) => raw[i] ?? null);
      // Cells past the headers are kept, as the comp export keeps them.
      for (let i = section.headers.length; i < raw.length; i++) if (!isBlank(raw[i] ?? null)) cells[i + 1] = raw[i]!;
      // StreetEasy writes 0 for a size it doesn't know.
      if (sqftIndex !== undefined && /^0+(\.0+)?$/.test(cellText(cells[sqftIndex] ?? null))) { cells[sqftIndex] = null; unknownSizes++; }
      const listingType = cellText(raw[section.headers.findIndex((h) => h.trim().toLowerCase() === 'listing_type')] ?? null);
      cells[statusIndex] = section.kind === 'past' ? (listingType || 'Off market') : SECTION_STATUS[section.kind];
      const comp = buildComp(cells, line, headers, mapping, false, options.as_of, warnings);
      if (!comp.facts.floor) {
        const floor = floorFromUnitFact(comp.identity.unit.raw, 'se_export', options.as_of);
        if (floor) {
          comp.facts.floor = floor;
          const rest = (comp.suggestions ?? []).filter((x) => x.field !== 'floor');
          if (rest.length > 0) comp.suggestions = rest;
          else delete comp.suggestions;
        }
      }
      if (comp.identity.key) {
        const earlier = seenKeys.get(comp.identity.key);
        if (earlier !== undefined) {
          warnings.push({ code: 'duplicate_property', row: line, message: `line ${line} is the same property as line ${earlier} (${comp.identity.key})` });
        } else {
          seenKeys.set(comp.identity.key, line);
        }
      }
      comps.push(comp);
    }
  }
  warnings.unshift({
    code: 'file_note',
    message: "StreetEasy's comparables export: no listing links, photos, floors or neighborhoods. Floors are read from the unit number where it gives one",
  });
  if (unknownSizes > 0) {
    warnings.push({ code: 'size_unknown', message: `${unknownSizes} comp${unknownSizes === 1 ? "'s size is" : "s' sizes are"} 0 in the export, which is StreetEasy's way of saying unknown — read as no size` });
  }
  if (rentals > 0) {
    warnings.push({ code: 'rental_listing', message: `skipped ${rentals} rental${rentals === 1 ? '' : 's'} in Past Listings: a rental isn't a sale comp` });
  }
  const { kept, left_out } = leaveOutHome(comps, options.home);
  reportLeftOut(left_out, warnings);
  if (comps.length === 0) warnings.push({ code: 'no_rows', message: 'the export has its sections but no comps' });
  return {
    parser: { version: PARSER_VERSION, schema: EXPORT_SCHEMA },
    format,
    layout: 'comparables',
    as_of: options.as_of,
    filename: options.filename ?? null,
    columns: { mapped: [...mapped.values()], unknown: [...unknown], missing: [...COMPARABLES_MISSING] },
    comps: kept,
    left_out,
    warnings,
  };
}

/**
 * The header row: among the first rows, the one naming the most known columns
 * — so a title line above the headers doesn't turn every column unknown.
 * Without two recognisable headers anywhere, -1: it isn't an export the tool
 * knows (Dispatch 28, item 6), rather than a stack of rows that can't be sorted.
 */
function findHeaderRow(rows: Cell[][]): number {
  let best = -1;
  let bestCount = 1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const count = mapColumns(rows[i]!.map((c) => cellText(c))).mapped.length;
    if (count > bestCount) { best = i; bestCount = count; }
  }
  return best;
}

function reportColumns(mapping: ColumnMapping, warnings: ParseWarning[]): void {
  for (const spec of mapping.missing) {
    warnings.push({ code: 'missing_column', column: spec.header, message: `no "${spec.header}" column: ${spec.missing_means}` });
  }
  for (const u of mapping.unknown) {
    warnings.push({ code: 'unknown_column', column: u.header, message: `unknown column "${u.header}" was kept on every comp but not used` });
  }
  for (const d of mapping.duplicates) {
    warnings.push({ code: 'duplicate_column', column: d.header, message: `a second "${d.header}" column was kept but not used; the first one is used` });
  }
  for (const m of mapping.mapped) {
    if (m.matched_alias) {
      const spec = COLUMNS.find((s) => s.id === m.id)!;
      warnings.push({ code: 'renamed_column', column: m.header, message: `read "${m.header}" as StreetEasy's "${spec.header}" column` });
    }
  }
}

function buildComp(
  cells: Cell[], row: number, headers: string[], mapping: ColumnMapping, date1904: boolean,
  asOf: IsoDate, warnings: ParseWarning[],
): CompRecord {
  const cell = (id: string): Cell => {
    const index = mapping.index.get(id);
    return index === undefined ? null : cells[index] ?? null;
  };
  const text = (id: string): string | null => {
    const t = cellText(cell(id));
    return t === '' ? null : t;
  };
  const header = (id: string) => COLUMNS.find((c) => c.id === id)!.header;
  const sourced = <T>(r: Read<T>, id: string, extraNote?: string): Sourced<T> | undefined => {
    if (r.note) {
      warnings.push({
        code: r.value === null ? 'unreadable_value' : 'value_adjusted', row, column: header(id),
        message: `row ${row}, ${header(id)}: ${r.note}`,
      });
    }
    if (r.value === null) return undefined;
    const confidence: Confidence = r.approx ? 'approx' : 'exact';
    const note = [r.note, extraNote].filter(Boolean).join('; ');
    return note
      ? { value: r.value, source: 'se_export', as_of: asOf, confidence, note }
      : { value: r.value, source: 'se_export', as_of: asOf, confidence };
  };
  const exact = <T>(value: T, note: string): Sourced<T> => ({ value, source: 'se_export', as_of: asOf, confidence: 'exact', note });
  // A tag that's there is exact. "None listed" — tags, but none of this kind — is weak
  // evidence, because the listing agent types the tags: approximate (§6.2).
  const tagged = <T>(value: T, listed: boolean, note: string): Sourced<T> =>
    ({ value, source: 'se_export', as_of: asOf, confidence: listed ? 'exact' : 'approx', note });

  const identity = identify({
    address: text('address'), unit: text('unit'), url: text('listing_url'), building_address: text('building_address'),
  });
  if (!identity.key) {
    warnings.push({ code: 'missing_address', row, message: `row ${row} has no address, so it has no stable property key` });
  }
  const closing = identity.streeteasy?.kind === 'closing';
  const status = readStatus(cell('status'));
  if (status.raw && !status.evidence_class) {
    warnings.push({ code: 'unrecognised_status', row, message: `row ${row}: status "${status.raw}" isn't sold, in contract or active, so this comp can't enter any statistic` });
  }

  const facts: PropertyFacts = {};
  // Every value the parser keeps passes the same checks compute() applies, so
  // no export can produce a comp the engine refuses.
  const set = <K extends keyof PropertyFacts>(key: K, value: PropertyFacts[K] | undefined, column: string) => {
    if (value === undefined) return;
    if (FACT_CHECKS[key].check(value.value)) { facts[key] = value; return; }
    if ((key === 'sale_price' || key === 'list_price') && value.value === 0) {
      warnings.push({
        code: 'zero_price', row, column,
        message: `row ${row}, ${column}: a $0 ${key === 'sale_price' ? 'sale price is usually a non-market transfer, not a sale' : 'asking price is no asking price'} — read as no price`,
      });
      return;
    }
    warnings.push({
      code: 'unreadable_value', row, column,
      message: `row ${row}, ${column}: ${JSON.stringify(value.value)} isn't ${FACT_CHECKS[key].expects} — read as missing`,
    });
  };
  const fact = <K extends keyof PropertyFacts, T>(key: K, id: string, r: Read<T>) =>
    set(key, sourced(r, id) as PropertyFacts[K] | undefined, header(id));
  fact('property_type', 'property_type', readPropertyType(cell('property_type')));
  fact('area_sqft', 'sqft', readArea(cell('sqft')));
  const area = facts.area_sqft;
  if (area?.confidence === 'approx') {
    warnings.push({ code: 'approx_area', row, column: 'Sqft', message: `row ${row}: the area ${cellText(cell('sqft'))} is marked approximate by StreetEasy (likely AI-inferred); its $/sqft inherits that` });
  }
  fact('beds', 'beds', readCount(cell('beds')));
  fact('baths', 'baths', readHalfCount(cell('baths')));
  fact('floor', 'floor', readFloor(cell('floor')));
  fact('sale_price', 'sale_price', readMoney(cell('sale_price')));
  fact('list_price', 'list_price', readMoney(cell('list_price')));
  fact('status_date', 'status_date', readDate(cell('status_date'), date1904));
  fact('common_charges_monthly', 'common_charges', readMoney(cell('common_charges')));
  fact('taxes_monthly', 'taxes', readMoney(cell('taxes')));
  fact('maintenance_monthly', 'maintenance', readMoney(cell('maintenance')));
  fact('building_units', 'building_units', readCount(cell('building_units')));
  fact('building_stories', 'building_stories', readCount(cell('building_stories')));
  fact('year_built', 'year_built', readCount(cell('year_built')));

  // A closing record's zeros mean "no listing data", not zero.
  const dom = readCount(cell('days_on_market'));
  if (!(closing && dom.value === 0)) fact('days_on_market', 'days_on_market', dom);
  const engagementCount = (id: string): number | null => {
    const r = readCount(cell(id));
    return closing && r.value === 0 ? null : r.value;
  };
  const engagement = closing && ['page_views', 'saves', 'shares'].every((id) => !(readCount(cell(id)).value))
    ? null
    : { page_views: engagementCount('page_views'), saves: engagementCount('saves'), shares: engagementCount('shares') };

  const tags = {
    features: readTags(cell('features')),
    amenities: readTags(cell('amenities')),
    policies: readTags(cell('policies')),
  };
  for (const t of tagFacts(tags, EXPORT_TAG_NAMES)) {
    (facts as Record<string, Sourced<unknown>>)[t.field] = tagged(t.value, t.listed, t.note);
  }
  // A penthouse or a floor guessed from the unit label is a suggestion for the
  // agent to confirm; the export's own facts stand meanwhile.
  const suggestions = unitLabelSuggestions(identity.unit.raw, facts, 'se_export', asOf);

  if (closing) {
    warnings.push({
      code: 'closing_record', row,
      message: `row ${row} (${identity.address.street ?? 'no address'} ${identity.unit.raw ?? ''}) is a public-record closing: no asking price, days on market, engagement, features or amenities — its condition can't be checked`.replace(/\s+/g, ' '),
    });
  }

  const ppsfRaw = cellText(cell('export_ppsf'));
  const ppsfNumber = ppsfRaw === '' ? null : Number(ppsfRaw.replace(/^~/, '').replace(/[$,\s]|ft²|ft2|sq\.?\s*ft|sqft/gi, ''));

  const extra: Record<string, string> = {};
  const used = new Set(mapping.index.values());
  const width = Math.max(headers.length, cells.length);
  for (let i = 0; i < width; i++) {
    if (used.has(i)) continue;
    const value = cellText(cells[i] ?? null);
    if (value === '') continue;
    const name = headers[i]?.trim() ? headers[i]!.trim() : `(column ${i + 1})`;
    extra[extra[name] === undefined ? name : `${name} (${i + 1})`] = value;
  }

  const record: CompRecord = {
    identity,
    status,
    facts,
    engagement,
    building_name: text('building_name'),
    neighborhood: text('neighborhood'),
    agent_commentary: text('agent_commentary'),
    tags,
    ignored_export_price_per_sqft: ppsfRaw === ''
      ? null
      : { raw: ppsfRaw, value: ppsfNumber !== null && Number.isFinite(ppsfNumber) ? ppsfNumber : null },
    flags: { closing_record: closing, approx_area: area?.confidence === 'approx' },
    origin: { parser_version: PARSER_VERSION, row, as_of: asOf, via: 'export' },
  };
  if (Object.keys(extra).length > 0) record.extra_columns = extra;
  if (suggestions.length > 0) record.suggestions = suggestions;
  return record;
}
