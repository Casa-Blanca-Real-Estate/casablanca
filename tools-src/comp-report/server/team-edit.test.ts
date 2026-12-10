// The team-only gate on Brand Assets' and the dashboard's edits (api/team-edit.ts).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { accessConfig } from './access.ts';
import { teamEditRefusal } from './api/team-edit.ts';
import type { IdentityUser } from './identity.ts';
import type { AuthDeps } from './session.ts';

const users: Record<string, Partial<IdentityUser>> = {
  'token-admin-00000': { email: 'kimani@casa-blanca.com' },
  'token-team-000000': { email: 'creative@email.casa-blanca.com' },
  'token-agent-00000': { email: 'ana@casa-blanca.com' },
};

const deps: AuthDeps = {
  verifier: {
    async verify(token: string) {
      const u = users[token];
      return u ? { id: 'id-' + token, email: 'x@x.com', confirmed: true, provider: 'google', name: null, ...u } as IdentityUser : null;
    },
    emailConfirmationRequired: async () => true,
  },
  access: accessConfig({ CR_ADMIN_EMAILS: 'kimani@casa-blanca.com', CR_ALLOWED_DOMAINS: 'email.casa-blanca.com' }),
  pool: null,
  env: {},
};

const CORS = { 'Access-Control-Allow-Origin': '*' };
const gate = (token?: string) =>
  teamEditRefusal(new Request('https://site/.netlify/functions/brand', { method: 'POST', headers: token ? { 'x-studio-token': token } : {} }), deps, CORS);

describe('the team-only edit gate', () => {
  test('an admin and the built-in team list pass', async () => {
    assert.equal(await gate('token-admin-00000'), null);
    assert.equal(await gate('token-team-000000'), null);
  });

  test('a signed-in agent is refused with 403, readable across origins', async () => {
    const res = await gate('token-agent-00000');
    assert.equal(res?.status, 403);
    assert.equal((await res!.json()).error, 'not_team');
    assert.equal(res!.headers.get('access-control-allow-origin'), '*');
  });

  test('signed out, or an unknown token, is refused with 401', async () => {
    assert.equal((await gate())?.status, 401);
    assert.equal((await gate('token-nobody-0000'))?.status, 401);
  });
});
