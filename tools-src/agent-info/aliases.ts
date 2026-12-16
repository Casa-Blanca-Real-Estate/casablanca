// Saved aliases (Kimani, Dec 16): every name an agent goes by, kept on their CMS record with where it came from, so a
// StreetEasy name, a FileMaker name with a nickname in brackets or an old made-up name ("K. Dusenbury") all point at
// the same person without being worked out again on every page load.
//
// Stored as `aliases` on the record, beside `draft` and `live` like `pic`: never inside them, so Publish can't carry
// them to a public site and the preview link never shows them. Pure: no I/O, tested in aliases.test.ts.

export type AliasSource = 'CMS' | 'former name' | 'StreetEasy' | 'lead service' | 'FileMaker' | 'nickname' | 'by hand';
export const ALIAS_SOURCES: AliasSource[] = ['CMS', 'former name', 'StreetEasy', 'lead service', 'FileMaker', 'nickname', 'by hand'];
export interface Alias { name: string; source: AliasSource; at: string; from?: string }

const lower = (s: unknown) => String(s ?? '').trim().toLowerCase();
export const cleanName = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);

// "Qun (Annika) Yan" → ["Qun Yan", "Annika Yan"]; "Mel "Michael" Hernandez" the same; "Kara Dusenbury" → [].
// The bracketed name is the one the person goes by; both forms are real names for matching.
export function nicknameForms(name: unknown): string[] {
  const n = cleanName(name);
  const m = n.match(/^(.*?)\s*[("“]([^)"”]+)[)"”]\s*(.*)$/);
  if (!m) return [];
  const before = m[1].trim(), nick = m[2].trim(), after = m[3].trim();
  const out = [[before, after], [nick, after]].map((p) => cleanName(p.filter(Boolean).join(' ')));
  return [...new Set(out)].filter((x) => x.split(' ').length >= 2 && lower(x) !== lower(n));
}

// Reads whatever is on the record, dropping anything malformed. Old records have none.
export function storedAliases(v: unknown): Alias[] {
  if (!Array.isArray(v)) return [];
  const out: Alias[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const name = cleanName((x as Alias).name), source = (x as Alias).source;
    if (!name || !ALIAS_SOURCES.includes(source)) continue;
    if (out.some((y) => lower(y.name) === lower(name))) continue;
    const a: Alias = { name, source, at: String((x as Alias).at || '') };
    if ((x as Alias).from) a.from = cleanName((x as Alias).from);
    out.push(a);
  }
  return out;
}

// Adds each name not already there (ignoring case and spacing), with its nickname forms. Returns the merged list and
// only what's new, so a caller writes nothing when nothing changed. A stored alias keeps its first source.
export function mergeAliases(stored: Alias[], found: { name: unknown; source: AliasSource }[], at: string) {
  const list = [...stored], added: Alias[] = [];
  const add = (name: unknown, source: AliasSource, from?: string) => {
    const n = cleanName(name);
    if (!n || list.some((x) => lower(x.name) === lower(n))) return;
    const a: Alias = { name: n, source, at };
    if (from) a.from = from;
    list.push(a); added.push(a);
  };
  for (const f of found) {
    add(f.name, f.source);
    for (const form of nicknameForms(f.name)) add(form, 'nickname', cleanName(f.name));
  }
  return { list, added };
}

// Every name to match on for a list of names: each name plus its nickname forms.
export function withForms(names: unknown[]): string[] {
  const out: string[] = [];
  for (const n of names) for (const x of [cleanName(n), ...nicknameForms(n)]) if (x && !out.some((y) => lower(y) === lower(x))) out.push(x);
  return out;
}
