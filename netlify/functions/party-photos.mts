// /api/party-photos — Party photos: event albums, who's in each photo, and the downloads.
// The logic and its tests are in tools-src/party-photos/.
import { getStore } from '@netlify/blobs';
import { handlePhotos, PHOTOS_STORE, type PhotoBlobs } from '../../tools-src/party-photos/api.ts';
import { productionAgentRoster, productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default (req: Request) =>
  handlePhotos(req, {
    user: (r) => requireUser(r, productionAuthDeps(r)),
    // Strong: a photo's parts are checked the moment the last one lands, and a tag reads straight back.
    store: getStore({ name: PHOTOS_STORE, consistency: 'strong' }) as unknown as PhotoBlobs,
    roster: productionAgentRoster(),
    now: () => Date.now(),
  });

export const config = { path: '/api/party-photos' };
