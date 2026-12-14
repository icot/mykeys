// Toolbar popup: the altMx tab switcher. Opened by the toolbar button or the
// _execute_action shortcut, so it also works on pages where the content
// script cannot run (Start page, file:// pages, disabled sites).

import { buildKeymap } from '../shared/keymap-parse.ts';
import { normalizeKey } from '../shared/keys.ts';
import { sendMessage } from '../shared/messages.ts';
import { DEFAULT_SETTINGS } from '../shared/settings.ts';
import { loadConfig } from '../shared/storage.ts';
import css from '../shared/tab-switcher.css';
import { TabSwitcherView } from '../shared/tab-switcher-view.ts';
import { themeCss } from '../shared/theme.ts';

const pageCss = `
  html, body { margin: 0; padding: 0; background: var(--mk-bg); }
`;

function adopt(text: string): CSSStyleSheet {
  const s = new CSSStyleSheet();
  s.replaceSync(text);
  return s;
}

async function main(): Promise<void> {
  // Default colors until the config arrives, so the popup doesn't flash white in dark mode.
  const theme = adopt(themeCss(DEFAULT_SETTINGS.theme, DEFAULT_SETTINGS.colors));
  document.adoptedStyleSheets = [theme, adopt(css), adopt(pageCss)];
  const [list, config] = await Promise.all([sendMessage({ type: 'tabs.list' }), loadConfig()]);
  // `set` lines in the keymap text.
  const { settings } = buildKeymap(config.keymapText).keymap;
  theme.replaceSync(themeCss(settings.theme, settings.colors));
  const view = new TabSwitcherView({
    tabs: list,
    searchEngine: settings.searchEngine,
    onSelect(tab) {
      sendMessage({ type: 'tabs.activate', tabId: tab.id, windowId: tab.windowId }).finally(() => window.close());
    },
    onOpen(url) {
      sendMessage({ type: 'tabs.open', url, where: 'new' }).finally(() => window.close());
    },
    onRestore(tab) {
      sendMessage({ type: 'tabs.restoreClosed', tabId: tab.tabId, closedAt: tab.closedAt }).finally(() => window.close());
    },
  });
  document.getElementById('root')!.appendChild(view.element);

  view.input.addEventListener('keydown', (e) => {
    const key = normalizeKey(e);
    if (key === null) return;
    if (key === '<Esc>') {
      window.close();
      return;
    }
    if (view.handleKey(key)) e.preventDefault();
  });
  view.input.focus();
  // Safari may not give the popup keyboard focus until it has been shown.
  requestAnimationFrame(() => view.input.focus());
}

void main();
