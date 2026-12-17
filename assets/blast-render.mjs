/* Casa Blanca Studio — the Blast Builder's renderer (docs/blasts/README.md).

   One file, used in two places, so the preview is the email:
     - the page (tools/blasts/) imports it for the live preview, as the agent types;
     - the server (tools-src/blasts/) imports it to make the HTML it puts on the Mailchimp campaign.

   A blast is a record (data); this turns it into email HTML. A template is an ordered list of
   blocks, and a block only renders when it has content (brief §4). Nothing here talks to the
   network or reads the clock except where a function takes `now`.

   Mailchimp merge tags are written as plain text: *|FNAME|*, *|CURRENT_YEAR|*, *|UNSUB|*, *|ARCHIVE|*.
   The design is a first pass from the ISO template's own sections (pulled from the live Make scenario,
   2026-12-17) and the house palette; GET /api/blasts?reference=<campaign id> pulls any sent campaign's
   HTML to compare against side by side. */

export const ASSET_ORIGIN = 'https://casa-blanca-creative-studio.netlify.app';

/** The blast types, in the order the page offers them. */
export const KINDS = {
  listed: { label: 'Listed', tag: 'LISTED', property: true },
  lux: { label: 'Lux', tag: 'LUX', property: true },
  openhouse: { label: 'Open House', tag: 'OPEN HOUSE', property: true },
  pricedrop: { label: 'Price Drop', tag: 'PRICE DROP', property: true },
  offmarket: { label: 'Off-Market', tag: 'OFF MARKET', property: true },
  iso: { label: 'ISO', tag: 'ISO', property: false },
  custom: { label: 'Custom request', tag: 'CUSTOM', property: false },
};

const C = {
  ink: '#0f0f0f', paper: '#ffffff', lavender: '#aaa3cf', iso: '#beacf2', sand: '#c8beb8', muted: '#6b6862', line: '#e4e2dc',
  font: "'Helvetica Neue',Helvetica,Arial,Verdana,sans-serif",
};

/* ───────────────────────────── small helpers ───────────────────────────── */

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const s = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const attrUrl = (u) => {
  const v = s(u);
  return /^(https?:|mailto:)/i.test(v) || v.startsWith('*|') ? esc(v) : '';
};

