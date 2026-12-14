// The content script's UI lives in a closed shadow root on a <mykeys-ui>
// element under <html>, so page CSS can't restyle it and page scripts can't
// reach into it. Styles go through constructable stylesheets and CSSOM
// property writes, which a page's CSP style-src does not block.

import { DEFAULT_SETTINGS, type Settings } from '../shared/settings.ts';
import tabSwitcherCss from '../shared/tab-switcher.css';
import { themeCss } from '../shared/theme.ts';
import uiCss from './ui.css';

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let themeText = themeCss(DEFAULT_SETTINGS.theme, DEFAULT_SETTINGS.colors);
let themeSheet: CSSStyleSheet | null = null;

export function sheet(css: string): CSSStyleSheet {
  const s = new CSSStyleSheet();
  s.replaceSync(css);
  return s;
}

export function uiRoot(): ShadowRoot {
  if (!host || !shadow) {
    host = document.createElement('mykeys-ui');
    const style = host.style;
    for (const [prop, value] of [
      ['all', 'initial'],
      ['position', 'fixed'],
      ['top', '0'],
      ['left', '0'],
      ['width', '0'],
      ['height', '0'],
      ['overflow', 'visible'],
      ['z-index', '2147483647'],
      ['display', 'block'],
    ] as const) {
      style.setProperty(prop, value, 'important');
    }
    // End-to-end tests set __MYKEYS_TEST__ to inspect the UI. In Safari the
    // content script runs in its own JS world, so pages cannot set this.
    const open = (globalThis as { __MYKEYS_TEST__?: boolean }).__MYKEYS_TEST__ === true;
    shadow = host.attachShadow({ mode: open ? 'open' : 'closed' });
    themeSheet = sheet(themeText);
    shadow.adoptedStyleSheets = [themeSheet, sheet(uiCss), sheet(tabSwitcherCss)];
  }
  if (!host.isConnected) document.documentElement.appendChild(host);
  return shadow;
}

/** Sets the UI colors from the `theme` and color settings; UI already shown changes too. */
export function applyTheme(settings: Settings): void {
  const text = themeCss(settings.theme, settings.colors);
  if (text === themeText) return;
  themeText = text;
  themeSheet?.replaceSync(text);
}

/** True when the event came from inside MyKeys' own UI (seen from outside, its target is the host). */
export function isUiEvent(e: Event): boolean {
  return host !== null && e.target === host;
}

export function isUiHost(x: unknown): boolean {
  return host !== null && x === host;
}

/** Creates an element in the UI root. */
export function createUi<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  uiRoot().appendChild(el);
  return el;
}

export function place(el: HTMLElement, left: number, top: number, width?: number, height?: number): void {
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  if (width !== undefined) el.style.width = `${Math.round(width)}px`;
  if (height !== undefined) el.style.height = `${Math.round(height)}px`;
}

let statusEl: HTMLElement | null = null;

/** Text in the bottom-right indicator; empty hides it. */
export function setStatus(text: string): void {
  if (!statusEl) {
    if (text === '') return;
    statusEl = createUi('div', 'status');
  }
  statusEl.textContent = text;
}

let toastEl: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, ms = 2000): void {
  if (!toastEl || !toastEl.isConnected) toastEl = createUi('div', 'toast');
  toastEl.textContent = text;
  toastEl.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

export function hideToast(): void {
  if (toastEl) toastEl.style.display = 'none';
}

/**
 * Keeps keyboard focus in `input` while it is open: if the page moves focus
 * (a late `autofocus`, a script calling focus()) without a click, focus goes
 * back to `input`. Returns a function that stops this.
 */
export function holdFocus(input: HTMLInputElement): () => void {
  let lastPointerDown = -Infinity;
  let released = false;
  const onPointerDown = () => {
    lastPointerDown = performance.now();
  };
  // WebKit ignores focus() calls made while a focus change is being
  // dispatched, so check again once it has finished.
  const onFocusChange = () => {
    if (performance.now() - lastPointerDown < 500) return;
    setTimeout(() => {
      if (!released && input.isConnected && document.activeElement !== host) input.focus({ preventScroll: true });
    }, 0);
  };
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('focusin', onFocusChange, true);
  window.addEventListener('focusout', onFocusChange, true);
  return () => {
    released = true;
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('focusin', onFocusChange, true);
    window.removeEventListener('focusout', onFocusChange, true);
  };
}

/** Briefly outlines a rectangle (used by cs to show the new scroll target). */
export function flashOutline(rect: { left: number; top: number; width: number; height: number }, ms = 500): void {
  const el = createUi('div', 'outline');
  place(el, rect.left, rect.top, rect.width, rect.height);
  setTimeout(() => el.remove(), ms);
}
