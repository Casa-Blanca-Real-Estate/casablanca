// StreetEasy's comparables export (Dispatch 28, NS-1): the file the comp report
// page's Export button gives. It isn't the 31-column comp export. It comes in
// sections, each a title line, a header row, rows and blank lines:
//
//   Active Listings        price is the ask, days_on_market
//   In-Contract Listings   price is the last ask
//   Past Listings          rentals or off-market (price_per_month, listing_type)
//   Recorded Sales         closing_price is the sale, filing_date its date, price the last ask
//
// It has no listing URL, no photos, no floor and no neighborhood, and
// `size_sqft` is 0 when StreetEasy doesn't know it. This module finds the
// sections and maps their snake_case headers onto the comp export's column
// ids, so each row is built exactly as a comp-export row is.

import type { ColumnMapping } from './columns.ts';
import { cellText, isBlank, type Cell } from './values.ts';

export type SectionKind = 'active' | 'in_contract' | 'past' | 'sold';

export const SECTION_TITLES: Record<string, SectionKind> = {
  'active listings': 'active',
  'in-contract listings': 'in_contract',
  'in contract listings': 'in_contract',
  'past listings': 'past',
  'recorded sales': 'sold',
};

/** The status each section gives its rows, written as the comp export writes a status. */
export const SECTION_STATUS: Record<Exclude<SectionKind, 'past'>, string> = {
  active: 'Active',
  in_contract: 'In Contract',
  sold: 'Sold',
};

export interface Section {
  kind: SectionKind;
  title: string;
  /** 0-based index of the title line in the grid. */
  title_index: number;
  headers: string[];
  /** Each data row with its 1-based line in the file. Blank lines are dropped. */
  rows: { line: number; cells: Cell[] }[];
}

/** A title line: one non-blank cell, the first, naming a known section. */
function sectionTitle(row: readonly Cell[]): SectionKind | null {
  const filled = row.map((c) => cellText(c)).filter((t) => t !== '');
  if (filled.length !== 1 || cellText(row[0] ?? null) === '') return null;
  return SECTION_TITLES[filled[0]!.toLowerCase().replace(/\s+/g, ' ')] ?? null;
}

/**
 * The file's sections, or null when it has none (it's some other file). A
 * section's header row is the first non-blank line after its title.
 */
export function findSections(rows: readonly Cell[][]): Section[] | null {
  const sections: Section[] = [];
  let current: Section | null = null;
  rows.forEach((row, i) => {
    const kind = sectionTitle(row);
    if (kind) {
      current = { kind, title: cellText(row[0]!), title_index: i, headers: [], rows: [] };
      sections.push(current);
      return;
    }
    if (!current || !row.some((c) => !isBlank(c))) return;
    if (current.headers.length === 0) {
      current.headers = row.map((c) => cellText(c));
      return;
    }
    current.rows.push({ line: i + 1, cells: row });
  });
  return sections.length > 0 ? sections : null;
}

/** The comparables headers → the comp export's column ids. The rest are kept as extra columns. */
const COMPARABLES_COLUMNS: Record<string, string> = {
  address: 'address',
  unit: 'unit',
  price: 'list_price',
  closing_price: 'sale_price',
  filing_date: 'status_date',
  days_on_market: 'days_on_market',
  property_type: 'property_type',
  beds: 'beds',
  bath: 'baths',
  baths: 'baths',
  size_sqft: 'sqft',
  cost_per_sqft: 'export_ppsf',
  mtce: 'maintenance',
  taxes: 'taxes',
};

/** Columns a rental row in Past Listings carries; any of them filled marks the row a rental. */
export const RENTAL_COLUMNS = ['price_per_month'] as const;

/**
 * A section's columns mapped onto the comp export's ids, plus the status
 * column the parser appends to every row (at `statusIndex`).
 */
export function mapComparablesColumns(headers: readonly string[]): { mapping: ColumnMapping; statusIndex: number } {
  const index = new Map<string, number>();
  const mapped: ColumnMapping['mapped'] = [];
  const unknown: ColumnMapping['unknown'] = [];
  const duplicates: ColumnMapping['duplicates'] = [];
  headers.forEach((raw, i) => {
    const name = raw.trim().toLowerCase();
    const id = COMPARABLES_COLUMNS[name];
    if (!id) {
      if (name !== '') unknown.push({ header: raw.trim(), index: i });
    } else if (index.has(id)) {
      duplicates.push({ id, header: raw.trim(), index: i });
    } else {
      index.set(id, i);
      mapped.push({ id, header: raw.trim(), index: i, matched_alias: false });
    }
  });
  const statusIndex = headers.length;
  index.set('status', statusIndex);
  return { mapping: { index, mapped, unknown, duplicates, missing: [] }, statusIndex };
}

/** True when a Past Listings row is a rental: it carries a monthly rent, or its listing_type says rental. */
export function isRentalRow(headers: readonly string[], cells: readonly Cell[]): boolean {
  const at = (name: string) => {
    const i = headers.findIndex((h) => h.trim().toLowerCase() === name);
    return i < 0 ? '' : cellText(cells[i] ?? null);
  };
  if (RENTAL_COLUMNS.some((c) => at(c) !== '')) return true;
  return /\brent/i.test(at('listing_type'));
}

/** What the comparables export never carries, for `columns.missing`. */
export const COMPARABLES_MISSING = ['Listing URL', 'Floor', 'Neighborhood'] as const;
