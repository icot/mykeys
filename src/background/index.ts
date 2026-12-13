// Background service worker: tab operations the content script cannot do.
//
// Safari can stop the worker when idle, so the most-recently-used order, the
// closed-tab stack and the last known URL and title of each tab are kept in
// browser.storage.session (cleared when Safari quits).

import { buildKeymap } from '../shared/keymap-parse.ts';
import { type Message, type TabInfo, type TabList, isMessage } from '../shared/messages.ts';
import { STORAGE_KEYS, loadConfig } from '../shared/storage.ts';
import { type ClosedTab, popClosed, pushClosed, removeClosed, restoreClosedList, touchMru } from './closed-tabs.ts';

interface KnownTab {
  url: string;
  title: string;
  favIconUrl?: string;
  windowId: number;
  index: number;
}

interface State {
  mru: number[];
  tabs: Record<string, KnownTab>;
  /** Newest first, at most closedMax entries. */
  closed: ClosedTab[];
  /** The closedTabsMax setting. */
  closedMax: number;
}

// Two storage.session keys, so the closed list (up to 5000 entries) is only
// written when a tab is closed or reopened, not on every tab switch or title
// change.
const STATE_KEY = 'state'; // { mru, tabs }
const CLOSED_KEY = 'closed'; // ClosedTab[]

const session = browser.storage.session as browser.storage.StorageArea | undefined;
let statePromise: Promise<State> | null = null;

async function closedTabsMax(): Promise<number> {
  const { keymapText } = await loadConfig();
  return buildKeymap(keymapText).keymap.settings.closedTabsMax;
}

async function loadState(): Promise<State> {
  const [stored, closedMax] = await Promise.all([
    session ? session.get([STATE_KEY, CLOSED_KEY]) : ({} as Record<string, unknown>),
    closedTabsMax(),
  ]);
  const saved = stored[STATE_KEY] as { mru?: number[]; tabs?: Record<string, KnownTab>; closed?: unknown } | undefined;
  const state: State = {
    mru: saved?.mru ?? [],
    tabs: saved?.tabs ?? {},
    // 0.3.0 and earlier kept the closed list inside STATE_KEY.
    closed: restoreClosedList(stored[CLOSED_KEY] ?? saved?.closed, closedMax),
    closedMax,
  };
  // Move a list found under STATE_KEY now; the next update() overwrites it.
  if (session && stored[CLOSED_KEY] === undefined && state.closed.length > 0) {
    await session.set({ [CLOSED_KEY]: state.closed });
  }
  for (const tab of await browser.tabs.query({})) {
    if (tab.id !== undefined) state.tabs[tab.id] = known(tab);
  }
  return state;
}

function getState(): Promise<State> {
  statePromise ??= loadState();
  return statePromise;
}

/** Changes the MRU order or the known tabs and saves them. */
async function update(fn: (s: State) => void): Promise<void> {
  const state = await getState();
  fn(state);
  if (session) await session.set({ [STATE_KEY]: { mru: state.mru, tabs: state.tabs } });
}

/** Replaces the closed list with `fn(list, closedMax)` and saves it. */
async function updateClosed(fn: (closed: ClosedTab[], max: number) => ClosedTab[]): Promise<void> {
  const state = await getState();
  state.closed = fn(state.closed, state.closedMax);
  if (!session) return;
  try {
    await session.set({ [CLOSED_KEY]: state.closed });
  } catch (error) {
    // Most likely over the storage quota: keep the newer half.
    console.warn('mykeys: could not save the closed-tab list; keeping the newer half', error);
    state.closed = state.closed.slice(0, Math.floor(state.closed.length / 2));
    await session.set({ [CLOSED_KEY]: state.closed }).catch(() => {});
  }
}

// A changed closedTabsMax applies right away; a lower value drops the oldest entries.
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(STORAGE_KEYS.keymapText in changes)) return;
  void (async () => {
    const [state, max] = await Promise.all([getState(), closedTabsMax()]);
    state.closedMax = max;
    if (state.closed.length > max) await updateClosed((closed) => closed.slice(0, max));
  })();
});

function known(tab: browser.tabs.Tab): KnownTab {
  return { url: tab.url ?? '', title: tab.title ?? '', favIconUrl: tab.favIconUrl, windowId: tab.windowId ?? -1, index: tab.index };
}

browser.tabs.onActivated.addListener(({ tabId }) => {
  void update((s) => {
    s.mru = touchMru(s.mru, tabId);
  });
});

browser.tabs.onCreated.addListener((tab) => {
  if (tab.id === undefined) return;
  const id = tab.id;
  void update((s) => {
    s.tabs[id] = known(tab);
  });
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url === undefined && changeInfo.title === undefined && changeInfo.favIconUrl === undefined) return;
  void update((s) => {
    s.tabs[tabId] = known(tab);
  });
});

browser.tabs.onRemoved.addListener((tabId, removeInfo) => {
  const closedAt = Date.now();
  let tab: KnownTab | undefined;
  void update((s) => {
    tab = s.tabs[tabId];
    delete s.tabs[tabId];
    s.mru = s.mru.filter((id) => id !== tabId);
  }).then(() => {
    if (!tab) return;
    const entry: ClosedTab = { ...tab, tabId, windowId: removeInfo.windowId, closedAt };
    return updateClosed((closed, max) => pushClosed(closed, entry, max));
  });
});

/**
 * The tab a message came from. Safari may leave sender.tab unset for
 * extension pages (the settings page, the popup); use the active tab of the
 * focused window then.
 */
