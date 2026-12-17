// The words Claude writes for a blast (brief §2): a property blast's subject, preview text, headline and
// short description, and an ISO request written up the way the Make scenario did it (its two paths,
// freeform and the structured form; its prompts were ported from scenario 4262675 on 2026-12-17).
// Everything comes back as fields the agent can edit; nothing here writes HTML.
import { KINDS, priceShort } from '../../assets/blast-render.mjs';

export const PROPERTY_MODEL = 'claude-sonnet-5-5';
export const ISO_MODEL = 'claude-haiku-5-5';

/** What this needs of the Anthropic SDK: one tool-forced message. */
export interface CopyModel {
  messages: {
    create(args: {
      model: string; max_tokens: number; system: string;
      messages: { role: 'user'; content: string }[];
      tools: { name: string; description: string; input_schema: Record<string, unknown> }[];
      tool_choice: { type: 'tool'; name: string };
    }): Promise<{ content: { type: string; name?: string; input?: unknown }[] }>;
  };
}

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function ask(model: CopyModel, modelId: string, system: string, user: string, name: string, schema: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await model.messages.create({
    model: modelId, max_tokens: 2000, system,
    messages: [{ role: 'user', content: user }],
    tools: [{ name, description: 'Return the result.', input_schema: schema }],
    tool_choice: { type: 'tool', name },
  });
  const use = res.content.find((b) => b.type === 'tool_use' && b.name === name);
  if (!use || !use.input || typeof use.input !== 'object') throw new Error('The writer returned nothing.');
  return use.input as Record<string, unknown>;
}

/* ───────────────────────────── property blasts ───────────────────────────── */

export interface PropertyInput {
  kind: string;
  listing: Record<string, unknown>;
  openHouses?: { date: string; start?: string; end?: string }[];
  agentNote?: string;
}

export interface PropertyCopy { subject: string; preview: string; headline: string; body: string }

const PROPERTY_SYSTEM = `You write email blasts for Casa Blanca, a boutique NYC residential brokerage. The email goes to other real estate agents (internal and external), announcing one of our listings. Write in normal capitalization and punctuation: polished, specific, never salesy filler ("stunning", "must-see", "dream home" only if truly earned). Never invent facts: use only what the listing gives you. If a fact is missing, leave it out; never write a [placeholder].

Return four fields:
- subject: "<TYPE>: A <descriptor> <beds> Bed in <Neighborhood>, <Borough> for $<price short>". TYPE is given. The descriptor is one or two words drawn from the listing (e.g. "Sun-Drenched", "Renovated", "Prewar"). For a studio write "Studio" instead of "<beds> Bed". If the borough is unknown, drop ", <Borough>". Under 90 characters in all.
- preview: one line, max 140 characters, no ending punctuation. It complements the subject with a concrete detail (outdoor space, low monthlies, a standout feature, the open house time). It does not repeat the subject.
- headline: 3 to 8 words for the top of the email, title case, no price. E.g. "Light-Filled One Bedroom in Rego Park".
- body: the shortened description, 2 short paragraphs, 60 to 110 words in all, separated by a blank line. Lead with what makes the home worth a showing. Keep numbers exactly as given. No sign-off, no contact line (the email adds those).`;

