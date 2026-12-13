import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../src/shared/tab-switcher-view.ts';

test('a query without % searches tabs', () => {
  assert.deepEqual(parseQuery('docs'), { open: false, text: 'docs' });
  assert.deepEqual(parseQuery(''), { open: false, text: '' });
});

test('% at the start opens the rest of the text', () => {
  assert.deepEqual(parseQuery('%docs'), { open: true, text: 'docs' });
  assert.deepEqual(parseQuery('% docs'), { open: true, text: 'docs' });
  assert.deepEqual(parseQuery('  % two words '), { open: true, text: 'two words' });
  assert.deepEqual(parseQuery('%'), { open: true, text: '' });
});

test('% elsewhere in the query is searched for', () => {
  assert.deepEqual(parseQuery('100%'), { open: false, text: '100%' });
});