async function senderTab(sender: browser.runtime.MessageSender): Promise<browser.tabs.Tab | undefined> {
  if (sender.tab) return sender.tab;
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function currentWindowId(sender: browser.runtime.MessageSender): Promise<number | null> {
  if (sender.tab?.windowId !== undefined) return sender.tab.windowId;
  const win = await browser.windows.getLastFocused();
  return win.id ?? null;
}

async function listTabs(sender: browser.runtime.MessageSender): Promise<TabList> {
  const [tabs, state, windowId] = await Promise.all([browser.tabs.query({}), getState(), currentWindowId(sender)]);
  const rank = new Map(state.mru.map((id, i) => [id, i]));
  const infos: TabInfo[] = [];
  for (const t of tabs) {
    if (t.id === undefined || t.windowId === undefined) continue;
    const isCurrent = t.active && t.windowId === windowId;
    infos.push({
      id: t.id,
      windowId: t.windowId,
      title: t.title ?? '',
      url: t.url ?? '',
      favIconUrl: t.favIconUrl,
      active: t.active,
      // The current tab always ranks first, even if the worker missed its activation.
      mru: isCurrent ? -1 : (rank.get(t.id) ?? 1000 + t.index),
    });
  }
  return { tabs: infos, currentWindowId: windowId, closed: state.closed };
}

async function activateRelative(sender: browser.runtime.MessageSender, delta: number): Promise<void> {
  const current = await senderTab(sender);
  if (!current) return;
  const tabs = (await browser.tabs.query({ windowId: current.windowId })).sort((a, b) => a.index - b.index);
  const i = tabs.findIndex((t) => t.id === current.id);
  const n = tabs.length;
  const target = tabs[(((i + delta) % n) + n) % n];
  if (target?.id !== undefined) await browser.tabs.update(target.id, { active: true });
}

/** Opens a closed tab again in its old window and position, if they still exist. */
async function restoreTab(tab: ClosedTab): Promise<void> {
  try {
    await browser.tabs.create({ url: tab.url, windowId: tab.windowId, index: tab.index });
  } catch {
    await browser.tabs.create({ url: tab.url });
  }
}

/** X: reopens the most recently closed tab. */
async function reopen(): Promise<void> {
  let tab: ClosedTab | undefined;
  await updateClosed((closed) => {
    const popped = popClosed(closed);
    tab = popped.tab;
    return popped.rest;
  });
  if (tab) await restoreTab(tab);
}

/** Ctrl-R in the tab switcher: reopens one entry of the closed-tab list. */
async function restoreClosed(tabId: number, closedAt: number): Promise<void> {
  let tab: ClosedTab | undefined;
  await updateClosed((closed) => {
    const removed = removeClosed(closed, tabId, closedAt);
    tab = removed.tab;
    return removed.rest;
  });
  if (tab) await restoreTab(tab);
}

async function openUrl(sender: browser.runtime.MessageSender, url: string, where: 'current' | 'new' | 'background'): Promise<void> {
  const current = await senderTab(sender);
  if (where === 'current' && current?.id !== undefined) {
    await browser.tabs.update(current.id, { url });
    return;
  }
  const active = where !== 'background';
  if (!current) {
    await browser.tabs.create({ url, active });
    return;
  }
  try {
    await browser.tabs.create({ url, active, windowId: current.windowId, index: current.index + 1, openerTabId: current.id });
  } catch {
    await browser.tabs.create({ url, active });
  }
}

async function handle(message: Message, sender: browser.runtime.MessageSender): Promise<unknown> {
  switch (message.type) {
    case 'tabs.activateRelative':
      return activateRelative(sender, message.delta);
    case 'tabs.close': {
      const tab = await senderTab(sender);
      if (tab?.id !== undefined) await browser.tabs.remove(tab.id);
      return;
    }
    case 'tabs.reopen':
      return reopen();
    case 'tabs.restoreClosed':
      return restoreClosed(message.tabId, message.closedAt);
    case 'tabs.list':
      return listTabs(sender);
    case 'tabs.activate': {
      const windowId = await currentWindowId(sender);
      await browser.tabs.update(message.tabId, { active: true });
      // Only for a tab in another window: focusing the current window again
      // is not needed and may move keyboard focus away from the page.
      if (message.windowId !== windowId) {
        try {
          await browser.windows.update(message.windowId, { focused: true });
        } catch {
          // Not supported or the window is gone; the tab is active either way.
        }
      }
      return;
    }
    case 'tabs.open':
      return openUrl(sender, message.url, message.where);
    case 'ui.omnibar':
      if (sender.tab?.id !== undefined) await browser.tabs.sendMessage(sender.tab.id, message, { frameId: 0 });
      return;
  }
}

// Safari does not run content scripts in tabs that were already open when
// the extension was installed or updated (every rebuild is an update), so
// those tabs would have no MyKeys until reloaded. Inject it now; a copy that
// is still running keeps going and the new one stays idle (see the ping in
// content/index.ts).
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== 'install' && reason !== 'update') return;
  void injectIntoOpenTabs();
});

async function injectIntoOpenTabs(): Promise<void> {
  for (const tab of await browser.tabs.query({})) {
    if (tab.id === undefined || !/^(https?|file):/.test(tab.url ?? '')) continue;
    browser.scripting
      .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['dist/content.js'] })
      .catch((error: unknown) => console.warn('mykeys: could not inject into', tab.url, error));
  }
}

browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isMessage(message)) return false;
  handle(message, sender).then(
    (response) => sendResponse(response),
    (error: unknown) => {
      console.error('mykeys:', message.type, error);
      sendResponse(undefined);
    },
  );
  return true;
});