export async function writePropertyCopy(model: CopyModel, input: PropertyInput): Promise<PropertyCopy> {
  const l = input.listing;
  const tag = KINDS[input.kind as keyof typeof KINDS]?.tag ?? 'LISTED';
  const facts = {
    type: tag,
    address: str(l.address, 200), unit: str(l.unit, 20), neighborhood: str(l.neighborhood, 80), borough: str(l.borough, 40),
    price: str(l.price, 30) ? priceShort(str(l.price, 30)) : '', oldPrice: str(l.oldPrice, 30) ? priceShort(str(l.oldPrice, 30)) : '',
    beds: str(l.beds, 10), baths: str(l.baths, 10), sqft: str(l.sqft, 12), propertyType: str(l.propertyType, 40),
    monthlies: str(l.monthlies, 60), description: str(l.description, 6000),
    openHouses: input.openHouses ?? [], agentNote: str(input.agentNote, 600),
  };
  const out = await ask(model, PROPERTY_MODEL, PROPERTY_SYSTEM,
    `Write the blast for this listing. ${tag === 'PRICE DROP' ? 'It is a price drop: mention the new price is reduced in the preview.' : ''}${tag === 'OFF MARKET' ? 'It is off-market: say so, and that agents should reach out for details.' : ''}${tag === 'OPEN HOUSE' ? 'It is an open house: the preview names the first open house day and time.' : ''}\n\n${JSON.stringify(facts, null, 1)}`,
    'blast_copy', {
      type: 'object',
      properties: { subject: { type: 'string' }, preview: { type: 'string' }, headline: { type: 'string' }, body: { type: 'string' } },
      required: ['subject', 'preview', 'headline', 'body'],
    });
  return { subject: str(out.subject, 150), preview: str(out.preview, 200), headline: str(out.headline, 120), body: str(out.body, 3000) };
}

/* ───────────────────────────── ISO blasts ───────────────────────────── */

/** The Google Form's fields (ISO Request Form, "Form Responses 1"), kept so the two flows match. */
export interface IsoInput {
  mode: 'freeform' | 'form';
  agentName: string;
  freeform?: string;
  clientType?: string; qualifiers?: string; budget?: string; propertyType?: string; offMarket?: string; timing?: string;
  neighborhoods?: string; otherLocation?: string; sqft?: string; beds?: string; baths?: string;
  unitAmenities?: string; buildingAmenities?: string; dealBreakers?: string; subject?: string; anythingElse?: string; tone?: string;
}

export interface IsoCopy { subject: string; preview: string; intro: string; criteria: { label: string; value: string }[]; closing: string; signoff: string }

export const TONES = [
  ':-| Concise & straightforward (default) — no fluff, just the facts, signs off with "Best,"',
  ':-) Polished & professional — clean and direct, signs off with "Thanks,"',
  ':^) Warm & welcoming — conversational, friendly opener, signs off with "Thank you!"',
  ':^D Enthusiastic — upbeat energy, uses exclamation points, signs off with "Looking forward to connecting!"',
  'Surprise me.',
];

const ISO_SYSTEM = `You format ISO ("in search of") email blasts for Casa Blanca real estate agents in NYC. The email goes to other agents.

SUBJECT LINE:
- Always start with "ISO:". If the agent pre-wrote a subject line (a "Subject line" field, or a line starting "SUBJECT"/"Subject:"/"ISO:" in their text), use it exactly (fix typos, trim for brevity).
- Otherwise, under 10 words after "ISO:". Always include location, at minimum a borough, ideally a neighborhood or two. If only cross streets or a street range are given, infer the neighborhood when confident (W 29th to W 16th, 10th to 11th Ave = West Chelsea; 50th to 96th on the East Side = Upper East Side), else use the borough.
- Include the most compelling criteria: property type, size and/or bedrooms, and budget.
- Good: "ISO: 1-2 Bed Co-op or Condo in Central Brooklyn, $1.2-$2M"; "ISO: 4BD Rental on the Upper East Side, ~$25K/month"; "ISO: Uptown 3-4 Bed Off-Market Co-op up to $5M"; "ISO: 2+ Bed Co-op Under $700K, UWS or Brooklyn".

PREVIEW TEXT: one line, max 150 characters, no "ISO:" prefix, no ending punctuation. It complements the subject with a specific detail (a flexible budget, a precise boundary, a tight timeline, a qualifier, an off-market angle). E.g. "All-cash, prepared to move quickly"; "Must have W/D in unit and at least 750 SF".

INTRO: one sentence ending in a colon. If the agent wrote a clear professional intro, keep their wording. Otherwise write one, weaving in qualifiers ("I have a well-qualified buyer seeking a property with the following criteria:"). Never repeat specific criteria in the intro.

CRITERIA: label/value pairs, only for what was actually given; never invent or assume. In this order when present: Budget, Property Type, Size (combine square footage, bedrooms, bathrooms naturally: "2 bed / 2 bath, 750+ SF"), Neighborhood(s), Location (only if genuinely geographic: transit, landmarks, cross streets), Amenities (unit and building amenities together; physical features go here even if given as location), Timing, Off-Market Only (only if yes), Deal Breakers, Other (only what fits nowhere else). Capitalize neighborhoods properly; acronyms like UWS or PLG stay but in capitals. Format budgets consistently: "Up to $3.5M", "$2M–$3M", "Up to $25,000/month" for rentals.

CLOSING: if the agent wrote a closing call to action, keep it verbatim. Otherwise e.g. "If you have anything that fits the above criteria, please reach out!"

SIGN-OFF: if the agent wrote one ("Best, Ashley"), keep it exactly. Otherwise the tone decides the word, then a newline, then the agent's first name only (the first word of their name):
- Concise & straightforward (the default when blank): "Best,"
- Polished & professional: "Thanks,"
- Warm & welcoming: "Thank you!"
- Enthusiastic: "Looking forward to connecting!"
- "Surprise me.": pick one of the four.
The tone also guides the voice of the intro and closing.`;

