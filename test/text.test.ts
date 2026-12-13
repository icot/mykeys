import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAgo } from '../src/shared/text.ts';

test('formatAgo rounds down to minutes, hours or days', () => {
  assert.equal(formatAgo(0), 'now');
  assert.equal(formatAgo(59_000), 'now');
  assert.equal(formatAgo(5 * 60_000 + 30_000), '5m');
  assert.equal(formatAgo(59 * 60_000), '59m');
  assert.equal(formatAgo(2 * 3600_000 + 59 * 60_000), '2h');
  assert.equal(formatAgo(25 * 3600_000), '1d');
});
