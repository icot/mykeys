// Stack of recently closed tabs, used by `X` when Safari has no sessions API.

export interface ClosedTab {
  url: string;
  windowId: number;
  index: number;
}

export const MAX_CLOSED_TABS = 25;

const SKIP = /^(about:|safari-web-extension:|favorites:|$)/;

/** Returns a new stack with `tab` on top, or the same stack if the URL is not worth reopening. */
export function pushClosed(stack: readonly ClosedTab[], tab: ClosedTab): ClosedTab[] {
  if (SKIP.test(tab.url)) return [...stack];
  return [tab, ...stack].slice(0, MAX_CLOSED_TABS);
}

/** Returns the top tab and the remaining stack. */
export function popClosed(stack: readonly ClosedTab[]): { tab: ClosedTab | undefined; rest: ClosedTab[] } {
  const [tab, ...rest] = stack;
  return { tab, rest };
}

/** Moves `tabId` to the front of the most-recently-used list. */
export function touchMru(mru: readonly number[], tabId: number): number[] {
  return [tabId, ...mru.filter((id) => id !== tabId)];
}
