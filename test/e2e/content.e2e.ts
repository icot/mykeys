// End-to-end tests: loads extension/dist/content.js into test/fixtures/page.html
// in Playwright's WebKit with a stub `browser` API, then presses real keys.
// Run with `npm run test:e2e` (builds first).

import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { type Browser, type Page, webkit } from 'playwright';

const ROOT = join(import.meta.dirname, '..', '..');
const KEYMAP = 'set smoothScroll false\nset blurAutofocus true';

const TABS = {
  currentWindowId: 1,
  tabs: [
    { id: 11, windowId: 1, title: 'Fixture', url: 'http://localhost/page.html', active: true, mru: -1 },
    { id: 12, windowId: 1, title: 'GitHub', url: 'https://github.com', active: false, mru: 0 },
    { id: 13, windowId: 2, title: 'Docs', url: 'https://docs.example.com', active: true, mru: 1 },
  ],
  closed: [
    { tabId: 21, url: 'https://doc.rust-lang.org/book/', title: 'Rust Book', windowId: 1, index: 3, closedAt: Date.now() - 5 * 60_000 },
    { tabId: 22, url: 'https://news.example.org', title: 'Old News', windowId: 1, index: 1, closedAt: Date.now() - 2 * 3600_000 },
  ],
};

let server: Server;
let baseUrl: string;
let browser: Browser;
let page: Page;
let contentJs: string;

function stub({ keymapText, tabs }: { keymapText: string; tabs: unknown }): void {
  const w = window as unknown as Record<string, unknown>;
  w.__MYKEYS_TEST__ = true;
  w.__sent = [];
  w.__clipboard = null;
  const storage: Record<string, unknown> = { keymapText };
  const changeListeners: Array<(changes: unknown, area: string) => void> = [];
  w.browser = {
    storage: {
      local: {
        get: async () => ({ ...storage }),
        set: async (o: Record<string, unknown>) => {
          Object.assign(storage, o);
          const changes = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }]));
          for (const fn of changeListeners) fn(changes, 'local');
        },
        dump: () => storage,
      },
      onChanged: {
        addListener(fn: (changes: unknown, area: string) => void) {
          changeListeners.push(fn);
        },
      },
    },
    runtime: {
      sendMessage: async (m: { type: string }) => {
        (w.__sent as unknown[]).push(m);
        if (m.type !== 'tabs.list') return undefined;
        // A test sets __listDelay to make the background answer slowly.
        const delay = w.__listDelay;
        if (typeof delay === 'number') await new Promise((r) => setTimeout(r, delay));
        return tabs;
      },
      onMessage: {
        addListener(fn: unknown) {
          ((w.__onMessage ??= []) as unknown[]).push(fn);
        },
      },
    },
  };
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async (t: string) => {
        w.__clipboard = t;
      },
    },
  });
}

