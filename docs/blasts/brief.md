# Brief: Blast Builder (Creative Studio → Mailchimp)

**For:** Casanova (Claude Code, `casablanca` repo)
**From:** Kimani
**Date:** Dec 17, 2026 (v2)
**Status:** Ready to build

---

## 1. What we're building

A new Creative Studio tool for agents to build Mailchimp email blasts:

- **Property blasts:** Listed, Lux, Open House, Price Drop and Off-Market. The agent fills in a form, pastes a StreetEasy link (or uploads photos when the listing is off-market), checks the live preview, sends themselves a test and schedules the blast.
- **ISO blasts:** the ISO intake form moves into this tool. It replaces the Google Forms → Google Sheets → Make.com pipeline. Run both side by side until the Studio version proves reliable, then retire the Make scenario.

**Reference campaign:** "LISTED: 65-60 Wetherole St #4L, Rego Park 1BR for $275K" (Dec 17, 2026). Claude built it by hand in Mailchimp from the StreetEasy link. The tool should produce the same result automatically.

---

## 2. Approach

**Build it as regular code inside the Studio:** Netlify functions that call the Mailchimp Marketing API directly. Don't drive the Mailchimp interface with an always-on computer, and don't build new Make scenarios.

- Casa already has most of the pieces: Firecrawl StreetEasy auto-fill, the Anthropic API, the agent photo library in Netlify Blobs, and Netlify Identity.
- **Claude** (Anthropic API, called from a Netlify function) writes the subject line, preview text, headline and shortened description. The agent can edit every field.
- **Mailchimp API key:** Kimani has created one. Store it as a Netlify environment variable (`MAILCHIMP_API_KEY`, plus the server prefix, e.g. `us12`). Never put it in client code, the repo or chat.

---

## 3. Core design principle: the blast is data, and the HTML is generated from it

This is what keeps editing easy. Kimani doesn't want to rebuild an email or edit HTML to change one line of text.

- Each blast is saved in the Studio as a **structured record** (JSON in Netlify Blobs): type, agent(s), listing fields, photo URLs, copy, open house times, audience, and the Mailchimp campaign ID and status.
- A single **renderer** turns that record into email HTML. **The live preview and the email Mailchimp receives come from the same renderer.** What the agent sees in the preview is exactly what gets sent.
- **Editing a draft:** open the saved blast in the Studio, change any field, and save. The renderer runs again and the tool pushes the new HTML to the **same** Mailchimp campaign (`PUT /campaigns/{id}/content`). The tool never creates a second campaign, and nobody has to touch the HTML.
- **Editing after scheduling:** the tool unschedules the campaign, pushes the change and schedules it again (`/actions/unschedule` → `PUT content` → `/actions/schedule`). The UI does this as a single "Save changes" action.
- **One-off jobs:** because every submission is saved as structured data, a blast that's too unusual for a template still has all its information collected. Kimani, or Claude working in Mailchimp, can build it by hand from that record.

---

## 4. Templates built from modular blocks

Mailchimp's API can't fill content into templates made with its new drag-and-drop builder, so each design needs a code version in the Studio. Make the templates **modular**: each one is an ordered list of blocks, and a block only appears when it has content.

**Blocks:** header (wordmark + headline + address line + specs line), StreetEasy button, hero photo, open house schedule, body copy, photo pair, second StreetEasy button, contact button, agent block (one or two agents), agent headshot(s), social icons, "Unlock your future as a Casa agent" banner, footer.

**Conditional rules (examples):**
- **Open house schedule:** shown only if at least one date and time is entered. It's required for the Open House type and optional for the others.
- **StreetEasy buttons:** hidden for Off-Market or when no link is given.
- **Photo pair:** shown only if two or more extra photos are chosen.
- **Agent block:** expands to two agents when a second agent is added.
- **Price Drop:** the specs line shows the old price struck through next to the new price.
- **"Some photos virtually staged" line:** added automatically if any chosen photo has StreetEasy's "Virtually Staged" watermark.
- **The preview updates as the agent types.** Adding or clearing an optional field adds or removes its block in the preview immediately.

