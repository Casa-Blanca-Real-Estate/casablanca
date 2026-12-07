// Noble's second walk-through (Dispatch 27) against a real PostgreSQL: the home in its own export never
// comes in as a comp (NS-2), and rows that can't be sorted come out of the Add comps list, by the agent
// and by Hubert, and go back with Undo (NS-3).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { accessConfig } from '../server/access.ts';
import { handleImports } from '../server/api/imports.ts';
import { handleReports } from '../server/api/reports.ts';
import { handleWorkspace, type WorkspaceData } from '../server/api/workspace.ts';
import { withActor, type PoolLike } from '../server/db.ts';
import { editCompForAgent } from '../server/hubert-comps.ts';
import type { IdentityUser } from '../server/identity.ts';
import { neutralNumbers } from '../server/numbers.ts';
import type { AuthDeps, SessionUser } from '../server/session.ts';
import { hideableRow } from '../workspace/engine-input.ts';
import { createTestDatabase, skipWithoutDatabase, testPool, type TestDatabase } from './testing.ts';

const HANNAH_CSV = readFileSync(new URL('../../../docs/comp-report/sources/streeteasy-comp-export-100-barclay-17l-2026-09-23.csv', import.meta.url));
const NOBLE_CSV = readFileSync(new URL('../../../docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv', import.meta.url));
const ANA = 'tok-ana-000000000';
const ana: SessionUser = {
  email: 'ana@casa-blanca.com', name: null, role: 'agent', capability: 'full', identityId: ANA, provider: 'google', persisted: true,
} as SessionUser;
const entry = (value: string) => ({ value, asOf: '2026-12-04' });