export async function writeIso(model: CopyModel, input: IsoInput): Promise<IsoCopy> {
  const first = str(input.agentName, 80).split(/\s+/)[0] ?? '';
  const body = input.mode === 'freeform'
    ? `Agent name: ${str(input.agentName, 80)} (first name: ${first})\nISO request, as the agent wrote it:\n${str(input.freeform, 5000)}`
    : [
      `Agent name: ${str(input.agentName, 80)} (first name: ${first})`,
      `Client type: ${str(input.clientType, 40)}`, `Qualifiers: ${str(input.qualifiers, 200)}`, `Budget: ${str(input.budget, 300)}`,
      `Property type: ${str(input.propertyType, 200)}`, `Seeking off-market only: ${str(input.offMarket, 20)}`, `Timing / move-in: ${str(input.timing, 200)}`,
      `Neighborhoods: ${str(input.neighborhoods, 600)}`, `Other location criteria: ${str(input.otherLocation, 400)}`, `Square footage: ${str(input.sqft, 100)}`,
      `Bedrooms: ${str(input.beds, 60)}`, `Bathrooms: ${str(input.baths, 60)}`, `Unit amenities: ${str(input.unitAmenities, 600)}`,
      `Building amenities: ${str(input.buildingAmenities, 600)}`, `Deal breakers: ${str(input.dealBreakers, 400)}`,
      `Subject line (may be blank): ${str(input.subject, 150)}`, `Anything else: ${str(input.anythingElse, 1000)}`, `Tone: ${str(input.tone, 200)}`,
    ].join('\n');
  const out = await ask(model, ISO_MODEL, ISO_SYSTEM, `Write up this ISO blast.\n\n${body}`, 'iso_blast', {
    type: 'object',
    properties: {
      subject: { type: 'string' }, preview: { type: 'string' }, intro: { type: 'string' },
      criteria: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'string' } }, required: ['label', 'value'] } },
      closing: { type: 'string' }, signoff: { type: 'string', description: 'The sign-off word(s), a newline, then the first name.' },
    },
    required: ['subject', 'preview', 'intro', 'criteria', 'closing', 'signoff'],
  });
  const criteria = (Array.isArray(out.criteria) ? out.criteria : [])
    .map((c) => (c && typeof c === 'object' ? { label: str((c as Record<string, unknown>).label, 60).replace(/:$/, ''), value: str((c as Record<string, unknown>).value, 600) } : null))
    .filter((c): c is { label: string; value: string } => Boolean(c && c.label && c.value))
    .slice(0, 12);
  return {
    subject: str(out.subject, 150), preview: str(out.preview, 200), intro: str(out.intro, 600), criteria,
    closing: str(out.closing, 400), signoff: str(out.signoff, 120),
  };
}
