// Blurs inputs the page focuses by script (autofocus, focus() on load) so the
// page starts in Normal mode. Stops 3 s after the load event, or once the user
// clicks, presses a key that reaches the page (Tab into a field, typing), or
// uses a MyKeys command that focuses something (allowFocus).

import { normalizeKey } from '../shared/keys.ts';
import { isEditable } from './dom.ts';
import { siteDisabled, state } from './state.ts';
import { isUiEvent } from './ui.ts';

let interacted = false;
let deadline = Infinity;

/** Call before MyKeys focuses or clicks a page element on the user's behalf. */
export function allowFocus(): void {
  interacted = true;
}

function active(): boolean {
  return !interacted && performance.now() <= deadline && state.settings.blurAutofocus && !siteDisabled();
}

/**
 * Must be registered after the main keydown listener: that listener stops
 * propagation for keys MyKeys handles, so only keys that reach the page get
 * here and end the blocking.
 */
export function installAutofocusBlocker(): void {
  const onKey = (e: KeyboardEvent) => {
    if (!e.isTrusted || isUiEvent(e) || normalizeKey(e) === null) return;
    interacted = true;
    window.removeEventListener('keydown', onKey, true);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', allowFocus, { capture: true, once: true });
  // Injected after load (re-injection into open tabs): the page is already
  // in use, so the blocker never starts.
  if (document.readyState === 'complete') deadline = 0;
  window.addEventListener('load', () => {
    deadline = performance.now() + 3000;
    const el = document.activeElement;
    if (active() && isEditable(el)) el.blur();
  });
  window.addEventListener(
    'focusin',
    (e) => {
      if (!active() || isUiEvent(e)) return;
      const target = e.composedPath()[0];
      if (isEditable(target)) target.blur();
    },
    true,
  );
}