before(async () => {
  contentJs = await readFile(join(ROOT, 'extension/dist/content.js'), 'utf8');
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    const file = path.startsWith('/extension/') ? join(ROOT, path) : join(ROOT, 'test/fixtures', path);
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    try {
      res.writeHead(200, { 'content-type': type }).end(await readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  browser = await webkit.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

beforeEach(async () => {
  await page?.close();
  page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.addInitScript(stub, { keymapText: KEYMAP, tabs: TABS });
  await page.addInitScript({ content: contentJs });
  await page.goto(`${baseUrl}/page.html`);
  await page.waitForLoadState('load');
  await page.waitForTimeout(50);
});

const scrollY = () => page.evaluate(() => window.scrollY);
const sent = () => page.evaluate(() => (window as unknown as { __sent: Array<Record<string, unknown>> }).__sent);
const pageKeys = () => page.evaluate(() => (window as unknown as { __pageKeys: string[] }).__pageKeys);

/** Rows of the open tab switcher: tab titles, and "open: <title>" for the open/search row. */
const switcherRows = () =>
  page.evaluate(() =>
    [...document.querySelector('mykeys-ui')!.shadowRoot!.querySelectorAll('.mk-item')].map(
      (li) => (li.classList.contains('mk-open-item') ? 'open: ' : '') + li.querySelector('.mk-title')!.textContent,
    ),
  );
const switcherPrompt = () => page.evaluate(() => document.querySelector('mykeys-ui')!.shadowRoot!.querySelector('.mk-prompt')!.textContent);
const switcherBadges = () =>
  page.evaluate(() => [...document.querySelector('mykeys-ui')!.shadowRoot!.querySelectorAll('.mk-item .mk-window-badge')].map((b) => b.textContent));
const switcherQuery = () =>
  page.evaluate(() => (document.querySelector('mykeys-ui')!.shadowRoot!.querySelector('.mk-query') as HTMLInputElement).value);

/** Hint label shown nearest to the element matching `selector` (in the top document). */
async function labelFor(selector: string, frameSelector?: string): Promise<string> {
  return page.evaluate(
    ([sel, frameSel]) => {
      let rect: DOMRect;
      if (frameSel) {
        const frame = document.querySelector(frameSel) as HTMLIFrameElement;
        const fr = frame.getBoundingClientRect();
        const r = frame.contentDocument!.querySelector(sel)!.getBoundingClientRect();
        rect = new DOMRect(r.left + fr.left + frame.clientLeft, r.top + fr.top + frame.clientTop, r.width, r.height);
      } else {
        rect = document.querySelector(sel)!.getBoundingClientRect();
      }
      const hints = [...document.querySelector('mykeys-ui')!.shadowRoot!.querySelectorAll<HTMLElement>('.hint')];
      let best = '';
      let bestDist = Infinity;
      for (const h of hints) {
        if (h.style.display === 'none') continue;
        const d = Math.hypot(parseFloat(h.style.left) - Math.max(0, rect.left), parseFloat(h.style.top) - Math.max(0, rect.top));
        if (d < bestDist) {
          bestDist = d;
          best = h.textContent!;
        }
      }
      if (bestDist > 4) throw new Error(`no hint at ${sel} (closest ${best} at ${bestDist}px)`);
      return best;
    },
    [selector, frameSelector] as const,
  );
}

const uiCount = (selector: string) =>
  page.evaluate((s) => document.querySelector('mykeys-ui')?.shadowRoot?.querySelectorAll(s).length ?? 0, selector);

describe('normal mode', () => {
  test('autofocused input is blurred on load', async () => {
    assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'auto');
  });

  test('j/k scroll by scrollStep and counts multiply', async () => {
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 70);
    await page.keyboard.type('3j');
    assert.equal(await scrollY(), 280);
    await page.keyboard.press('k');
    assert.equal(await scrollY(), 210);
  });

  test('gg and G', async () => {
    await page.keyboard.press('Shift+G');
    const max = await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight);
    assert.equal(await scrollY(), max);
    await page.keyboard.type('gg');
    assert.equal(await scrollY(), 0);
  });

  test('handled keys never reach the page; unhandled keys do', async () => {
    await page.keyboard.press('j');
    await page.keyboard.press('q');
    assert.deepEqual(await pageKeys(), ['q']);
  });

  test('typing in an input does not trigger commands; Esc leaves the input', async () => {
    await page.click('#ta');
    await page.keyboard.type('jjk');
    assert.equal(await page.inputValue('#ta'), 'jjk');
    assert.equal(await scrollY(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement?.id ?? ''), '');
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 70);
  });

  test('j scrolls the clicked scrollable element', async () => {
    await page.click('#scroller');
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => document.querySelector('#scroller')!.scrollTop), 70);
    assert.equal(await scrollY(), 0);
  });

  test('pass-through mode sends keys to the page until Esc', async () => {
    await page.keyboard.press('Alt+i');
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 0);
    assert.ok((await pageKeys()).includes('j'));
    await page.keyboard.press('Escape');
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 70);
  });

  test('yy copies the URL', async () => {
    await page.keyboard.type('yy');
    await page.waitForTimeout(20);
    assert.equal(await page.evaluate(() => (window as unknown as { __clipboard: string }).__clipboard), `${baseUrl}/page.html`);
  });

  test('? shows help, Esc closes it', async () => {
    await page.keyboard.press('?');
    assert.equal(await uiCount('.help'), 1);
    await page.keyboard.press('Escape');
    assert.equal(await uiCount('.help'), 0);
  });

  test('tab commands send messages', async () => {
    await page.keyboard.press('Shift+E');
    await page.keyboard.type('2');
    await page.keyboard.press('Shift+R');
    await page.keyboard.press('x');
    await page.keyboard.press('Shift+X');
    assert.deepEqual(await sent(), [
      { type: 'tabs.activateRelative', delta: -1 },
      { type: 'tabs.activateRelative', delta: 2 },
      { type: 'tabs.close' },
      { type: 'tabs.reopen' },
    ]);
  });

  test('cs switches the scroll target to the next scrollable element', async () => {
    await page.keyboard.type('cs');
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => document.querySelector('#scroller')!.scrollTop), 70);
    assert.equal(await scrollY(), 0);
    await page.keyboard.type('cs');
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 70);
  });

  test('gi focuses the first input', async () => {
    await page.keyboard.type('gi');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auto');
  });

  test('only the background (no sender.tab) can open the omnibar by message', async () => {
    const deliver = (sender: object) =>
      page.evaluate((s) => {
        const listeners = (window as unknown as { __onMessage: Array<(m: unknown, s: unknown) => void> }).__onMessage;
        for (const fn of listeners) fn({ type: 'ui.omnibar', kind: 'openNew' }, s);
      }, sender);
    await deliver({ tab: { id: 5 }, frameId: 3 });
    assert.equal(await uiCount('.omnibar'), 0);
    await deliver({ id: 'mykeys' });
    assert.equal(await uiCount('.omnibar'), 1);
  });

  test('Alt-s disables the site except for Alt-s itself', async () => {
    const stored = () =>
      page.evaluate(() => (window as unknown as { browser: { storage: { local: { dump(): Record<string, unknown> } } } }).browser.storage.local.dump().disabledSites);
    await page.keyboard.press('Alt+s');
    assert.deepEqual(await stored(), ['127.0.0.1']);
  });
});

