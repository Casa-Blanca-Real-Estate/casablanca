// POST /.netlify/functions/floorplan-redraw-background: the Show Sheet's floor-plan redraw, in the
// background (Netlify answers 202 at once; a trace can take a minute or more). The logic and its
// tests are in tools-src/floorplans/.
import { getStore } from '@netlify/blobs';
import { PLANS_STORE, productionTrace, runRedraw, type PlanDeps } from '../../tools-src/floorplans/redraw.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  runRedraw(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    store: getStore({ name: PLANS_STORE, consistency: 'strong' }) as unknown as PlanDeps['store'],
    trace: productionTrace(process.env.ANTHROPIC_API_KEY),
    now: () => Date.now(),
  });
