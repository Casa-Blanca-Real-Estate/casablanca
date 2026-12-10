// The comp report's copy of netlify/functions/_listing.mjs, which the carousel imports use; keep both in step.

// Firecrawl's JSON extract is an LLM. Pointed at a page with no listing on it, it fills the schema
// anyway, often with the schema's own examples ("71 Bleecker St", "Tribeca"). So a read only counts
// when the address it claims is actually on the page: its street number and a word of its street
// name have to appear in the page's text, title or link.

const ORDINALS: Record<string, string> = {
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th',
  seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th', eleventh: '11th', twelfth: '12th',
};
const GENERIC = new Set([
  'e', 'w', 'n', 's', 'east', 'west', 'north', 'south', 'st', 'street', 'ave', 'avenue', 'av', 'pl', 'place',
  'rd', 'road', 'blvd', 'boulevard', 'dr', 'drive', 'ln', 'lane', 'ter', 'terrace', 'sq', 'square', 'pkwy',
  'parkway', 'ct', 'court', 'apt', 'unit', 'ph', 'the', 'of', 'and', 'at',
]);

function norm(s: unknown): string {
  return ' ' + String(s ?? '').toLowerCase()
    .replace(/[^a-z0-9#]+/g, ' ')
    .replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\b/g, (m) => ORDINALS[m]!)
    .replace(/\s+/g, ' ').trim() + ' ';
}

/** True when the extract's address shows on the page (or the extract claims no address). */
export function addressOnPage(address: unknown, pageText: string): boolean {
  const words = norm(address).trim().split(' ').filter((w) => w && !w.startsWith('#'));
  if (!words.length) return true;
  const page = norm(pageText);
  const num = /^\d/.test(words[0]!) ? words[0]! : null;
  const street = words.slice(num ? 1 : 0).filter((w) => !GENERIC.has(w) && !/^\d+[a-z]?$/.test(w));
  if (num && !page.includes(` ${num} `)) return false;
  return !street.length || street.some((w) => page.includes(` ${w} `));
}

/** Everything a read can check an address against: the page's text, its title and description, and the link. */
export function pageTextOf(url: string, data: { markdown?: unknown; metadata?: Record<string, unknown> } | null | undefined): string {
  const meta = data?.metadata ?? {};
  return [data?.markdown, meta.title, meta.ogTitle, meta.description, meta.ogDescription, meta.sourceURL, meta.url, url]
    .filter((v): v is string => typeof v === 'string').join(' ');
}

// StreetEasy shows the first lines of a description with a "Read more" toggle. Clicking it before the
// extract runs puts the whole text on the page. The script never throws, and it skips links that go
// somewhere else ("See more listings in Tribeca"), so it can't navigate away or fail the read.
export const EXPAND_SCRIPT = `(() => {
  let n = 0;
  try {
    const re = /^(read|see|show|view) (more|full description)\\b/i;
    for (const el of document.querySelectorAll('button, [role="button"], a, span')) {
      const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (!t || t.length > 30 || !re.test(t)) continue;
      if (el.tagName === 'SPAN' && el.parentElement && el.parentElement.closest('button, [role="button"], a')) continue;
      if (el.tagName === 'A') { const h = el.getAttribute('href') || ''; if (h && h !== '#' && !h.startsWith('#')) continue; }
      el.click(); n++;
    }
  } catch (e) {}
  return n;
})()`;

/** Firecrawl actions: let the page render, open every "Read more", let the text land. */
export const EXPAND_ACTIONS: Array<Record<string, unknown>> = [
  { type: 'wait', milliseconds: 1500 },
  { type: 'executeJavascript', script: EXPAND_SCRIPT },
  { type: 'wait', milliseconds: 800 },
];

export const NOT_A_LISTING_PROMPT =
  ' If this page is not a single property listing (a search page, an error page, or anything else), ' +
  'return every field empty. Never fill a field with an example from these instructions.';