describe('hints', () => {
  test('f labels visible clickables, not covered ones, and clicks the chosen one', async () => {
    await page.keyboard.press('f');
    assert.ok((await uiCount('.hint')) >= 6);
    await assert.rejects(labelFor('#covered'));
    const label = await labelFor('#btn');
    await page.keyboard.type(label);
    assert.equal(await page.evaluate(() => (window as unknown as { __clicked: string }).__clicked), 'btn');
    assert.equal(await uiCount('.hint'), 0);
  });

  test('cursor:pointer elements and same-origin iframe links get hints', async () => {
    await page.keyboard.press('f');
    const pointer = await labelFor('#pointer');
    await labelFor('#inner', '#frame');
    await page.keyboard.type(pointer);
    assert.equal(await page.evaluate(() => (window as unknown as { __clicked: string }).__clicked), 'pointer');
  });

  test('iframe link click', async () => {
    await page.keyboard.press('f');
    await page.keyboard.type(await labelFor('#inner', '#frame'));
    assert.equal(await page.evaluate(() => (window as unknown as { __clicked: string }).__clicked), 'inner');
  });

  test('F opens a link in a new tab through the background', async () => {
    await page.keyboard.press('Shift+F');
    await page.keyboard.type(await labelFor('#link2'));
    assert.deepEqual(await sent(), [{ type: 'tabs.open', url: 'https://example.com/two', where: 'new' }]);
  });

  test('yf copies a link; Esc cancels hints', async () => {
    await page.keyboard.type('yf');
    await page.keyboard.type(await labelFor('#link1'));
    await page.waitForTimeout(20);
    assert.equal(await page.evaluate(() => (window as unknown as { __clipboard: string }).__clipboard), `${baseUrl}/page.html#one`);
    await page.keyboard.press('f');
    await page.keyboard.press('Escape');
    assert.equal(await uiCount('.hint'), 0);
  });

  test('i focuses an input', async () => {
    await page.keyboard.press('i');
    await page.keyboard.type(await labelFor('#ta'));
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'ta');
  });
});

describe('find and visual mode', () => {
  test('/ highlights matches, including one split across nodes; n moves', async () => {
    await page.keyboard.press('/');
    await page.keyboard.type('needle');
    await page.keyboard.press('Enter');
    const total = await page.evaluate(() => CSS.highlights.get('mykeys-find')?.size);
    assert.equal(total, 4);
    const current = () => page.evaluate(() => [...CSS.highlights.get('mykeys-find-current')!][0]!.toString());
    assert.equal(await current(), 'needle');
    await page.keyboard.press('n');
    await page.keyboard.press('n');
    assert.equal(await current(), 'needle');
    // Typed text never reached the page.
    assert.deepEqual(await pageKeys(), []);
  });

  test('Esc in the find bar clears highlights', async () => {
    await page.keyboard.press('/');
    await page.keyboard.type('fox');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => CSS.highlights.has('mykeys-find')), false);
  });

  test('v after find starts at the match; v + e selects; y copies', async () => {
    await page.keyboard.press('/');
    await page.keyboard.type('quick');
    await page.keyboard.press('Enter');
    await page.keyboard.press('v');
    assert.equal(await uiCount('.caret'), 1);
    await page.keyboard.press('v');
    await page.keyboard.press('e');
    await page.keyboard.press('e');
    const selected = await page.evaluate(() => getSelection()!.toString());
    assert.equal(selected, 'quick brown');
    await page.keyboard.press('y');
    await page.waitForTimeout(20);
    assert.equal(await page.evaluate(() => (window as unknown as { __clipboard: string }).__clipboard), 'quick brown');
    assert.equal(await uiCount('.caret'), 0);
  });

  test('v without a selection shows text hints', async () => {
    await page.keyboard.press('v');
    assert.ok((await uiCount('.hint.text')) >= 3);
    await page.keyboard.press('Escape');
  });

  test('picking a text hint puts the caret at that block', async () => {
    await page.keyboard.press('v');
    await page.keyboard.type(await labelFor('#text2'));
    await page.keyboard.press('v');
    await page.keyboard.press('e');
    assert.equal(await page.evaluate(() => getSelection()!.toString()), 'Split');
  });
});

