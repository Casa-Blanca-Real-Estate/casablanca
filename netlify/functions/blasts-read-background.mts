// The Blast Builder's StreetEasy read, in the background (a read takes up to a minute or two).
// The page posts { url, job } here and polls GET /api/blasts?read=<job>. Env: FIRECRAWL_API_KEY.
import { getStore } from '@netlify/blobs';
import { BLASTS_STORE } from '../../tools-src/blasts/api.ts';
import { readListing, ReadError } from '../../tools-src/blasts/read.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';

export default async (req: Request) => {
  const store = getStore({ name: BLASTS_STORE, consistency: 'strong' });
  const b = (await req.json().catch(() => ({}))) as { url?: string; job?: string };
  const job = String(b.job ?? '');
  if (!/^[a-z0-9]{8,40}$/.test(job)) return;
  let owner = '';
  try {
    owner = (await requireUser(req, productionAuthDeps(req))).email.toLowerCase();
  } catch {
    return;
  }
  const put = (v: Record<string, unknown>) => store.set(`read/${job}`, JSON.stringify({ owner, ...v }));
  await put({ status: 'running' });
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) return void (await put({ status: 'error', message: "The StreetEasy reader isn't set up here (FIRECRAWL_API_KEY)." }));
  try {
    await put({ status: 'done', listing: await readListing(String(b.url ?? '').trim(), key) });
  } catch (e) {
    await put({ status: 'error', code: e instanceof ReadError ? e.code : 'failed', message: e instanceof ReadError ? e.message : 'The read failed. Try again, or fill it in by hand.' });
  }
};
