// Tabs closed in this Safari session, newest first. `X` reopens the newest;
// Ctrl-R in the tab switcher searches all of them. Safari has no sessions
// API, so the background keeps this list itself.

import type { ClosedTab } from '../shared/messages.ts';

export type { ClosedTab };

export const MAX_CLOSED_TABS = 100;

const SKIP = /^(about:|safari-web-extension:|favorites:|$)/;

/**
 * Returns a new stack with `tab` on top and any older entry for the same URL
 * removed, or a copy of the stack if the URL is not worth reopening.
 */
export function pushClosed(stack: readonly ClosedTab[], tab: ClosedTab): ClosedTab[] {
  if (SKIP.test(tab.url)) return [...stack];
  return [tab, ...stack.filter((t) => t.url !== tab.url)].slice(0, MAX_CLOSED_TABS);
}

/** Returns the top tab and the remaining stack. */
export function popClosed(stack: readonly ClosedTab[]): { tab: ClosedTab | undefined; rest: ClosedTab[] } {
  const [tab, ...rest] = stack;
  return { tab, rest };
}

/** Returns the entry for `tabId` closed at `closedAt`, and the stack without it. */
export function removeClosed(
  stack: readonly ClosedTab[],
  tabId: number,
  closedAt: number,
): { tab: ClosedTab | undefined; rest: ClosedTab[] } {
  const i = stack.findIndex((t) => t.tabId === tabId && t.closedAt === closedAt);
  if (i === -1) return { tab: undefined, rest: [...stack] };
  return { tab: stack[i], rest: [...stack.slice(0, i), ...stack.slice(i + 1)] };
}

/** Moves `tabId` to the front of the most-recently-used list. */
export function touchMru(mru: readonly number[], tabId: number): number[] {
  return [tabId, ...mru.filter((id) => id !== tabId)];
}
