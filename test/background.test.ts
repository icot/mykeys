// Runs the background script against a stub `browser` and checks what it
// writes to storage.session. Each test imports a fresh copy of the module.

import { test } from 'node:test';
import assert from 'node:assert/strict';

type Listener = (...args: unknown[]) => unknown;

interface StubTab {
  id: number;
  url: string;
  title: string;
  windowId: number;
  index: number;
  active: boolean;
}

function stubBrowser({ session = {}, keymapText = '', tabs = [] as StubTab[] } = {}) {
  const listeners = new Map<string, Listener[]>();
  const on = (name: string) => ({
    addListener: (fn: Listener) => listeners.set(name, [...(listeners.get(name) ?? []), fn]),
  });
  const sessionData: Record<string, unknown> = structuredClone(session);
  const local: Record<string, unknown> = { keymapText };
  const writes: Array<Record<string, unknown>> = [];
  const created: unknown[] = [];
  const browser = {
    storage: {
      session: {
        get: async (keys: string | string[]) =>
          Object.fromEntries(
            [keys].flat().filter((k) => k in sessionData).map((k) => [k, structuredClone(sessionData[k])]),
          ),
        set: async (items: Record<string, unknown>) => {
          writes.push(structuredClone(items));
          Object.assign(sessionData, structuredClone(items));
        },
      },
      local: { get: async () => ({ ...local }) },
      onChanged: on('storage.onChanged'),
    },
    tabs: {
      query: async () => tabs,
      create: async (props: unknown) => {
        created.push(props);
        return {};
      },
      onActivated: on('tabs.onActivated'),
      onCreated: on('tabs.onCreated'),
      onUpdated: on('tabs.onUpdated'),
      onRemoved: on('tabs.onRemoved'),
    },
    windows: { getLastFocused: async () => ({ id: 1 }) },
    runtime: { onMessage: on('runtime.onMessage'), onInstalled: on('runtime.onInstalled') },
  };
  const fire = (name: string, ...args: unknown[]) => {
    for (const fn of listeners.get(name) ?? []) fn(...args);
  };
  const send = (message: unknown) =>
    new Promise<unknown>((resolve) => {
      for (const fn of listeners.get('runtime.onMessage') ?? []) fn(message, {}, resolve);
    });
  return { browser, fire, send, writes, created, sessionData, local };
}

let copies = 0;

async function loadBackground(stub: ReturnType<typeof stubBrowser>): Promise<void> {
  (globalThis as Record<string, unknown>).browser = stub.browser;
  await import(`../src/background/index.ts?copy=${++copies}`);
}

/** Lets the listeners' promise chains finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const tab = (id: number, url: string, index: number): StubTab => ({ id, url, title: `Title ${id}`, windowId: 1, index, active: false });

test('switching tabs writes only the MRU state; closing a tab also writes the closed list', async () => {
  const stub = stubBrowser({ tabs: [tab(1, 'https://a.example', 0), tab(2, 'https://b.example', 1)] });
  await loadBackground(stub);
  stub.fire('tabs.onActivated', { tabId: 2, windowId: 1 });
  await settle();
  assert.deepEqual(stub.writes.map((w) => Object.keys(w)), [['state']]);
  assert.equal('closed' in (stub.writes[0]!.state as object), false);

  stub.writes.length = 0;
  stub.fire('tabs.onRemoved', 1, { windowId: 1, isWindowClosing: false });
  await settle();
  assert.deepEqual(stub.writes.map((w) => Object.keys(w)), [['state'], ['closed']]);
  const closed = stub.sessionData.closed as Array<{ url: string; title: string; tabId: number }>;
  assert.deepEqual(
    closed.map((c) => [c.url, c.title, c.tabId]),
    [['https://a.example', 'Title 1', 1]],
  );
});

test('a closed list saved under the state key by 0.3.0 moves to its own key', async () => {
  const old = { mru: [], tabs: {}, closed: [{ url: 'https://old.example', windowId: 1, index: 0 }] };
  const stub = stubBrowser({ session: { state: old } });
  await loadBackground(stub);
  const list = (await stub.send({ type: 'tabs.list' })) as { closed: Array<{ url: string }> };
  assert.deepEqual(
    list.closed.map((c) => c.url),
    ['https://old.example'],
  );
  assert.deepEqual((stub.sessionData.closed as Array<{ url: string }>).map((c) => c.url), ['https://old.example']);
  stub.fire('tabs.onActivated', { tabId: 5, windowId: 1 });
  await settle();
  assert.equal('closed' in (stub.sessionData.state as object), false);
});

test('closedTabsMax caps the list, and lowering it trims the saved list', async () => {
  const tabs = [tab(1, 'https://a.example', 0), tab(2, 'https://b.example', 1), tab(3, 'https://c.example', 2)];
  const stub = stubBrowser({ keymapText: 'set closedTabsMax 2', tabs });
  await loadBackground(stub);
  for (const id of [1, 2, 3]) stub.fire('tabs.onRemoved', id, { windowId: 1, isWindowClosing: false });
  await settle();
  assert.deepEqual((stub.sessionData.closed as Array<{ url: string }>).map((c) => c.url), ['https://c.example', 'https://b.example']);

  stub.local.keymapText = 'set closedTabsMax 1';
  stub.fire('storage.onChanged', { keymapText: { newValue: stub.local.keymapText } }, 'local');
  await settle();
  assert.deepEqual((stub.sessionData.closed as Array<{ url: string }>).map((c) => c.url), ['https://c.example']);
});

test('tabs.restoreClosed reopens that entry and removes it from the list', async () => {
  const closed = [
    { tabId: 7, url: 'https://new.example', title: 'New', windowId: 1, index: 2, closedAt: 2000 },
    { tabId: 6, url: 'https://old.example', title: 'Old', windowId: 1, index: 1, closedAt: 1000 },
  ];
  const stub = stubBrowser({ session: { closed } });
  await loadBackground(stub);
  await stub.send({ type: 'tabs.restoreClosed', tabId: 6, closedAt: 1000 });
  assert.deepEqual(stub.created, [{ url: 'https://old.example', windowId: 1, index: 1 }]);
  assert.deepEqual((stub.sessionData.closed as Array<{ url: string }>).map((c) => c.url), ['https://new.example']);
});