describe('omnibar', () => {
  test('t lists tabs MRU-first with the previous tab preselected; typing filters; Enter activates', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    const titles = await page.evaluate(() =>
      [...document.querySelector('mykeys-ui')!.shadowRoot!.querySelectorAll('.mk-item .mk-title')].map((e) => e.textContent),
    );
    assert.deepEqual(titles, ['Fixture', 'GitHub', 'Docs']);
    assert.equal(await page.evaluate(() => document.querySelector('mykeys-ui')!.shadowRoot!.querySelector('.mk-selected .mk-title')!.textContent), 'GitHub');
    await page.keyboard.type('docs');
    const state = await page.evaluate(() => {
      const sr = document.querySelector('mykeys-ui')!.shadowRoot!;
      return {
        value: (sr.querySelector('.mk-query') as HTMLInputElement).value,
        focused: sr.activeElement?.className ?? document.activeElement?.tagName,
        items: sr.querySelectorAll('.mk-item').length,
      };
    });
    assert.deepEqual(state, { value: 'docs', focused: 'mk-query', items: 1 });
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.activate', tabId: 13, windowId: 2 });
    assert.equal(await uiCount('.omnibar'), 0);
    assert.deepEqual(await pageKeys(), []);
  });

  test('T opens the switcher with % typed; Enter opens the text in a new tab even when a tab matches', async () => {
    await page.keyboard.press('Shift+T');
    await page.waitForTimeout(20);
    assert.equal(await switcherQuery(), '% ');
    assert.deepEqual(await switcherRows(), []);
    // Without the %, example.com would match the Docs tab (docs.example.com).
    await page.keyboard.type('example.com');
    assert.deepEqual(await switcherRows(), ['open: Open example.com']);
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.open', url: 'https://example.com', where: 'new' });
    assert.equal(await uiCount('.omnibar'), 0);
  });

  test('T searches text that is not a URL', async () => {
    await page.keyboard.press('Shift+T');
    await page.keyboard.type('two words');
    assert.deepEqual(await switcherRows(), ['open: Search two words']);
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.open', url: 'https://www.google.com/search?q=two%20words', where: 'new' });
  });

  test('deleting the % turns T into the tab search', async () => {
    await page.keyboard.press('Shift+T');
    await page.waitForTimeout(20);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    assert.deepEqual(await switcherRows(), ['Fixture', 'GitHub', 'Docs']);
  });

  test('t opens a pattern that matches no tab', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    await page.keyboard.type('zzz.dev');
    assert.deepEqual(await switcherRows(), ['open: Open zzz.dev']);
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.open', url: 'https://zzz.dev', where: 'new' });
  });

  test('t switches to a matching tab instead of opening the text', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    await page.keyboard.type('example.com');
    assert.deepEqual(await switcherRows(), ['Docs']);
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.activate', tabId: 13, windowId: 2 });
  });

  test('keys typed before the tab list arrives go to the input', async () => {
    await page.evaluate(() => {
      (window as unknown as { __listDelay: number }).__listDelay = 300;
    });
    // The x would close the tab if it ran as a command.
    await page.keyboard.press('Shift+T');
    await page.keyboard.type('example.com');
    await page.keyboard.press('Enter');
    assert.deepEqual(await sent(), [
      { type: 'tabs.list' },
      { type: 'tabs.open', url: 'https://example.com', where: 'new' },
    ]);
  });

  test('t does not search closed tabs without Ctrl-R', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    await page.keyboard.type('rust');
    assert.deepEqual(await switcherRows(), ['open: Search rust']);
  });

  test('t, Ctrl-R searches closed tabs; Enter reopens the selected one', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    await page.keyboard.press('Control+r');
    assert.equal(await switcherPrompt(), 'closed>');
    assert.deepEqual(await switcherRows(), ['Rust Book', 'Old News']);
    assert.deepEqual(await switcherBadges(), ['5m', '2h']);
    await page.keyboard.type('news');
    assert.deepEqual(await switcherRows(), ['Old News']);
    await page.keyboard.press('Enter');
    assert.deepEqual((await sent()).at(-1), { type: 'tabs.restoreClosed', tabId: 22, closedAt: TABS.closed[1]!.closedAt });
    assert.equal(await uiCount('.omnibar'), 0);
  });

  test('Ctrl-R again goes back to open tabs', async () => {
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    await page.keyboard.press('Control+r');
    await page.keyboard.press('Control+r');
    assert.equal(await switcherPrompt(), '>');
    assert.deepEqual(await switcherRows(), ['Fixture', 'GitHub', 'Docs']);
  });

  test('go opens a URL or a search in this tab', async () => {
    await page.keyboard.type('go');
    await page.keyboard.type('two words');
    await page.keyboard.press('Enter');
    assert.deepEqual(await sent(), [{ type: 'tabs.open', url: 'https://www.google.com/search?q=two%20words', where: 'current' }]);
  });
});

