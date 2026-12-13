// Tabs closed in this Safari session, newest first. `X` reopens the newest;
// Ctrl-R in the tab switcher searches all of them. Safari has no sessions
// API, so the background keeps this list itself. Its length is capped by the
// closedTabsMax setting.

import type { ClosedTab } from '../shared/messages.ts';

export type { ClosedTab };

const SKIP = /^(about:|safari-web-extension:|favorites:|$)/;

/**
 * Returns a new stack with `tab` on top, any older entry for the same URL
 * removed and at most `max` entries, or a copy of the stack (capped) if the
 * URL is not worth reopening.
 */
export function pushClosed(stack: readonly ClosedTab[], tab: ClosedTab, max: number): ClosedTab[] {
  if (SKIP.test(tab.url)) return stack.slice(0, max);
  return [tab, ...stack.filter((t) => t.url !== tab.url)].slice(0, max);
}

/**
 * Reads a closed list from storage: drops entries without a URL, fills
 * fields that older versions did not save (0.2.x had no title, tabId or
 * closedAt) and caps the list at `max`.
 */
export function restoreClosedList(raw: unknown, max: number): ClosedTab[] {
  if (!Array.isArray(raw)) return [];
  const list: ClosedTab[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const t = item as Partial<ClosedTab>;
    if (typeof t.url !== 'string') continue;
    list.push({
      ...t,
      url: t.url,
      title: typeof t.title === 'string' ? t.title : '',
      tabId: typeof t.tabId === 'number' ? t.tabId : -1,
      windowId: typeof t.windowId === 'number' ? t.windowId : -1,
      index: typeof t.index === 'number' ? t.index : 0,
      closedAt: typeof t.closedAt === 'number' ? t.closedAt : 0,
    });
  }
  return list.slice(0, max);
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