/** "$1,250,000" / "1.25M" / "1250000" → 1250000; null when there's no number. */
export function priceNumber(v) {
  const t = s(v).replace(/[$,\s]/g, '').toLowerCase();
  const m = t.match(/^(\d+(?:\.\d+)?)(k|m)?/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === 'm' ? 1e6 : m[2] === 'k' ? 1e3 : 1);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** 275000 → "$275K", 1250000 → "$1.25M", 3500 → "$3,500" (a rental). */
export function priceShort(v) {
  const n = typeof v === 'number' ? v : priceNumber(v);
  if (!n) return s(v);
  if (n >= 1e6) return '$' + String(+(n / 1e6).toFixed(2)).replace(/\.0+$/, '') + 'M';
  if (n >= 1e4) return '$' + String(+(n / 1e3).toFixed(1)).replace(/\.0$/, '') + 'K';
  return '$' + n.toLocaleString('en-US');
}

/** 1250000 → "$1,250,000". */
export function priceLong(v) {
  const n = typeof v === 'number' ? v : priceNumber(v);
  return n ? '$' + n.toLocaleString('en-US') : s(v);
}

const bedsLabel = (b) => {
  const v = s(b);
  if (!v) return '';
  if (/^studio$/i.test(v) || v === '0') return 'Studio';
  return v.replace(/\s*(bd|br|bed(room)?s?)$/i, '') + ' BD';
};
const bathsLabel = (b) => (s(b) ? s(b).replace(/\s*(ba|bath(room)?s?)$/i, '') + ' BA' : '');
const sqftLabel = (v) => (s(v) ? s(v).replace(/\s*(sq\.?\s*ft\.?|sf|ft²)$/i, '') + ' SF' : '');

/** "65-60 Wetherole St" + "4L" → "65-60 Wetherole St #4L" (no doubled unit). */
export function addressLine(listing) {
  const a = s(listing?.address);
  const u = s(listing?.unit).replace(/^#/, '');
  if (!u || a.includes('#' + u) || new RegExp('\\b(apt|unit)\\.?\\s*' + u + '$', 'i').test(a)) return a;
  return a ? `${a} #${u}` : '';
}

/** "Rego Park, Queens". */
export const placeLine = (l) => [s(l?.neighborhood), s(l?.borough)].filter(Boolean).join(', ');

/** The pictures this blast shows: the hero, then the extras the agent picked. */
export function chosenPhotos(rec) {
  const photos = Array.isArray(rec?.photos) ? rec.photos.filter((p) => p && s(p.url)) : [];
  const hero = photos.find((p) => p.role === 'hero') ?? null;
  const extras = photos.filter((p) => p.role === 'extra');
  return { hero, extras, staged: [hero, ...extras].some((p) => p && p.staged) };
}

/** Open house times with a date, sorted. */
export function openHouses(rec) {
  return (Array.isArray(rec?.openHouses) ? rec.openHouses : [])
    .filter((o) => o && /^\d{4}-\d{2}-\d{2}$/.test(s(o.date)))
    .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "14:00" → "2:00 PM". */
export function time12(t) {
  const m = s(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return s(t);
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "2026-12-20" → "Sunday, December 20". */
export function dayLabel(d) {
  const [y, mo, da] = s(d).split('-').map(Number);
  if (!y || !mo || !da) return s(d);
  const dt = new Date(Date.UTC(y, mo - 1, da));
  return `${DAYS[dt.getUTCDay()]}, ${MONTHS[mo - 1]} ${da}`;
}

/** The specs line: "1 BD · 1 BA · 650 SF · $275K", the old price struck through for a price drop. */
function specsHtml(rec) {
  const l = rec.listing || {};
  const parts = [bedsLabel(l.beds), bathsLabel(l.baths), sqftLabel(l.sqft)].filter(Boolean).map(esc);
  const price = s(l.price) ? esc(priceLong(l.price)) : '';
  if (price) {
    parts.push(rec.kind === 'pricedrop' && s(l.oldPrice)
      ? `<span style="text-decoration:line-through;color:${C.muted};">${esc(priceLong(l.oldPrice))}</span>&nbsp; <strong>${price}</strong>`
      : `<strong>${price}</strong>`);
  }
  return parts.join(' &nbsp;·&nbsp; ');
}

/* ───────────────────────────── the blocks ───────────────────────────── */

const pad = (inner, style = '') => `<tr><td style="padding:12px 32px;${style}">${inner}</td></tr>`;
const p = (html, style = '') => `<p style="margin:0 0 14px;font-family:${C.font};font-size:16px;line-height:1.5;color:${C.ink};text-align:left;${style}">${html}</p>`;

function button(label, href, opts = {}) {
  const url = attrUrl(href);
  if (!url) return '';
  const bg = opts.dark ? C.ink : C.sand;
  const fg = opts.dark ? '#ffffff' : '#000000';
  return `<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="margin:0 auto;"><tbody><tr><td style="background-color:${bg};border-radius:50px;text-align:center" valign="top"><a href="${url}" target="_blank" style="background-color:${bg};border-radius:50px;border:2px solid #191919;color:${fg};display:block;font-family:${C.font};font-size:16px;font-weight:bold;padding:14px 40px;text-decoration:none;text-align:center;" rel="noreferrer">${esc(label)}</a></td></tr></tbody></table>`;
}

function img(url, alt, width) {
  const u = attrUrl(url);
  if (!u) return '';
  return `<img src="${u}" alt="${esc(alt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;outline:none;text-decoration:none;">`;
}

/** Each block: (record, ctx) → HTML rows, or '' when it has nothing to show. */
export const BLOCKS = {
  wordmark: () => `<tr><td align="center" style="padding:28px 32px 8px;"><a href="https://casa-blanca.com" target="_blank" rel="noreferrer"><img src="${ASSET_ORIGIN}/assets/brand/casa-blanca-wordmark-black.png" alt="casa blanca" width="180" style="display:block;width:180px;height:auto;border:0;"></a></td></tr>`,

  header: (rec) => {
    const tag = KINDS[rec.kind]?.tag ?? '';
    const headline = s(rec.copy?.headline);
    const addr = addressLine(rec.listing);
    const place = placeLine(rec.listing);
    const specs = specsHtml(rec);
    if (!headline && !addr && !specs) return '';
    return `<tr><td align="center" style="padding:16px 32px 8px;font-family:${C.font};color:${C.ink};text-align:center;">`
      + (tag ? `<div style="font-size:12px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:${C.ink};background:${C.lavender};display:inline-block;padding:5px 12px;border-radius:40px;margin:0 0 14px;">${esc(tag)}</div>` : '')
      + (headline ? `<h1 style="margin:0 0 10px;font-family:${C.font};font-size:28px;line-height:1.2;font-weight:bold;color:${C.ink};">${esc(headline)}</h1>` : '')
      + (addr ? `<div style="font-size:17px;line-height:1.4;font-weight:bold;">${esc(addr)}</div>` : '')
      + (place ? `<div style="font-size:15px;line-height:1.4;color:${C.muted};">${esc(place)}</div>` : '')
      + (specs ? `<div style="font-size:15px;line-height:1.5;margin-top:8px;">${specs}</div>` : '')
      + '</td></tr>';
  },

  seButton: (rec) => (rec.kind !== 'offmarket' && s(rec.listing?.url) ? pad(button('View on StreetEasy', rec.listing.url, { dark: true }), 'padding-top:16px;padding-bottom:16px;') : ''),

  hero: (rec) => {
    const { hero } = chosenPhotos(rec);
    return hero ? `<tr><td style="padding:8px 0 0;">${img(hero.url, addressLine(rec.listing) || 'The home', 600)}</td></tr>` : '';
  },

  openHouse: (rec) => {
    const list = openHouses(rec);
    if (!list.length) return '';
    const rows = list.map((o) => {
      const when = [time12(o.start), time12(o.end)].filter(Boolean).join(' – ');
      return `<div style="font-size:16px;line-height:1.6;"><strong>${esc(dayLabel(o.date))}</strong>${when ? ' &nbsp;' + esc(when) : ''}${s(o.note) ? ` <span style="color:${C.muted};">(${esc(o.note)})</span>` : ''}</div>`;
    }).join('');
    return `<tr><td style="padding:20px 32px 4px;"><table width="100%" role="presentation" style="border-collapse:separate;background:${C.lavender};border-radius:0;"><tbody><tr><td style="padding:16px 20px;font-family:${C.font};color:${C.ink};text-align:center;"><div style="font-size:12px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;margin-bottom:6px;">Open House</div>${rows}</td></tr></tbody></table></td></tr>`;
  },

  body: (rec) => {
    const text = s(rec.copy?.body);
    if (!text) return '';
    const paras = text.split(/\n{2,}/).map((t) => p(esc(t).replace(/\n/g, '<br>'))).join('');
    return `<tr><td style="padding:22px 32px 6px;">${paras}</td></tr>`;
  },

  photoPair: (rec) => {
    const { extras } = chosenPhotos(rec);
    if (extras.length < 2) return '';
    const rows = [];
    for (let i = 0; i + 1 < extras.length; i += 2) {
      rows.push(`<tr><td width="50%" valign="top" style="padding:0 4px 8px 0;">${img(extras[i].url, 'Photo', 296)}</td><td width="50%" valign="top" style="padding:0 0 8px 4px;">${img(extras[i + 1].url, 'Photo', 296)}</td></tr>`);
    }
    return `<tr><td style="padding:8px 0 0;"><table width="100%" role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tbody>${rows.join('')}</tbody></table></td></tr>`;
  },

  stagedNote: (rec) => (chosenPhotos(rec).staged ? pad(`<div style="font-family:${C.font};font-size:12px;color:${C.muted};text-align:center;">Some photos virtually staged.</div>`, 'padding-top:0;') : ''),

  seButton2: (rec) => (rec.kind !== 'offmarket' && s(rec.listing?.url) ? pad(button('See the full listing', rec.listing.url, { dark: true }), 'padding-top:14px;padding-bottom:6px;') : ''),

  isoBody: (rec) => {
    const iso = rec.iso || {};
    const crit = (Array.isArray(iso.criteria) ? iso.criteria : []).filter((c) => c && s(c.label) && s(c.value));
    if (!s(iso.intro) && !crit.length) return '';
    const span = (t, bold) => `<span style="color:rgb(32,32,32);font-size:16px;font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;background-color:rgb(190,172,242)">${bold ? '<strong>' : ''}${t}${bold ? '</strong>' : ''}</span>`;
    const blank = p('<br>', 'margin:0;');
    const inner = p('Hi *|FNAME|*,', 'margin:0;') + blank
      + (s(iso.intro) ? p(esc(iso.intro), 'margin:0;') + blank : '')
      + crit.map((c) => p(span(esc(c.label) + ':', true) + span(' ' + esc(c.value)), 'margin:0;')).join('')
      + (crit.length ? blank : '')
      + (s(iso.closing) ? p(esc(iso.closing), 'margin:0;') + blank : '')
      + (s(iso.signoff) ? p(esc(iso.signoff).replace(/\n/g, '<br>'), 'margin:0;') : '');
    return `<tr><td style="padding:16px 0 8px;"><table width="100%" role="presentation" style="border:0;background-color:${C.iso};border-radius:0;border-collapse:separate"><tbody><tr><td style="padding:12px 24px;">${inner}</td></tr></tbody></table></td></tr>`;
  },

  contact: (rec) => {
    const emails = agentsOf(rec).map((a) => s(a.email)).filter(Boolean);
    if (!emails.length) return '';
    return pad(button(emails.length > 1 ? 'Contact us' : 'Contact', 'mailto:' + emails.join(',')), 'padding-top:20px;padding-bottom:20px;');
  },

  agents: (rec) => {
    const list = agentsOf(rec);
    if (!list.length) return '';
    const card = (a) => {
      const photo = attrUrl(a.photo)
        ? `<img src="${attrUrl(a.photo)}" alt="${esc(a.name)}" width="140" style="display:block;width:140px;max-width:100%;height:auto;margin:0 auto 12px;border:0;">`
        : '';
      const line = (t, style = '') => (s(t) ? `<p style="margin:0;font-family:${C.font};font-size:15px;line-height:1.35;color:${C.ink};text-align:center;${style}">${t}</p>` : '');
      return photo
        + line(`<strong>${esc(a.name)}</strong>`)
        + line('Casa Blanca Real Estate')
        + line(esc(s(a.title) || 'Licensed Real Estate Agent'), 'margin-top:8px;')
        + line(s(a.email) ? `<a href="mailto:${esc(a.email)}" style="color:${C.ink};text-decoration:none;">${esc(a.email)}</a>` : '')
        + line(s(a.phone) ? 'T. ' + esc(formatPhone(a.phone)) : '');
    };
    const cells = list.map((a) => `<td width="${Math.floor(100 / list.length)}%" valign="top" style="padding:0 10px;">${card(a)}</td>`).join('');
    return `<tr><td style="padding:8px 22px 16px;"><table width="100%" role="presentation" cellpadding="0" cellspacing="0"><tbody><tr>${cells}</tr></tbody></table></td></tr>`;
  },

  social: () => {
    const icons = [
      ['https://www.instagram.com/casablancaliving/', 'instagram', 'Instagram'],
      ['https://casa-blanca.com', 'web', 'casa-blanca.com'],
      ['https://www.linkedin.com/company/casablancaapp/', 'linkedin', 'LinkedIn'],
    ].map(([href, icon, alt]) => `<td style="padding:0 8px;"><a href="${href}" target="_blank" rel="noreferrer"><img src="${ASSET_ORIGIN}/assets/email-sig/${icon}.png" alt="${alt}" width="27" height="27" style="display:block;width:27px;height:27px;border:0;"></a></td>`).join('');
    return `<tr><td align="center" style="padding:8px 32px 20px;"><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tbody><tr>${icons}</tr></tbody></table></td></tr>`;
  },

  banner: () => `<tr><td style="padding:0;"><table width="100%" role="presentation" cellpadding="0" cellspacing="0" style="background:${C.ink};"><tbody><tr><td align="center" style="padding:26px 32px;font-family:${C.font};color:#ffffff;text-align:center;"><div style="font-size:20px;font-weight:bold;line-height:1.3;margin-bottom:12px;">Unlock your future as a Casa agent</div><a href="http://bit.ly/3F1CHmJ" target="_blank" rel="noreferrer" style="display:inline-block;color:${C.ink};background:${C.lavender};font-size:14px;font-weight:bold;text-decoration:none;padding:10px 26px;border-radius:40px;">Learn more</a></td></tr></tbody></table></td></tr>`,

  footer: () => `<tr><td align="center" style="padding:22px 32px 30px;font-family:${C.font};font-size:12px;line-height:1.6;color:${C.muted};text-align:center;">Copyright © *|CURRENT_YEAR|* Casa Blanca Real Estate, All rights reserved.<br>10 Hubert Street, New York, NY 10013<br><a href="*|ARCHIVE|*" style="color:${C.muted};">View this email in your browser</a> &nbsp;·&nbsp; <a href="*|UNSUB|*" style="color:${C.muted};">Unsubscribe</a></td></tr>`,
};

/** The templates: each an ordered list of block names (brief §4). */
export const TEMPLATES = {
  property: ['wordmark', 'header', 'seButton', 'hero', 'openHouse', 'body', 'photoPair', 'stagedNote', 'seButton2', 'contact', 'agents', 'social', 'banner', 'footer'],
  iso: ['wordmark', 'isoBody', 'contact', 'agents', 'social', 'banner', 'footer'],
};

export const templateFor = (rec) => (KINDS[rec?.kind]?.property ? TEMPLATES.property : TEMPLATES.iso);

/** The agents on the blast (one or two), with a name. */
export function agentsOf(rec) {
  return (Array.isArray(rec?.agents) ? rec.agents : []).filter((a) => a && s(a.name)).slice(0, 2);
}

/** 5302282882 → 530.228.2882 (the house format); anything else as typed. */
export function formatPhone(v) {
  const d = s(v).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : s(v);
}

/** Which blocks show for this record: the preview's list of what's in and what's hidden. */
export function blocksShown(rec) {
  return templateFor(rec).map((name) => ({ name, shown: Boolean(BLOCKS[name](rec)) }));
}

/** The whole email. The preview and Mailchimp get exactly this. */
export function renderBlast(rec) {
  const rows = templateFor(rec).map((name) => BLOCKS[name](rec)).join('\n');
  const title = esc(s(rec?.copy?.subject) || 'Casa Blanca');
  const preview = s(rec?.copy?.preview);
  return `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head>
<meta charset="UTF-8"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style type="text/css">body{margin:0;padding:0;background:#f4f3f0;}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;}img{-ms-interpolation-mode:bicubic;}p{margin:0;}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;}@media only screen and (max-width:480px){.cb-wrap{width:100%!important;}}</style>
</head><body style="margin:0;padding:0;background:#f4f3f0;">
${preview ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(preview)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>` : ''}
<table width="100%" role="presentation" cellpadding="0" cellspacing="0" style="background:#f4f3f0;"><tbody><tr><td align="center" style="padding:24px 0;">
<table class="cb-wrap" width="600" role="presentation" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-collapse:collapse;"><tbody>
${rows}
</tbody></table>
</td></tr></tbody></table>
</body></html>`;
}

/* ───────────────────────────── naming (brief §9) ───────────────────────────── */

/** Campaign title: "LISTED: 65-60 Wetherole St #4L, Rego Park 1BR for $275K". ISO: "(AUTO) ISO: … | Agent". */
export function campaignTitle(rec) {
  const kind = KINDS[rec?.kind];
  if (!kind) return 'Studio blast';
  if (rec.kind === 'iso') return `(STUDIO) ${s(rec.copy?.subject) || 'ISO'} | ${agentsOf(rec).map((a) => a.name).join(' & ')}`;
  if (rec.kind === 'custom') return `CUSTOM: ${s(rec.copy?.subject) || addressLine(rec.listing) || 'request'}`;
  const l = rec.listing || {};
  const beds = /^studio$/i.test(s(l.beds)) ? 'Studio' : s(l.beds) ? s(l.beds).replace(/\D+$/, '') + 'BR' : '';
  const bits = [addressLine(l) + (s(l.neighborhood) ? ', ' + s(l.neighborhood) : ''), beds, s(l.price) ? 'for ' + priceShort(l.price) : ''].filter(Boolean);
  return `${kind.tag}: ${bits.join(' ')}`.slice(0, 100);
}

/* ───────────────────────────── the checks (brief §8.1) ───────────────────────────── */

export const SUBJECT_MAX = 90;

/**
 * What stops a blast from becoming a draft. Each problem is {field, message}; an empty list means
 * it can go. `now` is milliseconds, for the open house dates.
 */
export function checkBlast(rec, now = Date.now()) {
  const out = [];
  const add = (field, message) => out.push({ field, message });
  const kind = KINDS[rec?.kind];
  if (!kind) return [{ field: 'kind', message: 'Pick a blast type.' }];
  if (rec.kind === 'custom') {
    if (!s(rec.custom?.description)) add('custom.description', 'Describe what you need.');
    return out;
  }
  const agents = agentsOf(rec);
  if (!agents.length) add('agents', 'There is no agent on this blast.');
  agents.forEach((a, i) => {
    const who = i ? 'The co-agent' : 'You';
    if (!s(a.photo)) add(`agents.${i}.photo`, `${i ? a.name + ' has' : 'You have'} no headshot in the Studio. Contact Kimani to add one before this can go out.`);
    if (!/^[^\s@]+@casa-blanca\.com$/i.test(s(a.email))) add(`agents.${i}.email`, `${who} need${i ? 's' : ''} a @casa-blanca.com email.`);
    if (s(a.phone).replace(/\D/g, '').length < 10) add(`agents.${i}.phone`, `Add ${i ? a.name + "'s" : 'your'} phone number.`);
  });
  const subject = s(rec.copy?.subject);
  if (!subject) add('copy.subject', 'Add a subject line.');
  else if (subject.length > SUBJECT_MAX) add('copy.subject', `Shorten the subject line to ${SUBJECT_MAX} characters or fewer (it's ${subject.length}).`);
  if (!s(rec.copy?.preview)) add('copy.preview', 'Add preview text.');

  if (kind.property) {
    const l = rec.listing || {};
    if (!s(l.address)) add('listing.address', 'Add the address.');
    if (!priceNumber(l.price)) add('listing.price', 'Add the price.');
    if (rec.kind === 'pricedrop' && !priceNumber(l.oldPrice)) add('listing.oldPrice', 'Add the old price for a price drop.');
    if (rec.kind === 'pricedrop' && priceNumber(l.oldPrice) && priceNumber(l.price) && priceNumber(l.oldPrice) <= priceNumber(l.price)) add('listing.oldPrice', 'The old price should be higher than the new one.');
    if (rec.kind !== 'offmarket') {
      if (!s(l.url)) add('listing.url', 'Paste the StreetEasy link.');
      else if (!/^https:\/\/(www\.)?streeteasy\.com\/.+/i.test(s(l.url))) add('listing.url', "That doesn't look like a StreetEasy listing link.");
    }
    if (!chosenPhotos(rec).hero) add('photos', 'Pick a hero photo.');
    if (!s(rec.copy?.headline)) add('copy.headline', 'Add a headline.');
    if (!s(rec.copy?.body)) add('copy.body', 'Add the description.');
    const oh = openHouses(rec);
    if (rec.kind === 'openhouse' && !oh.length) add('openHouses', 'Add at least one open house date and time.');
    const today = new Date(now - 5 * 3600e3).toISOString().slice(0, 10); // New York's date, near enough
    oh.forEach((o, i) => {
      if (o.date < today) add(`openHouses.${i}`, `The open house on ${dayLabel(o.date)} is in the past.`);
      if (!s(o.start)) add(`openHouses.${i}`, `Add a start time for ${dayLabel(o.date)}.`);
    });
  } else {
    const iso = rec.iso || {};
    const crit = (Array.isArray(iso.criteria) ? iso.criteria : []).filter((c) => c && s(c.label) && s(c.value));
    if (!s(iso.intro) && !crit.length) add('iso', 'Write the request, then press Write it up.');
  }

  // Leftover brackets from a template or a draft: "[Neighborhood]", "[insert price]".
  const texts = [rec.copy?.subject, rec.copy?.preview, rec.copy?.headline, rec.copy?.body, rec.iso?.intro, rec.iso?.closing, rec.iso?.signoff,
    ...(Array.isArray(rec.iso?.criteria) ? rec.iso.criteria.flatMap((c) => [c?.label, c?.value]) : [])];
  if (texts.some((t) => /\[[^\]\n]{1,60}\]/.test(s(t)))) add('copy', 'Some text still has a [placeholder] in brackets.');
  return out;
}

/* ───────────────────────────── send times (brief §8.4) ───────────────────────────── */

/** The UTC offset of New York at this instant, in minutes (−300 or −240). */
export function nyOffsetMinutes(ms) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms));
  const g = (t) => Number(parts.find((x) => x.type === t)?.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}

/** A New York wall time ("2026-12-18", "09:45") as a UTC instant in ms. */
export function nyToUtc(date, hhmm) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  return guess - nyOffsetMinutes(guess) * 60000;
}

/** Rounds up to Mailchimp's quarter-hour slots. */
export const toSlot = (ms) => Math.ceil(ms / 900000) * 900000;

/**
 * The default send time: the next weekday at `time` (New York), at least 30 minutes away, so there's
 * time for the test. Returns ms.
 */
export function defaultSendTime(now, time = '09:45') {
  for (let i = 0; i < 8; i++) {
    const day = new Date(now + i * 86400e3 + nyOffsetMinutes(now) * 60000).toISOString().slice(0, 10);
    const at = nyToUtc(day, time);
    const dow = new Date(at + nyOffsetMinutes(at) * 60000).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (at - now >= 30 * 60000) return at;
  }
  return toSlot(now + 3600e3);
}
