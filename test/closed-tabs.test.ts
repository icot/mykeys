import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type ClosedTab, popClosed, pushClosed, removeClosed, restoreClosedList, touchMru } from '../src/background/closed-tabs.ts';

function closed(url: string, tabId = 1, closedAt = 1000): ClosedTab {
  return { tabId, url, title: url, windowId: 1, index: 0, closedAt };
}

test('push and pop are last-in first-out', () => {
  let stack = pushClosed([], closed('https://a'), 500);
  stack = pushClosed(stack, closed('https://b'), 500);
  const { tab, rest } = popClosed(stack);
  assert.equal(tab?.url, 'https://b');
  assert.equal(rest.length, 1);
});

test('blank and internal pages are skipped', () => {
  assert.deepEqual(pushClosed([], closed('about:blank'), 500), []);
  assert.deepEqual(pushClosed([], closed(''), 500), []);
});

test('closing a URL again replaces its older entry', () => {
  let stack = pushClosed([], closed('https://a', 1, 1000), 500);
  stack = pushClosed(stack, closed('https://b', 2, 2000), 500);
  stack = pushClosed(stack, closed('https://a', 3, 3000), 500);
  assert.deepEqual(
    stack.map((t) => [t.url, t.tabId]),
    [
      ['https://a', 3],
      ['https://b', 2],
    ],
  );
});

test('the stack keeps at most max entries, newest first', () => {
  let stack: ClosedTab[] = [];
  for (let i = 0; i < 15; i++) stack = pushClosed(stack, closed(`https://${i}`, i), 10);
  assert.equal(stack.length, 10);
  assert.equal(stack[0]!.url, 'https://14');
  assert.deepEqual(pushClosed(stack, closed('https://new'), 0), []);
  // A lower max also applies when the pushed URL is skipped.
  assert.equal(pushClosed(stack, closed('about:blank'), 3).length, 3);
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

test('restoreClosedList fills fields older versions did not save, drops bad entries and caps', () => {
  assert.deepEqual(restoreClosedList(undefined, 500), []);
  assert.deepEqual(restoreClosedList({ not: 'a list' }, 500), []);
  const raw = [{ url: 'https://old', windowId: 2, index: 4 }, null, { title: 'no url' }, closed('https://new', 7, 5000)];
  assert.deepEqual(restoreClosedList(raw, 500), [
    { url: 'https://old', title: '', tabId: -1, windowId: 2, index: 4, closedAt: 0 },
    closed('https://new', 7, 5000),
  ]);
  assert.equal(restoreClosedList(raw, 1).length, 1);
});

test('touchMru moves a tab to the front', () => {
  assert.deepEqual(touchMru([3, 2, 1], 1), [1, 3, 2]);
  assert.deepEqual(touchMru([3, 2], 9), [9, 3, 2]);
});
