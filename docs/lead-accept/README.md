# Lead auto-accept — StreetEasy referral leads

Built 2026-11-03 → 11-10 with Kimani in a Claude session (https://claude.ai/code/session_01UYdn92KnUfkzoUGCHzGwes),
for Derek, who had been accepting every referral lead by hand. The service code is its own repo,
**`Casa-Blanca-Real-Estate/se-autoaccept`** (README there). This repo holds only the Studio's admin page.

## The problem

StreetEasy sends referral leads to each referral agent's `@email.casa-blanca.com` alias, which lands in
the shared inbox **blancacasa1002@gmail.com**. The agent has to click **Respond Now** in StreetEasy's
Agent Tools within about 30 minutes (leads after ~6 PM get until 9:30 AM), or the lead goes to another
agent. The referral agents aren't active; Casa handles these internally. StreetEasy only allows one
login per browser, every agent has their own account, and logging in sends a verification code.

## How it works

1. **Forwarding.** A Gmail filter in blancacasa1002 (`from:streeteasy.com` → forward) sends lead emails
   and sign-in code emails to the Make mailhook `4e9gic2s9bd2ilinxs0rplu7htjgavtd@hook.us2.make.com`.
   It doesn't mark anything read. blancacasa1002's separate "forward all mail" setting (to another
   inbox) is unrelated.
2. **Make → Railway.** Scenario *StreetEasy Referral Lead → Auto-Accept* (id 6887314) posts each email
   to `https://casablanca-production-e067.up.railway.app/lead` with the `x-casa-secret` header. Since
   2026-11-12 that header comes from the Make key **"Casa lead service (x-casa-secret)"** (key id 247869, type
   `http:ActionSendDataAPIKeyAuth`) instead of a plain-text header typed into the HTTP module, so the value no
   longer shows in the scenario's blueprint. Changing `CASA_SECRET` in Railway means updating that key in Make
   (Keys, in team 1942598) too.
3. **The service** (Node + Playwright, Docker on Railway, disk at `/data`):
   - sorts the email: a lead ("…to respond to an Inquiry from <ADDRESS>"), a sign-in code
     ("Your authentication code"), or ignored;
   - finds the agent by the alias it was sent to (or StreetEasy's "This email was sent to" footer) and
     adds new agents automatically;
   - reads the deadline from the subject and skips expired leads;
   - opens the lead link with the agent's saved session (one cookie file per agent, so any number of
     agents share one browser without logging each other out);
   - if signed out: sign-up page → **Log in** → email → shared password (a rejected password is remembered
     per agent and never retried; it falls back to "send a one-time code") → StreetEasy's SMS verification
     → **Try Another Method → Email** → code read from the forwarded email → "Remember this device for 30 days";
   - on **Agent Tools → Experts → Connections**, finds the lead's card by building number + unit, clicks
     **Respond Now**, clicks **Send** in the pre-filled message pop-up, reloads and checks the card no
     longer offers a response;
   - logs the run to `/data/runs.jsonl` with screenshots of every step (`/data/captures`, kept 14 days).
4. **Alerts.** The service posts to the Make webhook of *StreetEasy Lead Alerts → Email* (id 6889011),
   which sends from creative@casa-blanca.com:
   - needs a person → **d.prestly@casa-blanca.com** (Derek), cc casacalliste: subject
     `ACTION NEEDED by <time> (<n> min left): respond to lead for <agent> — <address>`, with the link,
     the agent account and a screenshot;
   - done, or a new agent added → casacalliste only.

Observe mode (switch on the Studio page) does everything except click Respond Now, and treats every lead
as needing a person.

## Variables

| Where | Name | What |
|---|---|---|
| Railway | `CASA_SECRET` | Shared key; Make sends it, the Studio's function sends it |
| Railway | `SE_SHARED_PASSWORD` | The referral agents' StreetEasy password |
| Studio page | an agent's own password | For agents whose StreetEasy password differs: *Set own password* on their card. Kept in the agent list on Railway's disk (`/data/agents.json`), never sent back to the page. The card shows when it was last set (*Password updated …*, from Nov 25; `passwordSetAt`) |
| Railway | `ALERT_WEBHOOK_URL` | The alert scenario's Make webhook |
| Railway | `PUBLIC_URL` | The service's own URL |
| Railway | `OBSERVE_MODE` | Starting value only; the Studio switch (saved in `/data/settings.json`) wins once used |
| Netlify | `SE_AUTOMATION_URL` | `https://casablanca-production-e067.up.railway.app` |
| Netlify | `SE_AUTOMATION_SECRET` | Same value as `CASA_SECRET` |
| Netlify | `MAKE_API_TOKEN` | A Make user API token for the page's Make panel (Production; Functions scope). Scopes `scenarios:read`, `scenarios:write`, `connections:read`. Zone us2, team 1942598, organization 6744294 |
| Make | key "Casa lead service (x-casa-secret)" | Id 247869. Same value as `CASA_SECRET`; the Auto-Accept scenario's HTTP module sends it |

## The Studio page

`tools/lead-accept/` (team only, dashboard tab *Automations*), through `/api/lead-accept`
(`tools-src/lead-accept/api.ts`), which checks the team sign-in and holds the service's key. The page is
public static HTML like every Studio page, so it names no addresses, keys or webhooks; they're here.
Service endpoints it uses: `GET /admin/status`, `GET /admin/runs`, `GET /agents`, `GET /captures/<name>.png`,
`GET /admin/inbox`, `POST /admin/settings`.

### The layout (polish pass, Dec 1)

Designed with Kimani on the design canvas (https://claude.ai/artifact/N5kpk7FwPHukaA9A7hTbDU, direction A).
Before and after screenshots, with sample data: `screens/` beside this file. Top to bottom:

- **The masthead line** answers "is it working?" in one sentence (`renderVerdict`), from the status and Make, worst
  first: the service unreachable · Lead intake off · alerts not going out (alerts scenario off, or the Gmail
  connection lapsed) · a Make scenario invalid or unreadable · Observe mode · leads that needed a person in the last
  24 hours (amber) · everything's working. Green, amber, red or lavender dot.
- **The Live / Observe pill** at the end of that row. Hover or focus shows the full card (what the mode does, the
  switch and its confirm); a click pins it open for touch screens; Escape or a click elsewhere closes it.
- **The last 24 hours**, large: emails handled, accepted, needed a person (and how many failed), expired, repeat
  inquiries looked up. Under it one line: the last lead, the median email-to-accepted time, how many went to
  FileMaker, agents, running since, version.
- **Four tiles**: Lead intake and Lead alerts (Make; On/Off switch, last run, OK count, incomplete runs, the last
  10 runs as bars with a tooltip each, the last error), the Gmail connection (with *Reconnect in Make*, filled when
  it's needed) and Agent sign-ins (how many are ready; who needs attention).
- **Tabs**: *Runs and agents* (default; remembered per browser) · *Client messages* (a red count of those
  needing a reply) · *Settings* (alert emails, FileMaker, the Make links and the Claude session links) ·
  *How it works* (the guide). A `#run-<id>` link opens the Runs tab on that run.
- **Runs**: 25 at a time (*Show 25 more*); the newest is open in the detail, which stays in view while the list
  scrolls. Screenshots are thumbnails; each opens full size.
- **Referral agents**, under the runs: anyone who needs attention first (a rejected password; a failed or
  bot-checked run in the last three days), then by latest lead; 12 shown, *Show all*, *Find an agent*.
- **The ? in the bottom-right corner** walks through the page in seven steps. It opens by itself on a browser's
  first visit (`localStorage` `cb.leadAccept.toured`), never over a run linked from an alert. Arrow keys step,
  Escape closes. The bottom-left corner is the dev notebook's, so the ? sits on the right.

### The Make panel (Nov 12)

The *Make* section shows the two scenarios and the alerts' Gmail connection, read live from Make's API
(`https://us2.make.com/api/v2`, `Authorization: Token <MAKE_API_TOKEN>`; the code is
`tools-src/lead-accept/make.ts`, and the token never reaches the browser or a log):

- **Lead intake**, scenario 6887314, and **Lead alerts**, scenario 6889011: name, an On/Off switch, last run,
  incomplete runs (Make's `dlqCount`), last edited, an "invalid" warning, and the last 10 executions with the
  error message of up to 3 failed ones. Turning intake off asks first, since it stops lead intake entirely.
  The switch calls Make's `POST /scenarios/{id}/start` or `/stop`; the function refuses any other scenario id.
  Guests see the panel but the switches are disabled.
- **The Gmail connection** 12126157 (creative@): red, *Needs reconnecting*, when the alerts scenario is off or its
  last run failed on the connection; *Working* when its last run went through; with the last alert sent and a
  *Reconnect in Make* button to `https://us2.make.com/1942598/connections`. Make's `expire` for this connection
  is no use here: on Nov 12 it read 2027-05-12 while the sign-in lapses about weekly. Make's own check
  (`POST /connections/{id}/test`) needs `connections:write`, which the token doesn't have.
- Make endpoints used: `GET /scenarios/{id}`, `GET /scenarios/{id}/logs`, `GET /scenarios/{id}/executions/{executionId}`,
  `POST /scenarios/{id}/start|stop`, `GET /connections/{id}`. No token: the panel says to set `MAKE_API_TOKEN`
  (503). Make refusing it (401/403): "refused the API token, or it is missing a scope".
- Nothing about the scenarios' URL, fields or key can be changed from the page.

## Known upkeep and open items

- **The creative@ Make connection expires weekly** (a Workspace account without a paid seat). A scheduled
  Claude task reminds Kimani every Tuesday at 3:21 PM ET. When it lapses, Make switches the alert
  scenario off and alerts queue. Alternative under consideration: send from casacalliste via Make's
  SMTP module with a Gmail app password.
- **blancacasa1002 access, explained** (Kimani, Nov 16): the South Korea sign-ins are Marylu, the VA, and the
  Minnesota app is Derek. Marylu is on the *Needs a person* alerts, so she only steps in when a lead fails.
- **Derek's lead rules, not built yet**: skip Hannah's leads under $500K ("HANA" in the notes was Hannah), and
  leads that already have an agent attached. To settle first: does "skip" mean leave them unanswered for Hannah,
  or answer them but don't alert; and how the service tells a lead "already has an agent".
- **Team members' own sign-in codes** (Hannah, Kara) reach the shared inbox too; the service drops them and
  never uses them for its own sign-ins (se-autoaccept #8, Nov 16).
- Marking lead emails read/starred in blancacasa1002 by outcome was proposed and set aside (Kimani,
  Nov 10): the ACTION NEEDED email is Derek's signal instead.
- StreetEasy terms on automated access to agent accounts weren't reviewed.

## Alert emails, run links and the guide (Nov 12)

- **Recipients per alert type**, edited on the page under *Alert emails*: **Needs a person** (ACTION NEEDED;
  default Derek and success@casa-blanca.com), **Accepted** and **Notices** (new agent, password rejected;
  both casacalliste by default). Kept in the service's `/data/settings.json`. The Make alert scenario splits the
  comma-separated `to` the service sends; casacalliste is still cc'd on every alert so Claude sessions can read them.
- **Every alert links to its run**: `https://casa-blanca-creative-studio.netlify.app/tools/lead-accept/#run-<id>`
  (service variable `STUDIO_URL`). Opening it selects and highlights that run in the log.
- **How it works** is an editable guide (for Erez and the team): steps with a summary and collapsed
  step-by-step beats, free sections, and a link list. Stored in Netlify Blobs (`cb-lead-accept` / `guide`); the
  starting text is `tools-src/lead-accept/guide.ts`. Plain text: emails are highlighted, names in the link list
  become links wherever they appear, `**bold**`, and `- ` bullets in sections.

## Client details, FileMaker and client messages (Nov 12)

Built against the service's branch `claude/lead-client-details` (se-autoaccept); the page tolerates a service
that doesn't have these yet (no `client` on a run, no `fileMaker` in status, `/admin/inbox` a 404).

- **The client, in a run's detail.** The service reads the lead's panel and card on StreetEasy and logs
  `client` on each run (or null): name, phone (a `tel:` link), email (`mailto:`), role, status, price range,
  neighborhoods, inquiry count, property, tour request, message, received, and whether it came from the panel and
  card or the card alone. *What it read*, collapsed, shows the raw panel and card text, for tuning the reader.
  The block isn't shown when `client` is null. The run list shows the client's name. A timing line comes
  from the run's `forwardSecs`, `queueSecs`, `secs` and `totalSecs`: "Sent → here 4 s · waited 0 s · ran 17 s · total 21 s"
  (email sent → the service got it, time in the queue, the run itself, the whole thing).
- **FileMaker**, its own section under *Alert emails*: **Email each lead to FileMaker**, an On/Off switch and the
  address (`POST {fileMaker: {emailOn?, emailTo?}}` → the service's `POST /admin/settings`, kept in
  `/data/settings.json`). **Off by default.** On, the service sends one email per lead to that inbox with the
  client's details as `Field: value` lines and as JSON. Guests see it read-only.
- **Send this lead to FileMaker** (Nov 19), on each run with a client: shows the run's **Client ID** and whether
  it's flagged to **stack**, and a button that sends that real lead into FileMaker now, whether the push is on or
  off (`POST {fileMakerTestPush: {runId}}` → the service's `POST /admin/filemaker/test-push {runId}`). It asks
  first, and warns if FileMaker's log shows the lead went already. For David to watch a real record fill in. The
  push's own On/Off switch and the invented test record are in the FileMaker section.
- **FileMaker pulling** instead: the service has `GET /filemaker/leads` and `GET /filemaker/messages`, guarded by
  Railway's `FILEMAKER_KEY` (sent as the `x-filemaker-key` header or `Authorization: Bearer <key>`), with
  `?since=<ISO time>` for only what's new. The page shows *Pull access: key set / not set* from
  `/admin/status`'s `fileMaker.pullKeySet`; the key itself never leaves Railway.
- **Client messages**, under the run log: the emails Make posted that aren't leads or sign-in codes
  (`GET ?view=inbox&kind=other` → the service's `GET /admin/inbox?limit=&kind=`, limit 1–500), as StreetEasy's
  parsed messages: time, agent, client, property, *Client wrote* or *Our reply*, a red *Needs a response*, and
  the text, with a link to the lead's run when the service matched one (`leadId`).
- Client details pass through `/api/lead-accept` to the signed-in team only and are never logged there.

| Where | Name | What |
|---|---|---|
| Railway | `FILEMAKER_KEY` | The key FileMaker sends to pull leads and messages (`/filemaker/leads`, `/filemaker/messages`) |

## Repeat inquiries and waiting messages (Nov 16)

Two more kinds of StreetEasy email now start a run (service: `se-autoaccept` #3 and #4):

- **A client message that still needs a response** ("…Message from <Name> via Experts" saying "Respond now
  to view contact info") is answered like a lead. Type *Client message that needed a response*.
- **A repeat inquiry**: any other "…Message from <Name> via Experts", from a client already connected to that
  agent who asks about another listing. StreetEasy sends only a first name, the address and the agent, which is
  why FileMaker couldn't match these to the existing lead (David and Derek, Nov 12). The service finds the
  client on the agent's Connections by name and address and reads their panel; it clicks nothing but the name.
  Outcomes *Looked up* / *Lookup failed* (a notice to casacalliste), under the **Repeat inquiries** filter.
- FileMaker finds any of these by the time StreetEasy sent the email and the agent it went to:
  `GET /filemaker/lookup?sentAt=&originator=` on the service (see its README). blancacasa1004 gets its copy by
  filter, which keeps the sent time to the second.
- Both are on by default; switches on the service: `respondToMessages`, `lookupRepeatInquiries`.

## FileMaker's requests (Nov 16)

The FileMaker section shows when FileMaker last called the service, how many calls in the last 24 hours and how
many were refused for a wrong key, and (under *Show FileMaker's recent requests*) each call: when, which endpoint,
what it asked for and what came back. Backed by `GET ?view=filemaker-log` → the service's `/admin/filemaker-log`.

## Adding each lead to FileMaker (Nov 17)

David asked for a push instead of FileMaker pulling: each lead becomes a record in InCasaLeads › Emails, on the
Emails_API layout (the 20 AI_ fields), through the FileMaker Data API as the account "Claude". The service needs
`FM_HOST` (FileMaker Server's address) and `FM_PASSWORD` in Railway. The FileMaker section on the page has the
switch (*Add each lead to FileMaker*, off until turned on), when the last lead went in, any failures with the
reason, and *Send a test record* (one invented record marked "TEST … Safe to delete."). The pull (FILEMAKER_KEY)
keeps working alongside it. Details: the service's README, "FileMaker".

## From the Dec 9 call with Erez and Derek (written up 2026-12-14)

Source: the Meet transcript and Gemini notes ("Conference Room 1 - 2026/12/09 12:54 EST"; Kimani has the Google
Doc). Kimani joined about an hour in. The referral switchboard track (`docs/referral-switchboard/`) owns the
neighborhood side of the same call; this section has the parts for the auto-accept tool.

- **Rent-stabilized listings: from flag to pass.**
  - **The problem.** Listings with a rent-stabilized tenant in place draw floods of unrealistic buyers. One $199K
    West Village unit drew about 50 enquiries in 3 months. Derek reports 3–4 such listings a week (Upper East Side,
    Midtown); StreetEasy won't remove one until the listing agent confirms, and they rarely do. The junk hurts
    agents' conversion, and Derek has had Launch off in West Village for about a month because of it.
  - **The rule.** Agreed by Erez, Derek and Kimani; Kimani owns it. Before accepting a lead, the bot reads the
    listing's description. If the listing is rent-stabilized, it passes on the lead. Erez's rule is to match any
    form of "stabiliz", not only the exact phrase "rent stabilized tenant", and to use judgment rather than an exact
    match.
  - **When a lead has to be accepted anyway:** accept it, mark it spam at once, and leave it unassigned.
  - **Every lead is checked.** Derek floated checking only after about 5 enquiries on one unit; Erez said every
    lead.
  - **State.** `2d771c7` (Dec 9) only flags these ("Rent stabilized?", detect only). Passing, marking spam and
    leaving unassigned are still to build.
  - **Erez's line for agents:** mark junk leads as spam themselves. If one agent gets a lot from a single listing,
    report it to StreetEasy (Cara McMahon). Don't switch a neighborhood off because of one junk listing.
- **Contract workflow.** When a deal goes into contract on StreetEasy, a series of popups needs filling in. One of
  them is where an account's tier change shows ("you're now in expanded coverage"). Derek will screen-record the next
  one and leave it on the shared drive for Kimani. It's a candidate for the bot later.
- **Logins move into FileMaker.** Erez wants portal credentials in FileMaker, not only 1Password, so the bot can read
  them. Derek is listing the fields: the email password and StreetEasy password exist already, and a HomeStory one
  would be added. HomeStory portal passwords should match the referral accounts' StreetEasy passwords. 1Password stays
  for Derek's browser autofill. The service's credential source may change when this lands.
- **The bot reads two more things from each referral account:**
  - **Tier**, shown next to *Experts* on the campaigns page ("initial access", expanded, full). It goes into a new
    FileMaker field, *StreetEasy NBHD access*, shown as 1–3 stars.
  - **Performance decile.** Erez is having David strip the CRM's own calculation and leave the fields empty, so the
    bot fills them from StreetEasy. Referral accounts all show a red dot today, because the CRM can't track them.

  How often to read these wasn't settled. The switchboard needs the tier too.
- **HomeStory leads don't go through this tool.** They switch back to direct-to-agent routing by each agent's real
  neighborhoods, with the InCasa pause button synced to HomeStory. Derek is emailing Carrie at HomeStory, and
  confirming with David that the pause sync was tested. Leads with no neighborhood: Erez's position is to push
  HomeStory to always send one.
- **Agent categories:** A2, A3 and A4 are in use. A2 takes leads under $500K; A4 doesn't. Julius moves from A3 to A2,
  on admin pause. This matters for *Derek's lead rules* above if they turn on price.

## From the Dec 15 call (segments, tiers, claiming)

Full notes: `docs/referral-switchboard/2026-12-15-call.md`. The parts for this tool:

- **Tag every lead.** David added `AI_segment` (Experts Launch, Like Listings or Vertical Living) and `AI_access_tier`
  (Initial, Expanded or Full) to the Inquiries AI layout, and brought them into InCasa's script. The service fills
  them on each run:
  - **Segment:** from the lead's connection, Experts → Connections → View Insights → Inquiries → "SEGMENT: …".
  - **Access tier:** from the account's campaigns page ("Experts launch | full access").

  Test it on the next lead (Dec 15), and give David an example to check.
- **Mirror accounts.** FileMaker will signal the service to **pause** or **unpause** a referral account's StreetEasy
  leads ("Pause all leads" on its campaigns page). It fires when the last mirrored agent pauses and when the first
  unpauses. The service needs an endpoint for that signal and the action behind it.
- **The nightly neighborhood summary** comes from FileMaker to Claude to study, for the switchboard. How it's sent
  (an endpoint on this service, an email, or a file) is ours to tell David.
- **Claiming deals.** Claude's dry run on Hannah's account (Dec 14) found about 7 claimable deals.
  - **The path that works:** navigating inside the agent's account. The public listing and building pages hit bot
    checks.
  - **Recorded closings:** sometimes the claim is on a "recorded closing" page, not the original listing page.
  - **Agents without access:** some active agents have no StreetEasy account, or we don't have their password, so
    those can't be claimed yet.
  - **Timing (Erez):** when a deal closes in InCasa, start a 60-day countdown, then retry in 30-day steps (maybe 15).
  - **Next:** Derek forwarded 3 deals to Kimani for a live test, and Erez will go through the flow with Kimani.
