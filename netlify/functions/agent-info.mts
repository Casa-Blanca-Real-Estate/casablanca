// /.netlify/functions/agent-info — every agent, joined across the places agent info lives (Dec 1, step 2 of the
// agent-record plan: docs/agent-cms/agent-record.md). Same gate as the agent store: Authorization:
// Bearer <CB_CMS_TOKEN>. The lead service's agent list comes from Railway with SE_AUTOMATION_SECRET and carries only
// flags (own password set, rejected, when it was set), never a password. The join itself is tools-src/agent-info/join.ts.
//
// Aliases (Dec 16): a read also saves any name the join found that the record doesn't have yet (`aliases` on the record,
// beside draft and live; tools-src/agent-info/aliases.ts), so names are kept, not worked out again. Writes edit the record
// it read and keep every key it doesn't know, like agent-store and agent-pics.
//   POST {action: 'alias-add', slug, name}    adds a name by hand (and its nickname forms)
//   POST {action: 'alias-remove', slug, name} removes one; a name a source still gives comes back on the next read
import { getStore } from '@netlify/blobs';
import { joinAgents, type CmsRecord, type ServiceAgent } from '../../tools-src/agent-info/join.ts';
import { storedAliases, mergeAliases, cleanName, type Alias } from '../../tools-src/agent-info/aliases.ts';

const STORE = 'cb-agents';
const INDEX_KEY = '_index';
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
function safeEqual(a: string, b: string) {
  const enc = new TextEncoder(), A = enc.encode(a || ''), B = enc.encode(b || '');
  if (A.length !== B.length || A.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < A.length; i++) diff |= A[i] ^ B[i];
  return diff === 0;
}

async function cmsRecords(): Promise<CmsRecord[]> {
  const store = getStore({ name: STORE, consistency: 'strong' });
  let idx: string[] = [];
  try { idx = JSON.parse((await store.get(INDEX_KEY, { type: 'text' })) || '[]'); } catch { idx = []; }
  try { const { blobs } = await store.list(); idx = [...idx, ...blobs.map((b) => b.key)]; } catch { /* the index is enough */ }
  const slugs = [...new Set(idx)].filter((s) => s !== INDEX_KEY && SLUG_RE.test(s));
  const recs = await Promise.all(slugs.map(async (s) => {
    try { return JSON.parse((await store.get(s, { type: 'text' })) || 'null'); } catch { return null; }
  }));
  return recs.filter(Boolean);
}

// Adds aliases to one record: reads it fresh, merges, writes only when something is new.
async function saveAliases(slug: string, add: Alias[]): Promise<number> {
  const store = getStore({ name: STORE, consistency: 'strong' });
  const rec = JSON.parse((await store.get(slug, { type: 'text' })) || 'null');
  if (!rec) return 0;
  const { list, added } = mergeAliases(storedAliases(rec.aliases), add, new Date().toISOString());
  if (!added.length) return 0;
  rec.aliases = list;
  await store.set(slug, JSON.stringify(rec));
  return added.length;
}

async function serviceAgents(): Promise<{ agents: ServiceAgent[] | null; error: string | null }> {
  const base = (process.env.SE_AUTOMATION_URL || '').replace(/\/+$/, ''), secret = process.env.SE_AUTOMATION_SECRET;
  if (!base || !secret) return { agents: null, error: 'The lead service isn’t connected (SE_AUTOMATION_URL / SE_AUTOMATION_SECRET).' };
  try {
    const r = await fetch(`${base}/agents`, { headers: { 'x-casa-secret': secret }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { agents: null, error: `The lead service answered ${r.status}.` };
    const list = await r.json() as ServiceAgent[];
    // Keep only what the join reads: no field the service might add later rides along by accident.
    return { agents: list.map((a) => ({ id: a.id, name: a.name, email: a.email, seName: a.seName || null, nameFrom: a.nameFrom || null, hasOwnPassword: !!a.hasOwnPassword,
      passwordRejected: !!a.passwordRejected, passwordSetAt: a.passwordSetAt, autoAdded: a.autoAdded, addedByHand: a.addedByHand })), error: null };
  } catch {
    return { agents: null, error: 'The lead service didn’t answer.' };
  }
}

export default async (req: Request) => {
  const secret = process.env.CB_CMS_TOKEN;
  if (!secret) return json({ error: 'not-configured', message: 'CB_CMS_TOKEN is not set.' }, 503);
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!safeEqual(token, secret)) return json({ error: 'unauthorized' }, 401);
  if (req.method === 'POST') {
    let body: { action?: string; slug?: string; name?: string };
    try { body = await req.json(); } catch { return json({ error: 'Invalid JSON body' }, 400); }
    const slug = String(body.slug || '').toLowerCase(), name = cleanName(body.name);
    if (!SLUG_RE.test(slug) || !name) return json({ error: 'slug and name required' }, 400);
    const store = getStore({ name: STORE, consistency: 'strong' });
    const rec = JSON.parse((await store.get(slug, { type: 'text' })) || 'null');
    if (!rec) return json({ error: 'Not found' }, 404);
    if (body.action === 'alias-add') {
      const added = await saveAliases(slug, [{ name, source: 'by hand', at: '' }]);
      return json({ ok: true, added });
    }
    if (body.action === 'alias-remove') {
      const before = storedAliases(rec.aliases);
      rec.aliases = before.filter((a) => a.name.toLowerCase() !== name.toLowerCase());
      if (rec.aliases.length !== before.length) await store.set(slug, JSON.stringify(rec));
      return json({ ok: true, removed: before.length - rec.aliases.length });
    }
    return json({ error: 'Unknown action' }, 400);
  }
  if (req.method !== 'GET') return json({ error: 'method' }, 405);
  const [cms, svc] = await Promise.all([cmsRecords(), serviceAgents()]);
  const agents = joinAgents(cms, svc.agents);
  // Save what's new. Only names from a source that answered: a lead service that didn't answer adds nothing.
  let saved = 0;
  const pending = agents.filter((a) => a.slug && a.toSave.length);
  const results = await Promise.allSettled(pending.map((a) => saveAliases(a.slug!, a.toSave)));
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    saved += r.value;
    const done = new Set(pending[i].toSave.map((x) => x.name.toLowerCase()));
    for (const x of pending[i].aliasList) if (done.has(x.name.toLowerCase())) x.saved = true;
    pending[i].toSave = [];
  });
  return json({
    ok: true, generatedAt: new Date().toISOString(), agents, aliasesSaved: saved,
    sources: { cms: cms.length, leadService: svc.agents ? svc.agents.length : null, leadServiceError: svc.error, filemaker: null },
  });
};
