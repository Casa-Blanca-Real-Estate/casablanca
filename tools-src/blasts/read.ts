// Reading a StreetEasy listing for a blast (brief §5.1): the facts, the full description, and the
// photos as URLs (nothing downloaded or uploaded). StreetEasy's photos live on photos.zillowstatic.com;
// the same URL ending in .jpg instead of .webp is a 1199×800 JPG (tested 2026-12-17), which every
// mail client shows. The query string is dropped.
//
// The same Firecrawl read the carousel tools use (netlify/functions/streeteasy-import-background.mjs),
// with the same guard: an extract whose address isn't on the page was made up, and is refused.
import { addressOnPage, EXPAND_ACTIONS, NOT_A_LISTING_PROMPT, pageTextOf } from '../../netlify/functions/_listing.mjs';
import type { Fetch } from './mailchimp.ts';

export interface ListingRead {
  url: string;
  address: string; unit: string; neighborhood: string; borough: string;
  price: string; beds: string; baths: string; sqft: string; propertyType: string; monthlies: string;
  description: string;
  /** The page says some photos are virtually staged. */
  stagedOnPage: boolean;
  photos: string[];
}

const SCHEMA = {
  type: 'object',
  properties: {
    address: { type: 'string', description: 'Street address WITHOUT the unit, no city/state/ZIP. E.g. "65-60 Wetherole St".' },
    unit: { type: 'string', description: 'Apartment/unit only, without "#". E.g. "4L". Empty for a whole house.' },
    neighborhood: { type: 'string', description: 'NYC neighborhood, title case.' },
    borough: { type: 'string', description: 'Manhattan, Brooklyn, Queens, Bronx or Staten Island.' },
    price: { type: 'string', description: 'Asking price, digits only, e.g. "275000". For a rental, the monthly rent.' },
    beds: { type: 'string', description: 'Bedroom count, digits or "Studio".' },
    baths: { type: 'string', description: 'Bathroom count, digits, may be decimal.' },
    sqft: { type: 'string', description: 'Interior square feet, digits with commas. Empty if not shown.' },
    propertyType: { type: 'string', description: 'Condo, Co-op, Townhouse, Multi-family, Rental unit, etc.' },
    monthlies: { type: 'string', description: 'Maintenance or common charges plus taxes per month as shown, e.g. "$1,204/mo maintenance". Empty if none.' },
    description: { type: 'string', description: 'The COMPLETE "About" description, every paragraph, including text behind "read more".' },
    virtuallyStaged: { type: 'boolean', description: 'True if the page or its photos say some photos are virtually staged.' },
    photos: { type: 'array', items: { type: 'string' }, description: 'URLs of the listing\'s PROPERTY photos in gallery order. Never logos, icons, agent headshots, maps, floor plans or ads.' },
  },
};

const PROMPT = 'Extract this StreetEasy listing. Read beds/baths/sqft from the key details row. ' +
  'description: the complete "About" text, every paragraph. photos: the real property photographs of the gallery, in order. ' +
  'If a field is not on the page, leave it empty; do not guess.' + NOT_A_LISTING_PROMPT;

const WALL = /(pardon our interruption|access to this page has been denied|verify (you are|you're) (a )?human|are you a human|press & hold|perimeterx|px-captcha|\bcaptcha\b)/i;
const JUNK = /(logo|sprite|favicon|\bicon\b|\/icons?\/|placeholder|avatar|headshot|\bmap\b|\bads?\b|advert|badge|pixel|\.svg(\?|$))/i;

/**
 * A listing photo URL as the email uses it: a StreetEasy photo at its largest size, as a JPG, with no
 * query string; any other https image as given, without its query string.
 */
export function emailPhotoUrl(raw: string): string | null {
  const u = raw.trim();
  if (!/^https:\/\//i.test(u) || JUNK.test(u)) return null;
  const bare = u.split(/[?#]/)[0]!;
  const zillow = bare.match(/^https:\/\/photos\.zillowstatic\.com\/fp\/([a-f0-9]+)-[a-z0-9_]+\.(webp|jpe?g|png)$/i);
  if (zillow) return `https://photos.zillowstatic.com/fp/${zillow[1]}-se_extra_large_1500_800.jpg`;
  return /\.(jpe?g|png|webp|gif)$/i.test(bare) ? bare.replace(/\.webp$/i, '.jpg') : bare;
}

export class ReadError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F<>]/g, '').trim().slice(0, max) : '');

/** One Firecrawl read, with one retry when StreetEasy walls it (the comp report's CR-10 rule). */
export async function readListing(url: string, apiKey: string, fetchFn: Fetch = fetch): Promise<ListingRead> {
  if (!/^https:\/\/(www\.)?streeteasy\.com\/.+/i.test(url)) throw new ReadError('not_streeteasy', "That doesn't look like a StreetEasy listing link.");
  let last: ReadError | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await readOnce(url, apiKey, fetchFn);
    } catch (e) {
      if (e instanceof ReadError && e.code === 'blocked' && attempt === 0) { last = e; continue; }
      throw e;
    }
  }
  throw last ?? new ReadError('failed', 'The read failed.');
}

async function readOnce(url: string, apiKey: string, fetchFn: Fetch): Promise<ListingRead> {
  const res = await fetchFn('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url, formats: [{ type: 'json', schema: SCHEMA, prompt: PROMPT }, 'markdown'], onlyMainContent: true,
      actions: EXPAND_ACTIONS, timeout: 90000, maxAge: 0, proxy: 'enhanced', blockAds: true,
    }),
  });
  const j = (await res.json().catch(() => null)) as { success?: boolean; error?: string; data?: Record<string, unknown> } | null;
  if (!res.ok || !j || j.success === false) throw new ReadError('failed', `StreetEasy couldn't be read (${str(j?.error, 200) || 'HTTP ' + res.status}).`);
  const data = (j.data ?? {}) as { json?: Record<string, unknown>; markdown?: string; metadata?: Record<string, unknown> };
  const ex = data.json ?? {};
  const text = pageTextOf(url, data) as string;
  if (WALL.test(text.slice(0, 4000))) throw new ReadError('blocked', 'StreetEasy asked to verify a human. Try again in a minute, or fill the details in by hand.');
  const address = str(ex.address);
  if (!address || !addressOnPage(address, text)) throw new ReadError('not_listing', 'No listing could be read from that page. Check it is a single StreetEasy listing.');
  const seen = new Set<string>();
  const photos = (Array.isArray(ex.photos) ? ex.photos : [])
    .map((p) => (typeof p === 'string' ? emailPhotoUrl(p) : null))
    .filter((p): p is string => Boolean(p) && !seen.has(p!) && Boolean(seen.add(p!)))
    .slice(0, 30);
  return {
    url, address, unit: str(ex.unit, 20).replace(/^#/, ''), neighborhood: str(ex.neighborhood, 80), borough: str(ex.borough, 40),
    price: str(ex.price, 30), beds: str(ex.beds, 10), baths: str(ex.baths, 10), sqft: str(ex.sqft, 12),
    propertyType: str(ex.propertyType, 40), monthlies: str(ex.monthlies, 80), description: str(ex.description, 8000),
    stagedOnPage: ex.virtuallyStaged === true || /virtual(ly)? stag/i.test(text), photos,
  };
}
