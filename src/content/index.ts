// Content script entry point. Runs in every frame at document_start.
//
// One capture-phase keydown listener on window sees keys before the page's
// own listeners. Keys MyKeys handles are cancelled (preventDefault +
// stopImmediatePropagation) so the page never sees them; other keys pass
// through untouched.

import { normalizeKey } from '../shared/keys.ts';
import { isMessage } from '../shared/messages.ts';
import { installAutofocusBlocker } from './autofocus.ts';
import { HANDLERS } from './commands.ts';
import { isEditable } from './dom.ts';
import { clearFind } from './find.ts';
import { onModeChange, topMode } from './modes.ts';
import { openOmnibar } from './omnibar.ts';
import { trackClicks } from './scroll.ts';
import { initState, onStateReload, siteDisabled, state } from './state.ts';
import { applyTheme, hideToast, isUiEvent, setStatus } from './ui.ts';

/** event.code values of keydowns MyKeys cancelled; their keyup is hidden from the page too. */
const cancelledCodes = new Set<string>();

function cancel(e: KeyboardEvent): void {
  e.preventDefault();
  e.stopImmediatePropagation();
  cancelledCodes.add(e.code);
}

function updateStatus(): void {
  const label = topMode()?.label ?? '';
  const pending = state.dispatcher.pending;
  setStatus([label && `-- ${label} --`, pending].filter(Boolean).join(' '));
}

function normalModeKey(key: string, e: KeyboardEvent): void {
  const { dispatcher } = state;
  const target = e.composedPath()[0];

  if (isEditable(target)) {
    dispatcher.reset();
    if (key === '<Esc>') {
      target.blur();
      cancel(e);
    }
    return;
  }

  const result = dispatcher.feed(key);
  if (siteDisabled()) {
    // Only the toggleSite binding works on disabled sites.
    if (result.kind === 'run' && result.command === 'toggleSite') {
      cancel(e);
      HANDLERS.toggleSite({ count: 1, repeat: false });
    } else {
      dispatcher.reset();
    }
    return;
  }

  switch (result.kind) {
    case 'run':
      cancel(e);
      HANDLERS[result.command]({ count: result.count, repeat: e.repeat });
      break;
    case 'pending':
    case 'abort':
      cancel(e);
      break;
    case 'none':
      if (key === '<Esc>') {
        clearFind();
        hideToast();
      }
      break;
  }
  updateStatus();
}

function onKeyDown(e: KeyboardEvent): void {
  if (!e.isTrusted) return;
  const key = normalizeKey(e);
  const mode = topMode();
  if (key !== null && mode) {
    if (mode.onKey(key, e) || mode.swallowUnhandled) {
      cancel(e);
      return;
    }
  }
  // Typing in MyKeys' own inputs: let the input have the key, hide it from the page.
  if (isUiEvent(e)) {
    e.stopImmediatePropagation();
    return;
  }
  if (key !== null && !mode) normalModeKey(key, e);
}

function onKeyUpOrPress(e: KeyboardEvent): void {
  if (isUiEvent(e)) {
    e.stopImmediatePropagation();
    return;
  }
  if (e.type === 'keyup' && cancelledCodes.delete(e.code)) e.stopImmediatePropagation();
}

function main(): void {
  onStateReload(() => applyTheme(state.settings));
  initState();
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUpOrPress, true);
  window.addEventListener('keypress', onKeyUpOrPress, true);
  // After onKeyDown: see installAutofocusBlocker.
  installAutofocusBlocker();
  trackClicks();
  onModeChange(updateStatus);
  browser.runtime.onMessage.addListener((message: unknown, sender: browser.runtime.MessageSender) => {
    // On the settings page this script runs as an extension page and also
    // receives runtime.sendMessage calls from content scripts in other tabs
    // (sender.tab set). Only the background's forwarded request counts.
    if (sender.tab !== undefined) return;
    if (isMessage(message) && message.type === 'ui.omnibar' && window === window.top) openOmnibar(message.kind);
  });
}

// One running copy per frame. The background injects content.js again into
// open tabs after an install or update; a copy that is still running
// answers the ping by cancelling it, and the new copy then stays idle. A
// flag on window is not used because it can outlive the copy that set it
// (Safari may tear down an old copy's listeners when the extension is
// replaced), which would leave the tab without MyKeys until a reload.
// Events on window reach listeners in every JS world, so the ping also
// works if Safari gives the new copy a fresh world.
const PING = 'mykeys-ping';

function anotherCopyRunning(): boolean {
  return !window.dispatchEvent(new Event(PING, { cancelable: true }));
}

if (!anotherCopyRunning()) {
  window.addEventListener(PING, (e) => e.preventDefault());
  main();
}
