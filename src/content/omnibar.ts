// Omnibar: T (tab switcher), t (the tab switcher with OPEN_PREFIX typed, to
// open a URL or search in a new tab) and go (open a URL or search in this
// tab). Always opens in the top frame; child frames ask the background to
// forward the request.

import { type OmnibarKind, sendMessage } from '../shared/messages.ts';
import { OPEN_PREFIX, TabSwitcherView, createSearchBar } from '../shared/tab-switcher-view.ts';
import { urlOrSearch } from '../shared/url.ts';
import { type Mode, exitMode, pushMode } from './modes.ts';
import { state } from './state.ts';
import { createUi, holdFocus, isUiHost, toast } from './ui.ts';

let open: Mode | null = null;

function reportError(e: unknown): void {
  toast(`MyKeys: ${e instanceof Error ? e.message : String(e)}`, 4000);
}

/** Mounts `content` in an omnibar container and pushes its mode. */
function show(content: HTMLElement, input: HTMLInputElement, handleKey: (key: string) => boolean): void {
  if (open) exitMode(open);
  const container = createUi('div', 'omnibar');
  container.appendChild(content);
  const previousFocus = document.activeElement as HTMLElement | null;

  const close = () => exitMode(mode);
  const onPointerDown = (e: PointerEvent) => {
    if (!isUiHost(e.target)) close();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') close();
  };

  const mode: Mode = {
    label: '',
    swallowUnhandled: false,
    onKey(key) {
      if (key === '<Esc>') {
        close();
        return true;
      }
      return handleKey(key);
    },
    onExit() {
      open = null;
      releaseFocus();
      container.remove();
      window.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('visibilitychange', onHidden);
      if (previousFocus && previousFocus !== document.body && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    },
  };
  open = mode;
  window.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('visibilitychange', onHidden);
  pushMode(mode);
  input.focus();
  const releaseFocus = holdFocus(input);
}

/** Input for `go`: opens a URL or search in this tab. */
function openUrlInput(): void {
  const palette = document.createElement('div');
  palette.className = 'mk-palette';
  const bar = createSearchBar('URL or search (this tab)');
  palette.appendChild(bar.element);
  show(palette, bar.input, (key) => {
    if (key !== '<Enter>') return false;
    const url = urlOrSearch(bar.input.value, state.settings.searchEngine);
    if (open) exitMode(open);
    if (url) sendMessage({ type: 'tabs.open', url, where: 'current' }).catch(reportError);
    return true;
  });
}

function openTabSwitcher(initialQuery?: string): void {
  const view = new TabSwitcherView({
    searchEngine: state.settings.searchEngine,
    initialQuery,
    onSelect(tab) {
      if (open) exitMode(open);
      sendMessage({ type: 'tabs.activate', tabId: tab.id, windowId: tab.windowId }).catch(reportError);
    },
    onOpen(url) {
      if (open) exitMode(open);
      sendMessage({ type: 'tabs.open', url, where: 'new' }).catch(reportError);
    },
    onRestore(tab) {
      if (open) exitMode(open);
      sendMessage({ type: 'tabs.restoreClosed', tabId: tab.tabId, closedAt: tab.closedAt }).catch(reportError);
    },
  });
  show(view.element, view.input, (key) => view.handleKey(key));
  sendMessage({ type: 'tabs.list' })
    .then((list) => view.setTabs(list))
    .catch(reportError);
}

export function openOmnibar(kind: OmnibarKind): void {
  if (window !== window.top) {
    sendMessage({ type: 'ui.omnibar', kind }).catch(reportError);
    return;
  }
  switch (kind) {
    case 'openNew':
      openTabSwitcher(`${OPEN_PREFIX} `);
      break;
    case 'openCurrent':
      openUrlInput();
      break;
    case 'tabs':
      openTabSwitcher();
      break;
  }
}
