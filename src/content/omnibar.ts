// Omnibar: t / go (open a URL or search) and T (tab switcher). Always opens
// in the top frame; child frames ask the background to forward the request.

import { type OmnibarKind, sendMessage } from '../shared/messages.ts';
import { TabSwitcherView, createSearchBar } from '../shared/tab-switcher-view.ts';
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

function openUrlInput(where: 'new' | 'current'): void {
  const palette = document.createElement('div');
  palette.className = 'mk-palette';
  const bar = createSearchBar(where === 'new' ? 'URL or search (new tab)' : 'URL or search (this tab)');
  palette.appendChild(bar.element);
  show(palette, bar.input, (key) => {
    if (key !== '<Enter>') return false;
    const url = urlOrSearch(bar.input.value, state.settings.searchEngine);
    if (open) exitMode(open);
    if (url) sendMessage({ type: 'tabs.open', url, where }).catch(reportError);
    return true;
  });
}

async function openTabSwitcher(): Promise<void> {
  const list = await sendMessage({ type: 'tabs.list' });
  const view = new TabSwitcherView({
    ...list,
    onSelect(tab) {
      if (open) exitMode(open);
      sendMessage({ type: 'tabs.activate', tabId: tab.id, windowId: tab.windowId }).catch(reportError);
    },
  });
  show(view.element, view.input, (key) => view.handleKey(key));
}

export function openOmnibar(kind: OmnibarKind): void {
  if (window !== window.top) {
    sendMessage({ type: 'ui.omnibar', kind }).catch(reportError);
    return;
  }
  switch (kind) {
    case 'openNew':
      openUrlInput('new');
      break;
    case 'openCurrent':
      openUrlInput('current');
      break;
    case 'tabs':
      openTabSwitcher().catch(reportError);
      break;
  }
}