describe('re-injection into open tabs', () => {
  test('a second copy stays idle while the first one runs', async () => {
    await page.addScriptTag({ content: contentJs });
    await page.keyboard.press('j');
    assert.equal(await scrollY(), 70);
    await page.keyboard.press('f');
    assert.equal(await page.evaluate(() => document.querySelectorAll('mykeys-ui').length), 1);
  });

  test('a copy injected after load handles keys and does not blur fields', async () => {
    const late = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await late.addInitScript(stub, { keymapText: KEYMAP, tabs: TABS });
    // Headless WebKit applies autofocus at an unpredictable point (during
    // load or after the first input), which would steal the test's keys.
    // This test is about late injection, so serve the page without it.
    await late.route('**/page.html', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(' autofocus', '') });
    });
    await late.goto(`${baseUrl}/page.html`);
    await late.waitForLoadState('load');
    await late.addScriptTag({ content: contentJs });
    await late.waitForTimeout(50);
    await late.keyboard.press('j');
    assert.equal(await late.evaluate(() => window.scrollY), 70);
    await late.evaluate(() => (document.querySelector('#ta') as HTMLElement).focus());
    assert.equal(await late.evaluate(() => document.activeElement?.id), 'ta');
    await late.close();
  });
});

/** Computed background color of `selector`, looked up in the MyKeys shadow root when there is one. */
const backgroundOf = (p: Page, selector: string) =>
  p.evaluate((sel) => {
    const root = document.querySelector('mykeys-ui')?.shadowRoot ?? document;
    return getComputedStyle(root.querySelector(sel)!).backgroundColor;
  }, selector);

const WHITE = 'rgb(255, 255, 255)';
const TOKYO_NIGHT_BG = 'rgb(26, 27, 38)';

describe('themes', () => {
  test('the tab switcher follows the macOS appearance while it is open', async () => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    assert.equal(await backgroundOf(page, '.mk-palette'), WHITE);
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await backgroundOf(page, '.mk-palette'), TOKYO_NIGHT_BG);
  });

  test('set theme and set dark.<color> apply to UI that is already shown', async () => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.keyboard.press('t');
    await page.waitForTimeout(20);
    assert.equal(await backgroundOf(page, '.mk-palette'), WHITE);
    await page.evaluate(() =>
      (window as unknown as { browser: { storage: { local: { set(o: object): Promise<void> } } } }).browser.storage.local.set({
        keymapText: 'set theme dark\nset dark.bg #000000',
      }),
    );
    await page.waitForTimeout(20);
    assert.equal(await backgroundOf(page, '.mk-palette'), 'rgb(0, 0, 0)');
  });

  test('the popup uses the light colors in light mode and set theme in the keymap', async () => {
    const popup = await browser.newPage({ colorScheme: 'light' });
    await popup.addInitScript(stub, { keymapText: '', tabs: TABS });
    await popup.goto(`${baseUrl}/extension/popup.html`);
    await popup.waitForSelector('.mk-item');
    assert.equal(await backgroundOf(popup, 'body'), WHITE);
    await popup.close();

    const dark = await browser.newPage({ colorScheme: 'light' });
    await dark.addInitScript(stub, { keymapText: 'set theme dark', tabs: TABS });
    await dark.goto(`${baseUrl}/extension/popup.html`);
    await dark.waitForSelector('.mk-item');
    assert.equal(await backgroundOf(dark, 'body'), TOKYO_NIGHT_BG);
    await dark.close();
  });
});

