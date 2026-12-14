// The workspace's screens after the design port (Dispatch 14): Sort, the Gate,
// Findings, Send and Done, with the progress row's three steps over them.
// Plain functions, shared by the shell and every screen.
import type { WorkspaceComp } from '../../../workspace/engine-input.ts';
import { isTag } from '../../../workspace/features.ts';
import { noteOf, type Intake } from '../../../workspace/state.ts';

export type ScreenId = 'comps' | 'sort' | 'gate' | 'findings' | 'send' | 'done';

/**
 * Every screen the app can show, for the activity log (Dispatch 22b): the workspace's, the new
 * report's three steps, the reports list and the Access panel. The server takes `screen.<id>`
 * only for these (server/api/activity.ts); add a screen here when the router gains one.
 */
export const SCREEN_IDS = [
  'reports', 'access', 'new-report', 'new-report-details', 'new-report-comps',
  'sort', 'gate', 'findings', 'send', 'done',
] as const satisfies readonly string[];
export type LoggedScreen = (typeof SCREEN_IDS)[number];

/**
 * The workspace's steps (design pass, comps.md, 2026-11-18): Add comps → Sort → Findings → Send. The Gate
 * sits under Findings; Done under Send. Add comps left the New comp window to be the first of them.
 */
export type ProgressId = 'comps' | 'sort' | 'findings' | 'send';
export const PROGRESS: { id: ProgressId; n: number; label: string }[] = [
  { id: 'comps', n: 1, label: 'Add comps' },
  { id: 'sort', n: 2, label: 'Sort' },
  { id: 'findings', n: 3, label: 'Findings' },
  // "Email", not "Send": agents took the step for a send button (Zach's walk, 2026-12-14). The screen's id stays send.
  { id: 'send', n: 4, label: 'Email' },
];

export function progressStep(screen: ScreenId): ProgressId {
  return screen === 'gate' ? 'findings' : screen === 'done' ? 'send' : screen;
}

export function isScreen(s: string | null): s is ScreenId {
  return s === 'comps' || s === 'sort' || s === 'gate' || s === 'findings' || s === 'send' || s === 'done';
}

/** The activity log's name for a screen: Add comps keeps the name it had as the window's last step. */
export function loggedWorkspaceScreen(s: ScreenId): LoggedScreen {
  return s === 'comps' ? 'new-report-comps' : s;
}

/** What a comp still needs before Findings unlocks: a tier, at least one tag, and a note for a practice agent. */
export type Need = 'tier' | 'note' | 'tag';

/** The agent's level: practice (new) or full (graduated). */
export type Level = 'practice' | 'full';

/**
 * NB-8 (NW-046, Kimani's A, 2026-10-21): a practice agent needs a note and
 * tags on every comp; a full agent needs the tags, and the note is theirs
 * to write or not. This reverses D-27's "a note and a tag for every agent".
 */
export const noteRequired = (level: Level) => level === 'practice';

export function needsOf(c: WorkspaceComp, level: Level): Need[] {
  const j = c.judgment;
  const needs: Need[] = [];
  if (!j?.tier) needs.push('tier');
  if (noteRequired(level) && !noteOf(j)) needs.push('note');
  // Only the list's tags count (Dispatch 20): an agent's own tag says something, but not what the list asks.
  // A comp marked ✕ is out of the numbers and the email, so it needs no tags (2026-12-04 walk, #11); its note stays.
  if (j?.tier !== 'excluded' && !(j?.tags ?? []).some(isTag)) needs.push('tag');
  return needs;
}

