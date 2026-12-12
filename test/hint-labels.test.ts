import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hintLabels } from '../src/content/hint-labels.ts';

for (const n of [0, 1, 5, 15, 16, 225, 226, 1000]) {
  test(`${n} labels over 15 chars are unique, equal length, prefix-free`, () => {
    const labels = hintLabels(n, 'asdfgqwertzxcvb');
    assert.equal(labels.length, n);
    assert.equal(new Set(labels).size, n);
    const lengths = new Set(labels.map((l) => l.length));
    assert.ok(lengths.size <= 1);
    for (const a of labels) for (const b of labels) if (a !== b) assert.ok(!b.startsWith(a));
  });
}

test('label length grows with count', () => {
  assert.equal(hintLabels(15, 'asdfgqwertzxcvb')[0]!.length, 1);
  assert.equal(hintLabels(16, 'asdfgqwertzxcvb')[0]!.length, 2);
  assert.equal(hintLabels(226, 'asdfgqwertzxcvb')[0]!.length, 3);
});
