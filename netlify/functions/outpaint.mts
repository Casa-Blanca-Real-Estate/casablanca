// /.netlify/functions/outpaint — generative torso fill for the Profile Pic Generator
// (Dispatch 01 phase 5, ported onto the current page in Dec 2026). The provider adapters
// are in tools-src/outpaint/outpaint.mjs. A provider key here spends money per call, so
// only the Studio team gets through: the page sends its Studio sign-in in X-Studio-Token,
// as every Studio page does (assets/studio-auth.js).
// @ts-ignore — plain JS module, no types
import { handleOutpaint } from '../../tools-src/outpaint/outpaint.mjs';
import { preflight } from './_lib.mjs';
import { isStudioTeam } from '../../tools-src/comp-report/server/access.ts';
import { HttpError, respond } from '../../tools-src/comp-report/server/http.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';

export default (req: Request) => {
  if (req.method === 'OPTIONS') return preflight();
  return respond(async () => {
    const user = await requireUser(req, productionAuthDeps(req));
    if (user.guest || user.test || !isStudioTeam(user, user.team)) {
      throw new HttpError(403, 'not_team', 'Only the Studio team can use the generative fill.');
    }
    return handleOutpaint(req);
  });
};
