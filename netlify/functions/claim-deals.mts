// /api/claim-deals — StreetEasy deals waiting to be claimed, and their history (docs/claim-deals/README.md).
// The logic and its tests are in tools-src/claim-deals/.
import { getStore } from '@netlify/blobs';
import { CLAIMS_STORE, handleClaims, type ClaimBlobs } from '../../tools-src/claim-deals/api.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  handleClaims(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    // Strong: a deal marked a moment ago reads straight back.
    store: getStore({ name: CLAIMS_STORE, consistency: 'strong' }) as unknown as ClaimBlobs,
    now: () => Date.now(),
    secret: process.env.CLAIM_DEALS_SECRET,
    serviceSecret: process.env.SE_AUTOMATION_SECRET,
    siteUrl: process.env.URL,
  });

export const config = { path: '/api/claim-deals' };
