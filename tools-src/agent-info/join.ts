// One view of every agent, joined across the places agent info lives today (Kimani, Dec 1: "all of it should be
// available in its totality in the agent CMS"). Step 2 of the plan: read-only, filled from current sources:
//   - the agent CMS store (cb-agents): site record, identity and contact, photos;
//   - the lead service on Railway (/agents): the StreetEasy login it uses, with flags only, never a password;
//   - Studio access, from the rule in tools-src/comp-report/server/access.ts (any @casa-blanca.com account signs in);
//   - FileMaker: `profile` and `routing` on the CMS record, owned by FileMaker and empty until its sync exists.
// Pure: no I/O, so the join is tested on its own (join.test.ts).
//
// Aliases (Dec 16) are saved on the record (`aliases`, see aliases.ts) and matched on like any other name; whatever this
// join finds that isn't saved yet comes back in `toSave`, which agent-info writes to the record once.
import { storedAliases, mergeAliases, withForms, type Alias, type AliasSource } from './aliases.ts';

export interface CmsRecord {
  slug: string;
  status?: string;
  draft?: { identity?: { name?: string; title?: string; licenseNumber?: string; formerNames?: string[] };
    contact?: { phone?: string; email?: string } };
  pic?: { outputs?: unknown[] };
  profile?: Record<string, unknown> | null; // from FileMaker (step 3)
  routing?: Record<string, unknown> | null; // from FileMaker (step 3)
  aliases?: unknown;                        // saved aliases, beside draft and live (aliases.ts)
  updatedAt?: string;
}
export interface ServiceAgent {
  id?: string; name?: string; email: string;
  seName?: string | null;          // the account's full name as StreetEasy shows it (Dec 16)
  nameFrom?: string | null;
  hasOwnPassword?: boolean; passwordRejected?: boolean; passwordSetAt?: string;
  autoAdded?: string; addedByHand?: string;
}
export interface AgentInfo {
  key: string;                    // the agent's Casa email when we know it, else a name key
  name: string;
  slug: string | null;            // the CMS record, if any
  site: { status: string | null; photos: number; updatedAt: string | null } | null;
  identity: { title: string | null; licenseNumber: string | null; phone: string | null };
  emails: { casa: string | null; cms: string | null; streeteasy: string | null };
  aliases: string[];              // every name this person goes by across the sources, the display name first
  aliasList: (Alias & { saved: boolean })[]; // the same names with where each came from, and whether it's saved yet
  toSave: Alias[];                // found here, not on the record yet: agent-info saves these (never from a last-name match)
  matchedBy: 'email' | 'name' | 'StreetEasy name' | 'last name' | null; // how the lead service was tied to the CMS record
  leadService: null | {
    email: string; name: string | null; ownPassword: boolean; passwordRejected: boolean;
    passwordSetAt: string | null; added: string | null; addedHow: 'by hand' | 'automatically' | 'starting list';
  };
  studio: { compReport: string };
  filemaker: { profile: Record<string, unknown> | null; routing: Record<string, unknown> | null };
  gaps: string[];
}