**Fastest way to rebuild the designs:** Kimani doesn't need to take screenshots. `GET /campaigns/{id}/content` returns the finished HTML of any campaign that has already been sent. Pull the HTML from a recent campaign of each type (the Wetherole Listed blast, a past Open House, a past Off-Market and so on) and use it as the starting point for that template's blocks. Then compare the Studio's output with the original side by side.

Write Mailchimp merge tags as plain text in the HTML: `*|FNAME|*`, `*|CURRENT_YEAR|*`, `*|UNSUB|*`, `*|ARCHIVE|*`.

---

## 5. Images

### 5.1 StreetEasy listings: nothing to download or upload
- StreetEasy listing photos are publicly hosted at `photos.zillowstatic.com/fp/<hash>-se_extra_large_1500_800.webp`.
- **Change `.webp` to `.jpg` and the same URL returns a 1199×800 JPG.** Tested Dec 17. Always use JPG, because Outlook doesn't show WebP.
- **Remove the query string** from each image URL.
- Emails can point straight at these URLs. (Optional: also copy the images into Mailchimp File Manager with `POST /file-manager/files` so the email still shows them after StreetEasy takes the listing down.)
- Show the scraped photos as thumbnails so the agent can **pick the hero and the extra photos**. Don't just take the first few automatically.

### 5.2 Off-market
- The agent uploads photos. A Netlify function resizes them to about 1200px wide and uploads them to Mailchimp File Manager (base64), and the email uses the URL it returns.
- Form helper text: files uploaded to Mailchimp can be opened by anyone who has the link.

---

## 6. Agents and sign-in

- **A signed-in agent is filled in automatically as Agent 1:** name, title, email, phone and headshot, taken from their Netlify Identity account matched against the agent library. They don't have to pick themselves.
- **"Add co-agent"** searches the agent library for a second agent.
- **Phone:** until the agent roster is in the CMS (Kimani is working on that), the agent types their phone number into the form. Remember it for that agent next time.
- **Headshot:** from the agent photo library. If there's no headshot, block sending, the same rule as for social posts, and show a message telling the agent to contact Kimani.
- **Contact button:** a `mailto:` link to the agent (or to both agents).

---

## 7. Audience: chosen automatically, locked for agents

- **No one can send to "All subscribed contacts."** The API should never be called with the full list and no segment.
- **Default audience:** Internal agents + External agents.
- **Premium agents** are added automatically on top of that for **Lux** blasts and for listings **at or above a price threshold** (threshold to be confirmed by Kimani; keep it as a config value).
- **Agents can't change the audience.** The confirmation screen shows the **number of recipients**. It mentions premium agents **only when they're included**; otherwise it doesn't mention them.
- **Admin override** (Hannah, Erez, Kimani, using a Netlify Identity `admin` role): change the segment, **exclude specific contacts**, or **add specific recipients** for a particular blast. Only admins see these controls. Record every override on the blast record.
- Keep the segment IDs (Internal, External, Premium) in config, not in the code.
- Each blast type maps to a default audience in config, so the ISO and property blast types can use different audiences if needed.

---

## 8. Sending, approval and sender verification

**The agent approves their own blast.** Kimani isn't an approval step; if he were, blasts would never go out. Because of that, the tool's own checks must be strict:

1. **Checks before creating the draft:** no `[placeholder]` brackets left, a headshot present, at least one photo (property types), price and address filled in, open house date in the future, StreetEasy link valid, subject line under about 90 characters. Show the problems in a list and block the agent until they're fixed.
2. **Draft + test:** the tool creates the Mailchimp campaign as a draft and sends a test to the agent (`/actions/test`).
3. **Confirmation screen:** a final preview, the recipient count, the send time, and a "Schedule" button.
4. **Schedule:** default send time is the next weekday at 9:00 or 9:45 AM ET, on Mailchimp's 15-minute slots. The agent can pick another time.
5. **FYI to Kimani:** a notification for every scheduled blast, with a link to it in the Studio. It's for information only and Kimani doesn't have to do anything. Agents can cancel or edit until the send time.

