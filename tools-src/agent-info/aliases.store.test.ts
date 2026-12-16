// Saved aliases against the real stores: agent-info writes them on a read, agent-store keeps them through a save and a
// publish, and they never reach `live` or the preview link (they sit beside draft and live, like the photo side).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import agentStore from '../../netlify/functions/agent-store.mjs';
import agentInfo from '../../netlify/functions/agent-info.mts';

const CMS = 'cms-token-fedcba9876543210';

describe('saved aliases', () => {
  let server: BlobsServer, dir: string, url: string;
  const saved: Record<string, string | undefined> = {};
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'agent-info-aliases-'));
    server = new BlobsServer({ directory: dir, token: 'local' });
    url = `http://localhost:${(await server.start()).port}`;
    for (const k of ['NETLIFY_BLOBS_CONTEXT', 'CB_CMS_TOKEN', 'NETLIFY_BUILD_HOOK', 'SE_AUTOMATION_URL', 'SE_AUTOMATION_SECRET']) saved[k] = process.env[k];
    process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: 'local-site', token: 'local' })).toString('base64');
    process.env.CB_CMS_TOKEN = CMS;
    for (const k of ['NETLIFY_BUILD_HOOK', 'SE_AUTOMATION_URL', 'SE_AUTOMATION_SECRET']) delete process.env[k];
  });
  after(async () => {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    await server?.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const call = async (fn: (r: Request) => Promise<Response>, method: string, body?: unknown, query = '', token = CMS) => {
    const res = await fn(new Request(`https://studio.test/.netlify/functions/x${query}`, {
      method, headers: token ? { authorization: `Bearer ${token}`, 'content-type': 'application/json' } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) };
  };
  const raw = async () => JSON.parse((await getStore({ name: 'cb-agents', edgeURL: url, uncachedEdgeURL: url, consistency: 'strong', token: 'local', siteID: 'local-site' })
    .get('annika-yan', { type: 'text' }))!);
  const draft = { identity: { name: 'Qun (Annika) Yan', title: 'Licensed Real Estate Agent' }, contact: { email: 'a.yan@casa-blanca.com' } };

  test('a read saves the names it found, once', async () => {
    assert.equal((await call(agentStore, 'POST', { action: 'create', slug: 'annika-yan', draft })).status, 200);
    const r1 = await call(agentInfo, 'GET');
    assert.equal(r1.status, 200);
    assert.equal(r1.body.aliasesSaved, 3);
    assert.deepEqual((await raw()).aliases.map((a: { name: string; source: string }) => `${a.name}/${a.source}`),
      ['Qun (Annika) Yan/CMS', 'Qun Yan/nickname', 'Annika Yan/nickname']);
    const r2 = await call(agentInfo, 'GET');
    assert.equal(r2.body.aliasesSaved, 0, 'nothing new, nothing written');
    assert.ok(r2.body.agents[0].aliasList.every((a: { saved: boolean }) => a.saved));
  });

  test('by hand: add and remove', async () => {
    assert.equal((await call(agentInfo, 'POST', { action: 'alias-add', slug: 'annika-yan', name: 'A. Yan' })).body.added, 1);
    assert.ok((await raw()).aliases.some((a: { name: string; source: string }) => a.name === 'A. Yan' && a.source === 'by hand'));
    assert.equal((await call(agentInfo, 'POST', { action: 'alias-remove', slug: 'annika-yan', name: 'a. yan' })).body.removed, 1);
    assert.equal((await call(agentInfo, 'POST', { action: 'alias-add', slug: 'nobody', name: 'X Y' })).status, 404);
    assert.equal((await call(agentInfo, 'POST', { action: 'alias-add', slug: 'annika-yan', name: 'X Y' }, '', 'wrong')).status, 401);
  });

  test('a CMS save and a publish keep the aliases, and neither live nor the preview carries them', async () => {
    const before = (await raw()).aliases;
    assert.equal((await call(agentStore, 'POST', { action: 'save', slug: 'annika-yan', draft: { ...draft, aliases: [{ name: 'smuggled', source: 'by hand' }] } })).status, 200);
    assert.equal((await call(agentStore, 'POST', { action: 'publish', slug: 'annika-yan' })).status, 200);
    const rec = await raw();
    assert.deepEqual(rec.aliases, before);
    assert.equal(rec.draft.aliases, undefined);
    assert.equal(rec.live.aliases, undefined);
    const prev = await call(agentStore, 'GET', undefined, `?slug=annika-yan&preview=${rec.previewToken}`, '');
    assert.equal(prev.status, 200);
    assert.ok(!/"aliases"|Qun Yan/.test(prev.text));
  });
});
