import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type ClosedTab, MAX_CLOSED_TABS, popClosed, pushClosed, removeClosed, touchMru } from '../src/background/closed-tabs.ts';

function closed(url: string, tabId = 1, closedAt = 1000): ClosedTab {
  return { tabId, url, title: url, windowId: 1, index: 0, closedAt };
}

test('push and pop are last-in first-out', () => {
  let stack = pushClosed([], closed('https://a'));
  stack = pushClosed(stack, closed('https://b'));
  const { tab, rest } = popClosed(stack);
  assert.equal(tab?.url, 'https://b');
  assert.equal(rest.length, 1);
});

test('blank and internal pages are skipped', () => {
  assert.deepEqual(pushClosed([], closed('about:blank')), []);
  assert.deepEqual(pushClosed([], closed('')), []);
});

test('closing a URL again replaces its older entry', () => {
  let stack = pushClosed([], closed('https://a', 1, 1000));
  stack = pushClosed(stack, closed('https://b', 2, 2000));
  stack = pushClosed(stack, closed('https://a', 3, 3000));
  assert.deepEqual(
    stack.map((t) => [t.url, t.tabId]),
    [
      ['https://a', 3],
      ['https://b', 2],
    ],
  );
});

test('stack is capped', () => {
  assert.equal(MAX_CLOSED_TABS, 100);
  let stack: ClosedTab[] = [];
  for (let i = 0; i < MAX_CLOSED_TABS + 5; i++) stack = pushClosed(stack, closed(`https://${i}`, i));
  assert.equal(stack.length, MAX_CLOSED_TABS);
  assert.equal(stack[0]!.url, `https://${MAX_CLOSED_TABS + 4}`);
});

test('pop on empty stack', () => {
  assert.equal(popClosed([]).tab, undefined);
});

test('removeClosed takes out the entry with that tab id and close time', () => {
  const stack = [closed('https://c', 3, 3000), closed('https://b', 2, 2000), closed('https://a', 1, 1000)];
  const { tab, rest } = removeClosed(stack, 2, 2000);
  assert.equal(tab?.url, 'https://b');
  assert.deepEqual(
    rest.map((t) => t.url),
    ['https://c', 'https://a'],
  );
  assert.equal(removeClosed(stack, 2, 9999).tab, undefined);
  assert.equal(removeClosed(stack, 2, 9999).rest.length, 3);
});

test('touchMru moves a tab to the front', () => {
  assert.deepEqual(touchMru([3, 2, 1], 1), [1, 3, 2]);
  assert.deepEqual(touchMru([3, 2], 9), [9, 3, 2]);
});
