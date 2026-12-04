# One record per agent (Dec 1, 2026)

Kimani: agent info should live in one place on our side, in its totality in the agent CMS, and every Studio tool
shows the slice it needs. FileMaker (David's InCasa) is where the team already enters agent info, including
StreetEasy and Google logins, so it becomes the source; we keep a synced copy instead of updating each tool by hand.

## Where agent info lives today

| Where | What |
|---|---|
| Agent CMS (`cb-agents` Blobs, `agent-store`) | site record (draft and live), identity and contact, the photo side (`pic`, `placements`) |
| Lead service (Railway, `/data/agents.json`) | StreetEasy alias and login, own password (never leaves Railway), rejected flag, `passwordSetAt` |
| Comp report (Netlify Database) | who signs in (any @casa-blanca.com account, plus the allowlist), roles, the agent card |
| Property signs, profile-pic roster | their own rosters |

## The plan

1. **Field map** ([`filemaker-fields.md`](filemaker-fields.md): essentials = header, General, User prefs; the rest dormant) from Kimani's FileMaker screenshots → the `Agents_API` layout David is asked for.
2. **(Done, this PR) One view across the sources.** `/.netlify/functions/agent-info` joins the CMS records, the lead
   service's agent list (flags only) and Studio access; the CMS has **All agent info** (`#/info`) and an **Agent
   info** panel on each agent's page. Read-only. Joined by Casa email (`x@email.casa-blanca.com` and
   `x@casa-blanca.com` are the same person), then by name when exactly one record matches. The join is
   `tools-src/agent-info/join.ts` (tested).
3. **FileMaker sync** into the CMS record's `profile` and `routing` (owned by FileMaker, read-only in the CMS), keyed
   by FileMaker's `a__Serial`: pull changes every few minutes through the Data API (the lead service's whitelisted
   IPs), a full refresh nightly. Runs beside today's data first and reports disagreements.
4. **Tools read the record**: the lead service first (its logins from FileMaker), then the comp report, property
   signs and profile pics.

## Logins

- **StreetEasy passwords**: the lead service needs them on every lead, so it keeps a synced copy, encrypted, on
  Railway. The CMS only ever shows whether one is set, whether StreetEasy rejected it, and when it changed.
- **Google passwords**: fetched from FileMaker at the moment a tool needs one, never stored by us (Kimani, Dec 1:
  sync for completeness, or pull on demand).
- Before any login field reaches the CMS's own store, its access gets tightened (today it is one shared token; see
  `security-model.md`).
