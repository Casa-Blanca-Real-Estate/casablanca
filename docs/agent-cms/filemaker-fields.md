# FileMaker agent fields → the agent record (Dec 1, 2026)

From Kimani's screenshots of InCasa's Contact screen (Erick Maceda, ten tabs). **Labels are as shown on screen;
David's field names behind them may differ** — the `Agents_API` layout he builds is what names them for real.

**Scope (Kimani, Dec 1):** sync the **essentials** now: the header, the General tab and the User prefs tab. Everything
else is listed below as **dormant**: known, organized, not synced, until Kimani and Erez pick fields from it (an
Artifact to pick them by tab is the plan).

Key: **sync** = copied to the agent record · **secret** = never stored in the CMS; see the note on logins ·
**skip** = FileMaker's own plumbing, not needed outside it.

## Essentials

### Header (every tab)
| Screen label | Notes |
|---|---|
| Contact no | FileMaker's agent number (202777): the record's stable key alongside a__Serial |
| Agent (Internal agent ▾), Customer, Employee, Recruiter, Leadership, Mentor, HomeStory | roles (checkboxes; Agent has a type) |
| First name, Last name, Nickname | |
| Work email | the Casa email (`E.maceda@casa-blanca.com`); the join key to the lead service and Studio sign-in |
| Personal email | |
| Mentor (▾ name), Recruiting agent, Source | people and where they came from |
| Synced to QB | flag |
| Type, Position, Department, Ext | |
| Mobile, Direct dial, Home phone, Company phone | |
| License no / exp (+ checkbox) | number, expiry date, and the checkbox beside it (meaning to confirm with David) |
| Company | |
| Default address, City, State, Zip, Country, Different address | |
| Status | Active / … |
| Mirrored with | routing: the agent(s) this one mirrors |
| Photo | the headshot (container field): can feed the profile-pic roster |

### General tab
| Screen label | Notes |
|---|---|
| Days since last lead | |
| Agent lead category | the tier (A01–A04; Erick A02) **and a number beside it (1,199,999)**: likely the price cap for the tier; confirm with David |
| Referral agreement · Signed | |
| Mentor view on app · For previous mentor | |
| Has Experts account | |
| Leads opt in signed · Set by admin | |
| Open to get leads · Set by agent on app | |
| Unpause restriction · Allow user override | |
| Last updated (date-time, count) | when the lead settings last changed |
| Allowed get leads · Set by admin on app | |
| Restrict to mirror · leads | |
| Super pause leads (date-time) | |
| Override for leads · For paused & referral | |
| Active / Referral · For Street Easy leads | |
| Communications / notes, Agents for this contact | related lists: **dormant** |

### User prefs tab
| Screen label | Notes |
|---|---|
| **Street Easy password** | **secret**: synced only to the lead service, encrypted on Railway; the CMS shows set / when changed |
| **Casa email password** | **secret**: fetched from FileMaker on demand, never stored by us |
| Phone system extensions: Main, Other | |
| Limited lead tracker (start), Qty | |
| License Type (used on templates) | e.g. Licensed Real Estate Salesperson |
| Login details: Username, Access group, Allow Calendar access | the agent's FileMaker (InCasa) login. **Password: skip** |
| Alias email / phone | the Casa-run alias (`CBVoiceMail1008@gmail.com`, a phone number) |
| Sub domain email | the StreetEasy alias (`e.maceda@email.casa-blanca.com`): the lead service's key |
| InCasa Agents app: Username, Display performance (Street Easy · Platinum · Premium), Account added to app | the lead programs the agent is on, and the app account. **Original pw: secret, on demand only** |
| Default language, QuickView, window sizes, tool tips, SMTP settings, JobPro2Go | **skip** |

## Dormant (organized for later picks)

| Tab | What's there |
|---|---|
| Addresses | address list: name, default, street, unit, line 3, city, state, zip, country |
| Personal | marital status, start date, review date, reminder sent, finish date and weeks, deals needed for graduation, graduated, loyalty; quarterly reviews (relevant, last reminder, next review, reminder due, next date blank); emergency contacts (name, phone, relationship) |
| Onboarding | overall status and ~22 checklist steps (email created, start date, getting-started and welcome emails, recruiting agent, Casa Team, Slack invite and intro, headshot, Sotion, StreetEasy profile, training, mentor assigned and emails, mentor Slack channel, green-light leads, ready for leads, CRM onboarded, billing address) |
| Expenses, Leave | not shown |
| Documents | files: name, location, category, ext, type, version, description |
| Other | other details (heading, details); neighborhoods (with promo flags and a parents count); preferred partners (agent, paused, inactive); Custom 1–3, Identity, QuickBooks ID, QB vendor code, QB default account; HubSpot ID |
| Deals | deals per agent: no, type, dates, status, property, prices, lead source, commissions, splits, GCI tier; trailing GCI total |
| Invoices | not shown |
| Costs | purchase order lines; expenses |
| Integrations | HubSpot (ID, added); MailChimp (ID, status, last updated, flags) |

## Logins, in one place
- **StreetEasy password**: the only secret we keep a copy of, because the lead service signs in on every lead. Encrypted on Railway.
- **Casa email (Google) password, InCasa Agents app password**: pulled from FileMaker at the moment a tool needs one.
  Kimani (Dec 1) wants them reachable for completeness; this is how, without a second copy.
- **FileMaker login password**: not synced.
