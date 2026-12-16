# The agent CMS — Dispatch 03, Slice 4

Where agent site content gets created, AI-assisted, reviewed and published, so that changing an
agent's page doesn't mean hand-editing JSON.

| | |
|---|---|
| **The tool** | [`tools/agent-cms/index.html`](../../tools/agent-cms/index.html) — single file, no build step |
| **The store** | [`netlify/functions/agent-store.mjs`](../../netlify/functions/agent-store.mjs) |
| **AI autofill** | [`netlify/functions/agent-copy.mjs`](../../netlify/functions/agent-copy.mjs) — Haiku, four fixed tasks |
| **Brief** | [`docs/dispatch/03-agent-cms.md`](../dispatch/03-agent-cms.md) |
| **All agent info** | [`agent-record.md`](agent-record.md) — one record per agent: the plan, and the read-only view across the CMS, the lead service and Studio access (`netlify/functions/agent-info.mts`, Dec 1) |
| **Verification** | [`tools/agent-cms/verify.spec.mjs`](../../tools/agent-cms/verify.spec.mjs) — 68 browser checks; adds no dependency |

**Two decisions this slice deliberately did not make quietly:**

- **[`storage-decision.md`](storage-decision.md)** — Netlify Blobs vs. git as the source of truth,
  with the tradeoffs on history, review-before-publish, auth surface and rollback. Built on Blobs
  behind a four-function seam; Casanova and Kimani pick. Also carries the esbuild /
  `@netlify/blobs` contradiction — **resolved 2026-09-28 (D-15):** the rule was wrong and the
  `agent-store` override it produced was removed; see `../comp-report/cr1-esbuild-blobs.md`.
- **[`security-model.md`](security-model.md)** — what the shared-secret write gate covers and
  what it does not, plus a pre-existing finding: `claude.mjs` is an unauthenticated open proxy to
  the Anthropic API.

---

## How it works, in one pass

**Two views.** A **roster** — every agent, status, custom domain, last edited, and the Suspend
action that takes a site down. And a **scoped agent view** whose sections are the public site's
own sections in the site's own order (Hero → About → Team → Deals → Client stories → Drop me a
note → Buyer's guide → Search listing → Delivery), each labelled with the page it appears on, so
editing a field feels like editing the page.

**Draft → preview → live.** Each record holds a `draft` the CMS edits and a `live` snapshot the
build renders. Editing a live agent changes nothing public until Publish. Publishing copies draft
over live, flips `status`, and POSTs the Netlify build hook — and says plainly when no hook is
configured rather than implying a build that never ran. Suspending flips `status` and keeps
`live`, so restoring republishes the same page instead of an empty one.

**Preview links.** Each agent carries a random, rotatable `previewToken`. A link
(`#/preview/<slug>?t=…`) reads that one agent's draft, read-only, with no CMS token — safe to
send the agent. The token rides in the URL fragment, which browsers never send to a server.

**AI is always a draft.** Four tasks (bio from notes or a transcript, SEO title and description,
specialties from the bio, testimonial cleanup). Generated fields are badged **AI draft** until a
human edits them or marks them reviewed, then **AI · edited**. Publishing with unreviewed drafts
warns and names them. The prompts refuse to invent credentials, sales figures, licence numbers or
biography, and return a list of what they left out, which the UI shows under the field.

**The photo side (Dispatch 12).** A record can also carry `pic` and `placements`: the
profile-pic roster's, written by `netlify/functions/agent-pics.mts` with its own token,
`CB_PICS_TOKEN`. They sit beside `draft` and `live`, never inside them, so Publish can't carry
them to a site and the preview link never shows them (`tools-src/agent-pics/boundary.test.ts`
proves both). Every write in `agent-store` edits the record it read and keeps keys it doesn't
know, so a CMS save keeps the photo side. Keep it that way. Deleting an agent here deletes
their photo side too.

**The CMS shows the photos.** An agent's page has a **Photos** panel under Hero: the set saved
from the generator, when it was generated, how many placements are done, and a download per photo.
The roster shows the round clean photo where there's no hero photo URL. The bytes come through
`agent-pics`, which lets the CMS token read a stored file and nothing else. Photos never go on the
site by themselves: the page still shows the hero photo URL. And the generator's **Save to the
roster** can add a new agent (a draft, name and title only) when the person isn't in the store
yet; the CMS fills in the rest when it opens them.
**Saved aliases (Dec 16).** Every name an agent goes by is kept on their record as `aliases`, each with its source
(`CMS`, `former name`, `StreetEasy`, `lead service`, `FileMaker`, `nickname`, `by hand`) and when it was saved. Like the
photo side, it sits beside `draft` and `live`, so Publish and the preview link never carry it, and `agents/build.js`
refuses it in site data. `agent-info` saves whatever names its join finds that the record doesn't have yet, so each name
is saved once instead of being worked out on every load; names from a last-name-only match wait for a person. A name with
a nickname in brackets ("Qun (Annika) Yan", FileMaker's style) is also saved as "Qun Yan" and "Annika Yan". The agent's
Agent info section lists every name with its source and takes names by hand. Code: `tools-src/agent-info/aliases.ts`.
FileMaker names come in when its sync exists (step 3).

**Empty stays empty.** A blank stat is `null`, never `0` — "0 years in NYC" is a false claim about
a real person, and both the store and the form are written to make it impossible.

---

## Running it

```
CB_CMS_TOKEN=$(openssl rand -hex 32)   # required; without it both functions 503
NETLIFY_BUILD_HOOK=https://api.netlify.com/build_hooks/…   # optional
ANTHROPIC_API_KEY=…                    # required for autofill
```

Signed in to the Studio as the team (a comp report admin, or the old team list), the CMS gets the
token from `/api/studio/keys` and never asks. Otherwise it prompts once and the browser remembers it
(`localStorage`), in every tab, until the studio's sign-out. `security-model.md` §2 has the trade.

**Faces.** The roster import of 2026-11-05 recorded who has a photo and which placements are done, but
copied no files into the store: the photos are the studio's headshot library (`assets/agents/`). The
CMS shows that library photo wherever an agent has no hero photo URL and no set saved from the
generator (matched by slug, or by a former name's first-name-last-initial).
The functions only run on Netlify — opening the file locally gets an honest "backend
unreachable", not a hang.

To exercise the tool without a backend (a real browser against an in-memory stand-in for
`agent-store`), with a `playwright` available on the machine:

```
npx http-server -p 8099 -s .          # from the repo root
node tools/agent-cms/verify.spec.mjs
```

It is deliberately outside `package.json` — Netlify installs from that file, so a dev
dependency there would ship to production.

## Known limits

- **Schema ownership is Dispatch 02's.** 02 had not landed when this was built, so the field list
  is its draft (02 §1 + `agent-site-template.md` §1), mirrored in both the tool and the store.
  Reconcile all three against `agents/SCHEMA.md` when 02 ships.
- **The build side is 02's too.** This writes records; making `build.js` read them (and honour
  `status`) is that slice. The contract is in `storage-decision.md` §4.
- **`build.js` does not HTML-escape yet.** The store strips `<`/`>` from text and rejects
  non-`http`/`mailto`/`tel` URLs as a second line of defence, but **do not enable publishing
  against an unescaped build** — see `security-model.md` §5.
- **The preview is a content preview**, not the finished design. The visual port off Wix is
  Slices 2–3; the preview banner says so rather than implying otherwise.
- **One editor.** No per-agent auth, no audit trail. Slice 6.
