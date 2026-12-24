// /api/seamless-carousel — the Seamless carousel maker: a person's saved layout, and Claude's pick.
// The logic and its tests are in tools-src/seamless-carousel/. Env: ANTHROPIC_API_KEY (for the pick).
//
// The pick's settings, checked against the claude-api skill on 2026-12-24: claude-opus-5-5 as the
// comp report's calls use (the zero-retention setup; Opus 5.6 needs 30-day retention), adaptive
// thinking at low effort (choosing photos from contact sheets, not a hard problem), structured
// output held to PICK_SCHEMA, server-side fallbacks, the stop reason checked before the text is read.
import Anthropic from '@comp-report/anthropic-sdk';
import { getStore } from '@netlify/blobs';
import { handleCarousel, CAROUSEL_STORE, PICK_SCHEMA, type CarouselBlobs, type PickModel } from '../../tools-src/seamless-carousel/api.ts';
import { productionAuthDeps } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';
import { HttpError } from '../../tools-src/comp-report/server/http.ts';
import { TOOLS_STORE, toolLevel, userMayReach, type ToolBlobs } from '../../tools-src/comp-report/server/api/studio-tools.ts';

function claudePick(apiKey: string): PickModel {
  const client = new Anthropic({ apiKey, maxRetries: 1 });
  return async ({ sheets, prompt }) => {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: PICK_SCHEMA as unknown as Record<string, unknown> } },
      messages: [{
        role: 'user',
        content: [
          ...sheets.map((data) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data } })),
          { type: 'text' as const, text: prompt },
        ],
      }],
    }, { timeout: 50_000 });
    if (res.stop_reason !== 'end_turn') return null;
    for (const block of res.content) if (block.type === 'text') return block.text;
    return null;
  };
}

export default (req: Request) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  return handleCarousel(req, {
    // Held to the Access panel's level for "Seamless carousel".
    user: async (r) => {
      const u = await requireUser(r, productionAuthDeps(r));
      const level = await toolLevel(getStore({ name: TOOLS_STORE, consistency: 'strong' }) as unknown as ToolBlobs, 'seamless');
      if (!userMayReach(u, level)) throw new HttpError(403, 'not_open', 'The Seamless carousel maker isn’t open to you yet.');
      return u;
    },
    store: getStore({ name: CAROUSEL_STORE, consistency: 'strong' }) as unknown as CarouselBlobs,
    pick: apiKey ? claudePick(apiKey) : null,
    now: () => Date.now(),
  });
};

export const config = { path: '/api/seamless-carousel' };
