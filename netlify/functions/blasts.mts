// /api/blasts — the Blast Builder (docs/blasts/README.md). The logic and its tests are in tools-src/blasts/.
// Env: MAILCHIMP_API_KEY (+ MAILCHIMP_SERVER_PREFIX, or the key's own -usXX), ANTHROPIC_API_KEY,
//      BLAST_NOTIFY_WEBHOOK (optional: a Make webhook that emails Kimani; without it, notices stay on the page).
import Anthropic from '@comp-report/anthropic-sdk';
import { getStore } from '@netlify/blobs';
import { handleBlasts, recordNotice, BlastError, BLASTS_STORE, type BlastBlobs, type Notice } from '../../tools-src/blasts/api.ts';
import { mailchimpClient, mailchimpConfig } from '../../tools-src/blasts/mailchimp.ts';
import type { CopyModel } from '../../tools-src/blasts/copy.ts';
import { agentCard } from '../../tools-src/comp-report/server/agent-card.ts';
import { productionAgentRoster, productionAuthDeps, productionEmailPhotoStore } from '../../tools-src/comp-report/server/deps.ts';
import { requireUser } from '../../tools-src/comp-report/server/session.ts';
import { readRoster } from '../../tools-src/property-signs/api.ts';
import { TOOLS_STORE, toolLevel, userMayReach, type ToolBlobs } from '../../tools-src/comp-report/server/api/studio-tools.ts';

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const SITE = process.env.URL || 'https://casa-blanca-creative-studio.netlify.app';

export default (req: Request) => {
  const store = getStore({ name: BLASTS_STORE, consistency: 'strong' }) as unknown as BlastBlobs;
  const mc = mailchimpConfig(process.env);
  const roster = productionAgentRoster();
  return handleBlasts(req, {
    // Held to the Access panel's level for "Email blasts" (admins only until an admin opens it).
    user: async (r) => {
      const u = await requireUser(r, productionAuthDeps(r));
      const level = await toolLevel(getStore({ name: TOOLS_STORE, consistency: 'strong' }) as unknown as ToolBlobs, 'blasts');
      if (!userMayReach(u, level)) throw new BlastError(403, 'not_open', 'Email blasts aren’t open to you yet.');
      return u;
    },
    store,
    now: () => Date.now(),
    mailchimp: mc ? mailchimpClient(mc) : null,
    model: () => {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error('no key');
      return new Anthropic({ apiKey, maxRetries: 1 }) as unknown as CopyModel;
    },
    agentCard: async (email) => {
      const card = await agentCard(roster, productionEmailPhotoStore(), email);
      if (!card || !card.email) return null;
      return {
        name: card.name ?? '', title: card.title ?? '', email: card.email.toLowerCase(), phone: card.phone ?? '',
        photo: card.photo ? SITE + card.photo : '',
      };
    },
    roster: async () => (await readRoster(roster, Date.now())).map((a) => ({ name: a.name, email: a.email })),
    notify: async (n: Notice) => {
      const hook = process.env.BLAST_NOTIFY_WEBHOOK;
      let sent = false;
      if (hook) {
        const settings = JSON.parse((await store.get('settings', { type: 'text' })) || '{}') as { notifyTo?: string[] };
        const res = await fetch(hook, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: (settings.notifyTo ?? ['creative@casa-blanca.com']).join(','), subject: n.subject, text: n.text + (n.link ? `\n\n${n.link}` : ''),
            html: `<p>${esc(n.text).replace(/\n/g, '<br>')}</p>` + (n.link ? `<p><a href="${esc(n.link)}">Open it in the Studio</a></p>` : ''),
          }),
        }).catch(() => null);
        sent = Boolean(res?.ok);
      }
      await recordNotice(store, n, new Date().toISOString(), sent);
    },
    siteUrl: SITE,
  });
};

export const config = { path: '/api/blasts' };
