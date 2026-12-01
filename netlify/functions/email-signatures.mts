// /api/email-signatures — the Email signature tool's roster and signature photos.
// The logic and its tests are in tools-src/email-signatures/.
import { handleSignatures } from '../../tools-src/email-signatures/api.ts';
import { productionAgentRoster, productionAuthDeps, productionEmailPhotoStore } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  handleSignatures(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    roster: productionAgentRoster(),
    photos: productionEmailPhotoStore(),
    now: () => Date.now(),
  });

export const config = { path: '/api/email-signatures' };