describe('Noble’s second walk: the home’s own row, and rows that can’t be sorted', { skip: skipWithoutDatabase }, () => {
  let db: TestDatabase;
  let pool: pg.Pool;
  let deps: AuthDeps;

  before(async () => {
    db = await createTestDatabase();
    pool = testPool(db.ownerUrl, 4);
    deps = {
      verifier: {
        verify: async (t) => (t === ANA ? ({ id: t, email: ana.email, confirmed: true, provider: 'google', name: null } as IdentityUser) : null),
        emailConfirmationRequired: async () => true,
      },
      access: accessConfig({}),
      pool: pool as unknown as PoolLike,
    };
  });
  after(async () => {
    await pool?.end();
    await db?.drop();
  });

  const request = (path: string, method = 'GET', body?: unknown) =>
    new Request(`https://site/api/comp-report/${path}`, {
      method, headers: { authorization: `Bearer ${ANA}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
  const createReport = async (title: string) => (await (await handleReports(request('reports', 'POST', { title }), deps)).json()).report.id as string;
  const load = async (reportId: string) => (await (await handleWorkspace(request(`workspace?report=${reportId}`), deps)).json()) as WorkspaceData;
  const patch = (body: unknown) => handleWorkspace(request('workspace', 'PATCH', body), deps);
  const importCsv = async (reportId: string, csv: Buffer, filename: string) =>
    handleImports(request('imports', 'POST', { reportId, filename, contentBase64: csv.toString('base64'), asOf: '2026-12-04' }), deps);
  const comps = (reportId: string) => withActor(pool as unknown as PoolLike, { kind: 'user', email: ana.email, role: 'agent' }, (tx) => neutralNumbers(tx, reportId));

  test('NS-2: an export that lists the home doesn’t bring the home in as a comp', async () => {
    const reportId = await createReport('200 Chambers Street, #10A');
    // The home is one of the export's rows: 200 Chambers #10A, sold.
    assert.equal((await patch({ reportId, state: { intake: { address: entry('200 Chambers Street, New York, NY'), unit: entry('10A') } } })).status, 200);
    const res = await importCsv(reportId, HANNAH_CSV, 'hannah.csv');
    assert.equal(res.status, 201);
    const data = (await res.json()) as WorkspaceData;
    assert.ok(data.comps.length > 0);
    assert.ok(!data.comps.some((c) => /200 chambers/i.test(c.propertyKey) && /\|10a$/i.test(c.propertyKey)), 'the home isn’t stored as a comp');
    const n = await comps(reportId);
    assert.ok(n);
    assert.ok(!n.comps.some((c) => /200 Chambers/i.test(c.record.identity.address.street ?? '') && c.record.identity.unit.normalized === '10A'), 'nor listed');
    // Another unit in the same building still comes in.
    const other = await createReport('200 Chambers Street, #4B');
    await patch({ reportId: other, state: { intake: { address: entry('200 Chambers Street, New York, NY'), unit: entry('4B') } } });
    const all = (await (await importCsv(other, HANNAH_CSV, 'hannah.csv')).json()) as WorkspaceData;
    assert.equal(all.comps.length, data.comps.length + 1);
  });

  test('NS-3: rows that can’t be sorted come out of the list, and go back', async () => {
    const reportId = await createReport('61 Eastern Parkway, #5G');
    await patch({ reportId, state: { intake: { address: entry('61 Eastern Parkway, Brooklyn, NY'), unit: entry('5G') } } });
    assert.equal((await importCsv(reportId, NOBLE_CSV, 'noble.csv')).status, 201);
    const before = await comps(reportId);
    const unsortable = before!.comps.filter((c) => c.unsortable);
    // Before Dispatch 28's parser, the comparables export's rows can't be sorted; after it, some may still not be.
    if (!unsortable.length) return;
    assert.ok(!before!.comps.some((c) => c.record.identity.address.street === '61 Eastern Parkway' && c.record.identity.unit.normalized === '5G'), 'NS-2: the home’s row isn’t listed either');
    const ids = unsortable.map(hideableRow);
    assert.ok(ids.every((id) => typeof id === 'string'));

    // The agent's ×, on one row.
    const one = await patch({ reportId, hideRows: { ids: [ids[0]], hidden: true } });
    assert.equal(one.status, 200);
    assert.deepEqual(((await one.json()) as { hiddenRows: string[] }).hiddenRows, [ids[0]]);
    assert.deepEqual((await load(reportId)).hiddenRows, [ids[0]]);
    assert.equal((await comps(reportId))!.comps.filter((c) => c.unsortable).length, unsortable.length - 1);

    // A state save (the browser's autosave) keeps the list, whatever it sends.
    assert.equal((await patch({ reportId, state: { intake: { address: entry('61 Eastern Parkway, Brooklyn, NY'), unit: entry('5G') }, hiddenRows: [] } })).status, 200);
    assert.deepEqual((await load(reportId)).hiddenRows, [ids[0]]);
    assert.equal((await load(reportId)).state.hiddenRows, undefined, 'it reaches the browser on its own, not in the state it saves back');

    // Remove all that can't be sorted, then Undo.
    assert.equal((await patch({ reportId, hideRows: { ids, hidden: true } })).status, 200);
    assert.equal((await comps(reportId))!.comps.filter((c) => c.unsortable).length, 0);
    assert.equal((await patch({ reportId, hideRows: { ids, hidden: false } })).status, 200);
    assert.deepEqual((await load(reportId)).hiddenRows, []);
    assert.equal((await comps(reportId))!.comps.filter((c) => c.unsortable).length, unsortable.length);

    // A bad list is refused.
    assert.equal((await patch({ reportId, hideRows: { ids: [42], hidden: true } })).status, 400);
    assert.equal((await patch({ reportId, hideRows: { ids } })).status, 400);
  });

  test('NS-3: Hubert takes a row that can’t be sorted out of the list, and only that', async () => {
    const reportId = await createReport('61 Eastern Parkway, #5G (Hubert)');
    await importCsv(reportId, NOBLE_CSV, 'noble.csv');
    const n = await comps(reportId);
    const row = n!.comps.find((c) => c.unsortable && c.record.identity.address.street && c.record.identity.unit.raw);
    if (!row) return; // Dispatch 28's parser sorts them all
    const name = `${row.record.identity.address.street} ${row.record.identity.unit.raw}`;
    const asAgent = { kind: 'user' as const, email: ana.email, role: 'agent' as const };
    const tier = await withActor(pool as unknown as PoolLike, asAgent, (tx) => editCompForAgent(tx, ana, reportId, { comp: name, changes: { tier: 'primary' } }));
    assert.equal(tier.ok, false);
    const out = await withActor(pool as unknown as PoolLike, asAgent, (tx) => editCompForAgent(tx, ana, reportId, { comp: name, changes: { removed: true } }));
    assert.equal(out.ok, true, out.ok ? '' : out.error);
    assert.deepEqual((await load(reportId)).hiddenRows, [hideableRow(row)]);
    assert.ok(!(await comps(reportId))!.comps.some((c) => c.id === row.id && c.importId === row.importId));
  });
});