export interface SortReadiness {
  /**
   * Findings unlocks: every comp that can be sorted has a tier, and none waits for a confirm. Tags and notes
   * don't hold it (Noble's walk, NS-14): Findings asks first while any is missing (`complete`, `skipQuestion`).
   * To put the hard rule back (NB-8), make `ready` require `complete` again.
   */
  ready: boolean;
  /** Every comp has everything it needs (needsOf): tier, tags and, at the practice level, a note. */
  complete: boolean;
  /** The comps that still need something, in list order. */
  incomplete: { comp: WorkspaceComp; needs: Need[] }[];
  /** Comps read from a link and not yet checked on Sort (`unconfirmed`): check or remove them first. */
  toConfirm: WorkspaceComp[];
  /** Comps that can be sorted (a comp the engine can't sort doesn't count). */
  counted: number;
  /** A note is required at this level. */
  noteRequired: boolean;
}

/**
 * The Sort → Gate requirement (Dispatch 14, item 6). Comps still to confirm
 * must be confirmed or removed; comps that can't be sorted (no address, a
 * status the engine doesn't know) don't count. With no comps, it isn't ready.
 */
export function sortReadiness(comps: WorkspaceComp[], level: Level): SortReadiness {
  const sortable = comps.filter((c) => !c.unsortable);
  const toConfirm = sortable.filter((c) => c.unconfirmed);
  const incomplete = sortable.filter((c) => !c.unconfirmed).map((comp) => ({ comp, needs: needsOf(comp, level) })).filter((x) => x.needs.length);
  const gate = sortable.length > 0 && !toConfirm.length && !incomplete.some((x) => x.needs.includes('tier'));
  return {
    ready: gate, complete: gate && !incomplete.length, incomplete, toConfirm, counted: sortable.length,
    noteRequired: noteRequired(level),
  };
}

/**
 * What Findings asks before going on with comps still missing tags or notes (NS-14): "2 comps have no tags.
 * Continue anyway?" Null when nothing is missing, or when a tier is (that still holds Findings).
 */
export function skipQuestion(r: SortReadiness): string | null {
  if (!r.ready || r.complete) return null;
  const n = (need: Need) => r.incomplete.filter((x) => x.needs.includes(need)).length;
  const tags = n('tag'), notes = n('note');
  const one = (k: number, what: string) => `${k} comp${k === 1 ? ' has' : 's have'} no ${what}`;
  const parts = [tags ? one(tags, 'tags') : null, notes ? one(notes, 'note') : null].filter(Boolean);
  return parts.length ? `${parts.join(', and ')}. Continue anyway?` : null;
}

/** What every comp needs, in a phrase: "a tier, a note and tags", or "a tier and tags". */
export function needsPhrase(r: Pick<SortReadiness, 'noteRequired'>): string {
  return r.noteRequired ? 'a tier, a note and tags' : 'a tier and tags';
}

/** "3 comps need a tier, note or tags" — the helper link under the Findings button. */
export function readinessLine(r: SortReadiness): string {
  if (r.ready) return '';
  if (!r.counted) return 'Add comps to sort';
  const parts: string[] = [];
  const untiered = r.incomplete.filter((x) => x.needs.includes('tier')).length;
  if (untiered) parts.push(`${untiered} comp${untiered === 1 ? ' needs' : 's need'} a tier`);
  if (r.toConfirm.length) parts.push(`${r.toConfirm.length} to check`);
  return parts.join(' · ');
}

/**
 * Square footage (the handoff, "No square footage"): with no interior size and
 * no estimate of one, every per-SF figure and size column is hidden on every
 * screen. A co-op never prices by the square foot (the engine refuses $/sq ft
 * for co-op reports), so it counts as no size whatever the intake says.
 */
export function hasSF(intake: Intake, propertyType: 'condo' | 'coop' = 'condo'): boolean {
  return propertyType === 'condo' && Boolean(intake.areaSqft && intake.areaSqft.value > 0);
}

/**
 * The home's short name, as the handoff writes it ("17L has it too", "What
 * makes it comparable to 17L"): the unit without its "#", else the street
 * line, else the report's title.
 */
export function homeName(intake: Intake, title: string): string {
  const unit = intake.unit?.value.trim().replace(/^#\s*/, '');
  if (unit) return unit;
  const street = intake.address?.value.split(',')[0]?.trim();
  return street || title.trim() || 'the home';
}
