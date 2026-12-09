// The made-up-listing guard: an extract only counts when its address is on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressOnPage, EXPAND_ACTIONS, pageTextOf } from './listing-guard.ts';
// @ts-expect-error: plain JS, no types
import { EXPAND_SCRIPT as JS_SCRIPT, addressOnPage as jsAddressOnPage } from '../../../netlify/functions/_listing.mjs';

test('a real listing’s address is found, however the page spells it', () => {
  assert.equal(addressOnPage('200 Chambers Street', '# 200 Chambers Street #10A\n\nSold'), true);
  assert.equal(addressOnPage('304 East 73rd Street #1C', '304 E 73rd St #1C, Upper East Side'), true);
  assert.equal(addressOnPage('1 Fifth Avenue', 'One bedroom at 1 5th Ave #4B'), true);
  assert.equal(addressOnPage('135-137 W 4th St', 'Listing: 135 West 4th Street'), true);
  // The link's slug counts, when the page's own text leaves the address out.
  assert.equal(addressOnPage('200 Chambers Street', pageTextOf('https://streeteasy.com/building/200-chambers-street-new_york/10a', { markdown: 'Sold for $4,650,000' })), true);
  assert.equal(addressOnPage('', 'anything'), true, 'no address claimed, nothing to check');
});

test('an address that isn’t on the page is refused: the extract made it up', () => {
  const noListing = pageTextOf('https://streeteasy.com/for-sale/nyc', { markdown: '# NYC Apartments for Sale\n\n1,204 results', metadata: { title: 'NYC Real Estate | StreetEasy' } });
  assert.equal(addressOnPage('71 Bleecker St #2E', noListing), false);
  assert.equal(addressOnPage('200 Chambers Street', '# 20 Chambers Street #3'), false, 'a different number');
  assert.equal(addressOnPage('200 Chambers Street', '# 200 Water Street'), false, 'a different street');
});

test('the carousels’ copy and the comp report’s agree', () => {
  for (const [a, page] of [['71 Bleecker St', 'nothing here'], ['1 Fifth Avenue', '1 5th Ave'], ['200 Chambers Street', '200 chambers st']] as const) {
    assert.equal(jsAddressOnPage(a, page), addressOnPage(a, page), a);
  }
  assert.equal(EXPAND_ACTIONS[1]!.script, JS_SCRIPT);
});

test('the Read more script clicks toggles, skips links that leave, and never throws', () => {
  const clicked: string[] = [];
  const el = (tagName: string, text: string, href?: string, inButton = false) => ({ tagName, innerText: text, getAttribute: () => href ?? null, parentElement: { closest: () => (inButton ? {} : null) }, click: () => clicked.push(`${tagName} ${text}`) });
  const els = [el('BUTTON', 'Read more'), el('SPAN', 'Read more', undefined, true), el('A', 'See more listings in Tribeca', '/for-sale/tribeca'), el('A', 'Show more', '#'), el('BUTTON', 'Contact agent'), el('SPAN', 'Read more about this building and its amenities today')];
  const n = new Function('document', `return ${JS_SCRIPT};`)({ querySelectorAll: () => els });
  assert.equal(n, 2);
  assert.deepEqual(clicked, ['BUTTON Read more', 'A Show more'], 'the button once, not again through its label');
  assert.equal(new Function('document', `return ${JS_SCRIPT};`)({ querySelectorAll: () => { throw new Error('no DOM'); } }), 0);
});
