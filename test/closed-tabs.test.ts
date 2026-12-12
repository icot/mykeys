import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CLOSED_TABS, popClosed, pushClosed, touchMru } from '../src/background/closed-tabs.ts';

test('push and pop are last-in first-out', () => {
  let stack = pushClosed([], { url: 'https://a', windowId: 1, index: 0 });
  stack = pushClosed(stack, { url: 'https://b', windowId: 1, index: 1 });
  const { tab, rest } = popClosed(stack);
  assert.equal(tab?.url, 'https://b');
  assert.equal(rest.length, 1);
});

test('blank and internal pages are skipped', () => {
  assert.deepEqual(pushClosed([], { url: 'about:blank', windowId: 1, index: 0 }), []);
  assert.deepEqual(pushClosed([], { url: '', windowId: 1, index: 0 }), []);
});

test('stack is capped', () => {
  let stack: ReturnType<typeof pushClosed> = [];
  for (let i = 0; i < MAX_CLOSED_TABS + 5; i++) stack = pushClosed(stack, { url: `https://${i}`, windowId: 1, index: i });
  assert.equal(stack.length, MAX_CLOSED_TABS);
  assert.equal(stack[0]!.url, `https://${MAX_CLOSED_TABS + 4}`);
});

test('pop on empty stack', () => {
  assert.equal(popClosed([]).tab, undefined);
});

test('touchMru moves a tab to the front', () => {
  assert.deepEqual(touchMru([3, 2, 1], 1), [1, 3, 2]);
  assert.deepEqual(touchMru([3, 2], 9), [9, 3, 2]);
});
