// Hubert's step guides: a past step's note folds (Kimani, 2026-12-04).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askPlaceholder, pastStep, reachedGuides } from './guides.ts';

test('a step is past once the agent is on a later one; one comp at a time is part of Sort', () => {
  assert.equal(pastStep('home', 'comps'), true);
  assert.equal(pastStep('comps', 'comps'), false);
  assert.equal(pastStep('sort', 'review'), false);
  assert.equal(pastStep('review', 'sort'), false);
  assert.equal(pastStep('sort', 'gate'), true);
  assert.equal(pastStep('send', 'findings'), false, 'going back opens the later step’s note again');
  assert.equal(pastStep('home', null), false);
});

test('the guides reached, oldest first', () => {
  const g = reachedGuides({ sort: '2026-12-04T10:05:00Z', home: '2026-12-04T10:00:00Z' }, 'buyer');
  assert.deepEqual(g.map((x) => x.step), ['home', 'sort']);
});

test('the chat box asks about the step the agent is on', () => {
  assert.equal(askPlaceholder('send'), 'Ask Hubert about the email…');
  assert.equal(askPlaceholder('sort'), 'Ask Hubert about the comps…');
  assert.equal(askPlaceholder(null), 'Ask Hubert about the listings…');
});
