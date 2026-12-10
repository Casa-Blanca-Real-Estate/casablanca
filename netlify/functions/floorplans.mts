// GET /api/floorplans?id=<id>: a floor-plan redraw's state (running, done with its trace, or an
// error), for whoever started it. See tools-src/floorplans/redraw.ts.
import { getStore } from '@netlify/blobs';
import { handleStatus, PLANS_STORE, type PlanDeps } from '../../tools-src/floorplans/redraw.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  handleStatus(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    store: getStore({ name: PLANS_STORE, consistency: 'strong' }) as unknown as PlanDeps['store'],
    trace: () => Promise.reject(new Error('not here')),
    now: () => Date.now(),
  });

export const config = { path: '/api/floorplans' };
