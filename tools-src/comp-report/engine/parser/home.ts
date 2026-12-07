// The home is never one of its own comps (NS-2, Dispatch 28). An export — the
// comp report's CSV, the comparables CSV, or the comps read from a PDF's links
// — often lists the home itself, because it's on the market. A row that is the
// home is left out of the import and reported back, so the screen can say
// "Left out 61 Eastern Parkway #5G: it's the home".
//
// It matches on the normalised address and unit (§12): "Avenue" and "Ave",
// "#5G" and "5G", any case. A home with no unit (a townhouse) matches a row on
// the same street with no unit.

import type { CompRecord, PropertyIdentity } from '../types.ts';
import { identify, sameBuilding } from './property-key.ts';

/** The report's home as the agent gave it: its address line, and its unit when it isn't in the line. */
export interface HomeRef {
  address: string | null;
  unit?: string | null;
}

export interface LeftOut {
  /** The row it came from (the export's row, or the comparables file's line); null for a comp from a link. */
  row: number | null;
  key: string | null;
  reason: 'home';
  /** "Left out 61 Eastern Parkway #5G: it's the home". */
  message: string;
}

/** The home's identity, from what the agent gave, or as it is. */
export function homeIdentity(home: HomeRef | PropertyIdentity): PropertyIdentity {
  if ('key' in home) return home;
  let address = home.address;
  let unit = home.unit && home.unit.trim() !== '' ? home.unit : null;
  // A unit typed as its own part of the line: "786 Washington Avenue, Apt 4-FR, Brooklyn".
  if (!unit && address) {
    const parts = address.split(',').map((p) => p.trim());
    const at = parts.findIndex((p, i) => i > 0 && /^(#|apt\.?\s|apartment\s|unit\s)\s*[\w-]+$/i.test(p));
    if (at > 0) {
      unit = parts[at]!;
      address = parts.filter((_, i) => i !== at).join(', ');
    }
  }
  return identify({ address, unit });
}

/** True when this comp is the home: same building, and the same unit (or neither has one). */
export function isHome(comp: PropertyIdentity, home: HomeRef | PropertyIdentity): boolean {
  const h = homeIdentity(home);
  if (!h.address.normalized_street || !sameBuilding(h, comp)) return false;
  return h.unit.normalized === comp.unit.normalized;
}

/** How a left-out comp is named: "61 Eastern Parkway #5G". */
export function homeWords(comp: PropertyIdentity): string {
  return [comp.address.street, comp.unit.raw].filter(Boolean).join(' ') || 'a row';
}

/**
 * The comps without the home, and what was left out. Generic over anything
 * carrying a comp's identity and origin, so the workspace can run it on comps
 * read from links (the PDF path) as the parser runs it on an export's rows.
 */
export function leaveOutHome<T extends Pick<CompRecord, 'identity' | 'origin'>>(
  comps: readonly T[], home: HomeRef | PropertyIdentity | null | undefined,
): { kept: T[]; left_out: LeftOut[] } {
  if (!home) return { kept: [...comps], left_out: [] };
  const h = homeIdentity(home);
  const kept: T[] = [];
  const left_out: LeftOut[] = [];
  for (const c of comps) {
    if (isHome(c.identity, h)) {
      left_out.push({ row: c.origin?.row ?? null, key: c.identity.key, reason: 'home', message: `Left out ${homeWords(c.identity)}: it's the home` });
    } else {
      kept.push(c);
    }
  }
  return { kept, left_out };
}
