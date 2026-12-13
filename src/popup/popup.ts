// Toolbar popup: the altMx tab switcher. Opened by the toolbar button or the
// _execute_action shortcut, so it also works on pages where the content
// script cannot run (Start page, file:// pages, disabled sites).

import { buildKeymap } from '../shared/keymap-parse.ts';
import { normalizeKey } from '../shared/keys.ts';
import { sendMessage } from '../shared/messages.ts';
import { loadConfig } from '../shared/storage.ts';
import css from '../shared/tab-switcher.css';
import { TabSwitcherView } from '../shared/tab-switcher-view.ts';

const pageCss = `
  html, body { margin: 0; padding: 0; background: #1a1b26; }
`;

function adopt(text: string): CSSStyleSheet {
  const s = new CSSStyleSheet();
  s.replaceSync(text);
  return s;
}

async function main(): Promise<void> {
  document.adoptedStyleSheets = [adopt(css), adopt(pageCss)];
  const [list, config] = await Promise.all([sendMessage({ type: 'tabs.list' }), loadConfig()]);
  const view = new TabSwitcherView({
    tabs: list,
    // `set searchEngine` lines in the keymap text.
    searchEngine: buildKeymap(config.keymapText).keymap.settings.searchEngine,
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
