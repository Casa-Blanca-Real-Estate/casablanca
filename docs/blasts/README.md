# The Blast Builder: Mailchimp blasts from the Studio

Built 2026-12-17 from Kimani's brief (`brief.md`, here). Listing blasts (Listed, Lux, Open House, Price Drop,
Off-Market), ISO blasts, and custom requests, straight to Mailchimp through its API. The ISO flow replaces Google
Form → Sheet → Make (scenario 4262675); **both run side by side** until the Studio version has proven itself, then
the Make scenario is turned off (brief §10).

## Where it lives

| What | Where |
|---|---|
| The page | `tools/blasts/index.html` (single file). Dashboard: Instagram & content tab, "Email blasts", team-only (Beta) until the Access panel opens it |
| The renderer | `assets/blast-render.mjs`: record → email HTML, the checks, the naming, send times. **The page's preview and the server's campaign HTML both come from it** |
| The API | `netlify/functions/blasts.mts` → `tools-src/blasts/api.ts` (tests: `npm run test:blasts`) |
| Mailchimp | `tools-src/blasts/mailchimp.ts`: the calls of brief §9, nothing more |
| Claude | `tools-src/blasts/copy.ts`: property copy (Sonnet 5.5); ISO write-up (Haiku 5.5), its prompts ported from the Make scenario |
| StreetEasy read | `netlify/functions/blasts-read-background.mts` → `tools-src/blasts/read.ts` (Firecrawl, one retry on a wall) |
| The records | Blobs store `cb-blasts`: `b/<id>` each blast, `index`, `settings`, `agent/<email>` (saved phone, sender status), `notices`, `read/<job>`, `domains` |

## Environment

- `MAILCHIMP_API_KEY`: the whole key, `<hash>-us12`. `MAILCHIMP_SERVER_PREFIX` (e.g. `us12`) is optional: without it,
  the key's own suffix is used. Both are set in Netlify (Kimani, 2026-12-17).
- `ANTHROPIC_API_KEY`, `FIRECRAWL_API_KEY`: already there.
- `BLAST_NOTIFY_WEBHOOK` (optional): a Make webhook that emails the notice (`{to, subject, text, html}`) from
  creative@. Without it, every notice still lands under Notices on the page (admins). The Make side is one webhook →
  Gmail "Send an email" with the "Creative Google Restricted" connection, the same as Claim Deals' digest.

## How a blast moves

1. **Draft** (saved in the Studio only). The page fills Agent 1 from the roster (name, title, phone, headshot); a phone
   typed in is remembered. "Fill from StreetEasy" reads the listing; the agent picks the hero and the extras (click
   cycles hero → extra → out) and ticks the virtually staged ones. "Write it with Claude" fills subject, preview,
   headline and the short description.
2. **"Make the draft and send me a test"**: the checks (`checkBlast`), then the campaign is created in Mailchimp, the
   HTML put on it, and a test sent to the agents and whoever pressed it. Status *Draft in Mailchimp*.
3. **Schedule…**: the confirmation (final preview, recipients, From, send time; default next weekday 9:45 New York, on
   Mailchimp's quarter hours). Non-admins need a test of the current version first (setting `requireTest`). Kimani gets
   an FYI.
4. **Edits** push to the *same* campaign. A scheduled one is unscheduled, pushed, tested and scheduled again, as one
   "Save changes". **Cancel** deletes the Mailchimp campaign. A sent or cancelled blast can be copied into a new one.
5. Status *Sent* is read back from Mailchimp once the send time has passed.

Custom requests are saved like any blast and email Kimani (status *Sent to Kimani*).

## Audience (brief §7)

- Agents can't choose it, and **nothing goes to the whole list**: `assertSegmented` refuses recipients without a
  segment, in every create and update.
- Defaults (from the live ISO scenario): list `b38d4e378f` ("Casa Blanca"), segment `12459822` ("Internal AND External
  Agents", ~418) for every kind. Premium agents are added for Lux and at or above the threshold ($2M default) **once
  their segment id is set** in Settings; until then nobody is added. Two segments, or an admin's exclusions or
  additions, become a static segment named `Studio blast <id>` with exactly those people.
- Admins (comp report admins: `CR_ADMIN_EMAILS` or the Access panel) see an Audience card on each blast (another
  segment, leave people out, add people) and a Settings card (ids, threshold, folders, notify list, fallback sender,
  send time). Every override goes in the blast's history.

## Sender (brief §8)

From name `<Agent> - Casa Blanca` (as the Make scenario does), From/Reply-to the agent's @casa-blanca.com address.
Mailchimp's API has one address for both, `reply_to`. The page checks `GET /verified-domains` (kept a day): if the
agent's domain is verified it sends as the agent; if not, or if the send checklist complains about the sender, it
falls back to `fallbackReplyTo` (creative@casa-blanca.com) with the agent's name, marks the agent
`needs verification` and tells Kimani. Address-level verification can't be started through the API (only domains), so
that stays a notice.

## The design

A first pass in the house palette: the wordmark, a type tag, headline, address, specs (old price struck on a price
drop), StreetEasy button, hero, open house box, the description, photo pairs, "Some photos virtually staged", a second
button, Contact (`mailto:` to one or both agents), agent cards with headshots, social icons, the "Unlock your future as
a Casa agent" banner, the footer with the merge tags. The ISO body keeps the Make template's purple block (#beacf2) and
label style. Every block hides when empty (the chips over the preview show which are in).

To match past campaigns exactly, pull one as an admin: `GET /api/blasts?reference=<search words>` lists campaigns,
`?reference=<campaign id>` returns its HTML. Compare side by side and adjust `BLOCKS` in the renderer.

## Open questions (brief §14; built with defaults meanwhile)

1. The Premium price threshold: $2M default, a setting.
2. The Premium segment id: not set, so Premium isn't added yet. Internal + External = 12459822 (from the ISO scenario);
   ISO uses it too.
3. Whether a non-admin may schedule without a test: no by default (`requireTest`), a setting.

## Not yet

- The Instagram post from the same record, and resend to non-openers (brief §13).
- Detecting StreetEasy's "Virtually Staged" watermark in the photo itself: the page ticks every photo when the listing
  mentions virtual staging, and the agent unticks.
- Turning off Make's ISO scenario: after the Studio's ISO blasts have gone out reliably for a while.