**Sender verification:**
- The **From name** is the agent's name, and **From/Reply-to** is the agent's @casa-blanca.com address.
- Kimani has seen ISO blasts go out through Make on behalf of agents whose addresses were never verified individually. The likely reason is that Mailchimp verifies the **domain** (casa-blanca.com is verified/authenticated), not each address. If so, the API should accept any @casa-blanca.com sender. **Test this first** with an agent who has never been verified.
- If Mailchimp rejects a sender: fall back to a Casa address for From (with the agent's name and the agent as Reply-to) so the blast still goes out, **and notify Kimani** to set up verification. Record the status for each agent (`verified` / `needs verification`) on the agent record.
- If Mailchimp can send the verification email itself (`POST /verified-domains` is domain-level; check whether address-level verification can be started through the API), do that automatically. Otherwise notify Kimani.

---

## 9. Mailchimp API sequence

```
POST /campaigns                           type: regular, recipients {list_id, segment_opts}, settings {subject_line, preview_text, title, from_name, reply_to}
PUT  /campaigns/{id}/content              { html }    ← rerun on every edit
POST /campaigns/{id}/actions/test         { test_emails: [agent], send_type: "html" }
POST /campaigns/{id}/actions/schedule     { schedule_time: ISO-8601 UTC on :00/:15/:30/:45 }
POST /campaigns/{id}/actions/unschedule   ← before editing a scheduled blast
DELETE /campaigns/{id}                    ← agent cancels a draft
```

**Naming conventions (match past blasts):**
- Campaign title: `LISTED: <address> #<unit>, <Neighborhood> <beds>BR for $<price short>`
- Subject: `<TYPE>: A <descriptor> <beds> Bed in <Neighborhood>, <Borough> for $<price short>`, where TYPE is `LISTED`, `OPEN HOUSE`, `OFF MARKET`, `PRICE DROP` or `LUX`. ISO keeps its current format: `ISO: …` with the title `(AUTO) ISO: … | <Agent>`.

---

## 10. ISO blasts in the Studio

- Rebuild the current Google Form fields as a Studio form. Keep both of the current paths (freeform and structured), the subject-line inference, the preview text and the scheduling.
- It uses the same pipeline as the property blasts: structured record → renderer → draft → test → schedule.
- Its audience follows the ISO blast type's default (see section 7). The current ISO blasts go to one segment of about 400–420 people. Confirm which one.
- Features postponed from the Make version, which are easier to build here: **editing or cancelling after submission** (covered by section 3) and **two-agent ISOs** (covered by section 6).
- Keep the Make scenario running until the Studio ISO flow has sent reliably for a while, then turn it off.

---

## 11. Unusual requests

- A **"Custom request"** option in the tool for blasts that don't fit any template. The agent fills in whatever information they have (it's saved as a structured record like any other blast), describes what they need, and submits.
- The submission **emails Kimani** with the details and a link. Kimani then builds it by hand or has Claude build it.
- Notifications (this, the FYI from section 8.5, and sender-verification alerts) should use one email path. Casa's Slack is at its app limit, so email is the channel. Casanova picks the simplest sending method that works with the current stack.

---

## 12. Out of scope (v1)

- Sending to all contacts
- A drag-and-drop editor inside the Studio (form fields + live preview + editing saved drafts is enough)
- Automating the Mailchimp interface with an always-on computer
- Analytics (use Mailchimp's own reports)

## 13. Next up (v2)

- **Generate the matching Instagram post** (Editorial single-listing carousel and caption) from the same blast record. Kimani is keen on this one.
- **Resend to people who didn't open** after X days (Mailchimp's resend feature).

---

## 14. Still to confirm with Kimani

1. The price threshold at which Premium agents are added automatically.
2. The Mailchimp segment IDs for Internal, External and Premium agents, and which segment ISO blasts use.
3. Whether a non-admin agent may schedule a blast without sending themselves a test first.
