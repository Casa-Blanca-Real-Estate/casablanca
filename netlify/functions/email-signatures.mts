// /api/email-signatures — the Email signature tool's roster and signature photos.
// The logic and its tests are in tools-src/email-signatures/.
import { getStore } from '@netlify/blobs';
import { handleSignatures, SAVED_STORE, type SavedBlobs } from '../../tools-src/email-signatures/api.ts';
import { productionAgentRoster, productionAuthDeps, productionEmailPhotoStore } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  handleSignatures(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    // The roster, and the one write this tool makes to it: a saved signature's changed details, into the draft.
    roster: {
      ...productionAgentRoster(),
      edit: async (slug, change) => {
        const store = getStore({ name: 'cb-agents', consistency: 'strong' });
        const rec = await store.get(slug, { type: 'json' });
        if (rec && typeof rec === 'object' && !Array.isArray(rec) && change(rec)) await store.set(slug, JSON.stringify(rec));
      },
    },
    photos: productionEmailPhotoStore(),
    // Strong: a signature saved a moment ago reads straight back.
    saved: getStore({ name: SAVED_STORE, consistency: 'strong' }) as unknown as SavedBlobs,
    now: () => Date.now(),
  });

export const config = { path: '/api/email-signatures' };