const lower = (s: unknown) => String(s ?? '').trim().toLowerCase();
const CASA = 'casa-blanca.com';
// StreetEasy aliases are <x>@email.casa-blanca.com; the agent's own address is <x>@casa-blanca.com.
export function casaEmail(email: unknown): string | null {
  const e = lower(email);
  const m = e.match(/^([^@\s]+)@(?:email\.)?casa-blanca\.com$/);
  return m ? `${m[1]}@${CASA}` : null;
}
// The last word of a name, for the last-resort match ("Frank Novitzki" and "Noble Novitzki").
export function lastName(name: unknown): string | null {
  const w = lower(name).replace(/@.*$/, '').replace(/[^a-z\s.'-]/g, ' ').split(/[\s.]+/).filter(Boolean);
  return w.length >= 2 ? w[w.length - 1] : null;
}
// "Kara Dusenbury" → "kara|dusenbury": the whole first name, so "Chalour Smith" never matches "Chris Smith".
export function fullKey(name: unknown): string | null {
  const w = lower(name).replace(/@.*$/, '').replace(/[^a-z\s.'-]/g, ' ').split(/[\s.]+/).filter(Boolean);
  return w.length >= 2 && w[0].length > 1 ? `${w[0]}|${w[w.length - 1]}` : null;
}
// Adds a name to a list unless the list already has it (ignoring case and spacing).
function addAlias(list: string[], name: unknown) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (n && !list.some((x) => lower(x) === lower(n))) list.push(n);
}
// "Erick Maceda" and "E. Maceda" and "e.maceda@…" all give "e|maceda". Middle names are dropped.
export function nameKey(nameOrLocal: unknown): string | null {
  const words = lower(nameOrLocal).replace(/@.*$/, '').replace(/[^a-z\s.'-]/g, ' ')
    .split(/[\s.]+/).filter(Boolean);
  if (words.length < 2) return null;
  return `${words[0][0]}|${words[words.length - 1]}`;
}

export function joinAgents(cms: CmsRecord[], service: ServiceAgent[] | null): AgentInfo[] {
  const out: AgentInfo[] = [];
  const byEmail = new Map<string, AgentInfo>();
  const byName = new Map<string, AgentInfo[]>(), byFull = new Map<string, AgentInfo[]>();
  const addName = (k: string | null, a: AgentInfo, m = byName) => { if (k) m.set(k, [...new Set([...(m.get(k) || []), a])]); };
  const stored = new Map<AgentInfo, Alias[]>(), foundBy = new Map<AgentInfo, { name: unknown; source: AliasSource }[]>();
  const found = (a: AgentInfo) => { let l = foundBy.get(a); if (!l) foundBy.set(a, (l = [])); return l; };

  for (const rec of cms) {
    const d = rec.draft || {};
    const cmsEmail = lower(d.contact?.email) || null;
    const casa = casaEmail(cmsEmail);
    const name = d.identity?.name || rec.slug;
    const a: AgentInfo = {
      key: casa || `name:${nameKey(name) || rec.slug}`,
      name, slug: rec.slug,
      site: { status: rec.status || null, photos: Array.isArray(rec.pic?.outputs) ? rec.pic!.outputs!.length : 0, updatedAt: rec.updatedAt || null },
      identity: { title: d.identity?.title || null, licenseNumber: d.identity?.licenseNumber || null, phone: d.contact?.phone || null },
      emails: { casa, cms: cmsEmail, streeteasy: null },
      aliases: [], aliasList: [], toSave: [], matchedBy: null,
      leadService: null,
      studio: { compReport: '' },
      filemaker: { profile: rec.profile || null, routing: rec.routing || null },
      gaps: [],
    };
    out.push(a);
    if (casa) byEmail.set(casa, a);
    const saved = storedAliases(rec.aliases);
    stored.set(a, saved);
    const f = found(a);
    if (d.identity?.name) f.push({ name: d.identity.name, source: 'CMS' });
    for (const n of d.identity?.formerNames || []) f.push({ name: n, source: 'former name' });
    // Every name on the record, with "Qun (Annika) Yan" also as "Qun Yan" and "Annika Yan", is a name to match on.
    for (const n of withForms([name, ...(d.identity?.formerNames || []), ...saved.map((x) => x.name)])) {
      addName(nameKey(n), a); addName(fullKey(n), a, byFull); addAlias(a.aliases, n);
    }
  }
  // Last names that only one CMS record has, for the last-resort match.
  const byLast = new Map<string, AgentInfo[]>();
  for (const a of out) for (const n of a.aliases) { const l = lastName(n); if (l) byLast.set(l, [...new Set([...(byLast.get(l) || []), a])]); }
  const serviceLast = new Map<string, number>();
  for (const s of service || []) for (const l of new Set([lastName(s.seName), lastName(s.name), lastName(s.email)].filter(Boolean) as string[]))
    serviceLast.set(l, (serviceLast.get(l) || 0) + 1);

  for (const s of service || []) {
    const casa = casaEmail(s.email);
    let a = casa ? byEmail.get(casa) : undefined;
    let how: AgentInfo['matchedBy'] = a ? 'email' : null;
    if (!a) {
      // No email on the CMS record: match by name, but only when exactly one record fits. StreetEasy's full name first
      // ("Kara Dusenbury"), then the service's name ("K. Dusenbury"), then the address ("k.dusenbury@…").
      // A full name must match in full; only an initial ("K. Dusenbury", "k.dusenbury@") matches by initial.
      const initial = (n: unknown) => /^[a-z]\.?\s*\S+$/i.test(String(n ?? '').trim()) || /@/.test(String(n ?? ''));
      const tries: [unknown, AgentInfo['matchedBy']][] = [[s.seName, 'StreetEasy name'], [s.name, 'name'], [s.email, 'name']];
      for (const [n, h] of tries) {
        if (!n) continue;
        const cands = (initial(n) ? byName.get(nameKey(n) || '') : byFull.get(fullKey(n) || '') || [])?.filter((x) => !x.leadService) || [];
        if (cands.length === 1) { a = cands[0]; how = h; break; }
      }
    }
    if (!a) {
      // Last resort: the same last name, when only one CMS record and only one lead account have it ("Noble Novitzki" is
      // StreetEasy's "Frank Novitzki"). Shown as matched by last name so a person can check it.
      const l = lastName(s.seName) || lastName(s.name) || lastName(s.email);
      const cands = l && serviceLast.get(l) === 1 ? (byLast.get(l) || []).filter((x) => !x.leadService) : [];
      if (cands.length === 1) { a = cands[0]; how = 'last name'; }
    }
    if (!a) {
      a = {
        key: casa || `email:${lower(s.email)}`, name: s.name || s.email, slug: null, site: null,
        identity: { title: null, licenseNumber: null, phone: null },
        emails: { casa, cms: null, streeteasy: null }, aliases: [], aliasList: [], toSave: [], matchedBy: null, leadService: null, studio: { compReport: '' },
        filemaker: { profile: null, routing: null }, gaps: [],
      };
      out.push(a);
      if (casa) byEmail.set(casa, a);
    }
    if (!a.emails.casa && casa) a.emails.casa = casa;
    if (a.slug) a.matchedBy = how;
    // A lead-service-only agent is named by StreetEasy's full name when there is one, not "K. Dusenbury".
    if (!a.slug && s.seName && /^[A-Z]\.\s*\S+$/.test(a.name)) a.name = s.seName;
    for (const n of withForms([s.seName, s.name])) addAlias(a.aliases, n);
    if (s.seName) found(a).push({ name: s.seName, source: 'StreetEasy' });
    if (s.name) found(a).push({ name: s.name, source: 'lead service' });
    if (/@email\.casa-blanca\.com$/.test(lower(s.email))) a.emails.streeteasy = lower(s.email);
    a.leadService = {
      email: lower(s.email), name: s.name || null, ownPassword: !!s.hasOwnPassword, passwordRejected: !!s.passwordRejected,
      passwordSetAt: s.passwordSetAt || null, added: s.addedByHand || s.autoAdded || null,
      addedHow: s.addedByHand ? 'by hand' : s.autoAdded ? 'automatically' : 'starting list',
    };
  }

  const now = new Date().toISOString();
  for (const a of out) {
    // What's saved, plus what this join found; only a CMS record can save, and never names from a last-name match.
    const saved = stored.get(a) || [];
    const all = mergeAliases(saved, found(a), now);
    a.aliasList = all.list.map((x) => ({ ...x, saved: saved.includes(x) }));
    const trusted = a.matchedBy === 'last name' ? found(a).filter((x) => x.source !== 'StreetEasy' && x.source !== 'lead service') : found(a);
    a.toSave = a.slug ? mergeAliases(saved, trusted, now).added : [];
    for (const x of a.aliasList) addAlias(a.aliases, x.name);
    addAlias(a.aliases, a.name);
    a.aliases = [a.name, ...a.aliases.filter((x) => lower(x) !== lower(a.name))];
    a.studio.compReport = a.emails.casa ? 'Signs in as an agent (Casa email)' : 'Only with an allowlist entry (no Casa email on file)';
    if (!a.slug) a.gaps.push('No agent record in the CMS');
    if (!a.emails.casa) a.gaps.push('No Casa email on file');
    if (service && !a.leadService) a.gaps.push('Not in the lead service');
    if (a.leadService?.passwordRejected) a.gaps.push('StreetEasy rejected the password');
    if (!a.filemaker.profile) a.gaps.push('Not synced from FileMaker yet');
    if (a.matchedBy === 'last name') a.gaps.push('Tied to the lead service by last name only: check it');
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}