describe('extension pages', () => {
  test('popup lists tabs and switches on Enter', async () => {
    const popup = await browser.newPage();
    await popup.addInitScript(stub, { keymapText: '', tabs: TABS });
    await popup.goto(`${baseUrl}/extension/popup.html`);
    await popup.waitForSelector('.mk-item');
    assert.equal(await popup.locator('.mk-item').count(), 3);
    assert.equal(await popup.locator('.mk-window-badge').textContent(), 'win 2');
    await popup.keyboard.type('gith');
    assert.equal(await popup.locator('.mk-item').count(), 1);
    assert.equal(await popup.locator('.mk-match').first().textContent(), 'GitH');
    await popup.keyboard.press('Enter');
    const messages = await popup.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent);
    assert.deepEqual(messages.at(-1), { type: 'tabs.activate', tabId: 12, windowId: 1 });
    await popup.close();
  });

  test('popup reopens a closed tab after Ctrl-R', async () => {
    const popup = await browser.newPage();
    await popup.addInitScript(stub, { keymapText: '', tabs: TABS });
    await popup.goto(`${baseUrl}/extension/popup.html`);
    await popup.waitForSelector('.mk-item');
    await popup.keyboard.press('Control+r');
    assert.deepEqual(await popup.locator('.mk-item .mk-title').allTextContents(), ['Rust Book', 'Old News']);
    await popup.keyboard.press('Enter');
    const messages = await popup.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent);
    assert.deepEqual(messages.at(-1), { type: 'tabs.restoreClosed', tabId: 21, closedAt: TABS.closed[0]!.closedAt });
    await popup.close();
  });

  test('popup opens a URL typed after %', async () => {
    const popup = await browser.newPage();
    await popup.addInitScript(stub, { keymapText: '', tabs: TABS });
    await popup.goto(`${baseUrl}/extension/popup.html`);
    await popup.waitForSelector('.mk-item');
    await popup.keyboard.type('%example.com');
    assert.deepEqual(await popup.locator('.mk-item .mk-title').allTextContents(), ['Open example.com']);
    await popup.keyboard.press('Enter');
    const messages = await popup.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent);
    assert.deepEqual(messages.at(-1), { type: 'tabs.open', url: 'https://example.com', where: 'new' });
    await popup.close();
  });

  test('options page reports keymap problems with line numbers and saves', async () => {
    const options = await browser.newPage();
    await options.addInitScript(stub, { keymapText: 'map J tabNext\nmap q nope', tabs: TABS });
    await options.goto(`${baseUrl}/extension/options.html`);
    await options.waitForSelector('.problems li');
    assert.deepEqual(await options.locator('.problems li').allTextContents(), ['Line 2: error: unknown command "nope"']);
    // A click first: content.js runs here too, and its autofocus blocker blurs
    // fields focused by script (as fill() does) before the user interacts.
    await options.click('#keymap');
    await options.fill('#keymap', 'map J tabNext');
    await options.fill('#sites', 'mail.example.com\n\n# comment');
    await options.click('button');
    await options.waitForSelector('.save-status:has-text("Saved")');
    const stored = await options.evaluate(() =>
      (window as unknown as { browser: { storage: { local: { dump(): Record<string, unknown> } } } }).browser.storage.local.dump(),
    );
    assert.deepEqual(stored, { keymapText: 'map J tabNext', disabledSites: ['mail.example.com'] });
    assert.equal(await options.locator('.problems li').count(), 0);
    await options.close();
  });

  test('MyKeys keys work on the options page, but not while typing in its fields', async () => {
    const options = await browser.newPage();
    await options.addInitScript(stub, { keymapText: '', tabs: TABS });
    await options.goto(`${baseUrl}/extension/options.html`);
    await options.waitForSelector('#keymap');
    await options.click('#keymap');
    await options.keyboard.type('x');
    await options.keyboard.press('Escape');
    await options.keyboard.press('x');
    const messages = await options.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent);
    assert.deepEqual(messages, [{ type: 'tabs.close' }]);
    assert.equal(await options.inputValue('#keymap'), 'x');
    await options.close();
  });
});
