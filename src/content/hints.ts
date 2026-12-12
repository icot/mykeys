// Link hints: label elements in view, select one by typing its label.
//
// Elements are collected from the document, open shadow roots and
// same-origin iframes. An element is kept when part of it is in the
// viewport and elementFromPoint at its center (or top-left corner) hits the
// element or a descendant, which drops elements covered by others.

import { sendMessage } from '../shared/messages.ts';
import { allowFocus } from './autofocus.ts';
import { copyWithToast } from './clipboard.ts';
import { focusEditable, isEditable, isTextEditable, parentOrHost } from './dom.ts';
import { hintLabels } from './hint-labels.ts';
import { type Mode, exitMode, pushMode } from './modes.ts';
import { state } from './state.ts';
import { createUi, place, toast } from './ui.ts';

export interface HintTarget<T = undefined> {
  el: Element;
  /** Position for the label, in top-window viewport coordinates. */
  left: number;
  top: number;
  data: T;
}

const CLICKABLE = [
  'a[href]', 'area[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary',
  'label[for]', 'video[controls]', 'audio[controls]', '[onclick]', '[contenteditable=""]', '[contenteditable=true]',
  '[tabindex]:not([tabindex="-1"])',
  ...['button', 'link', 'tab', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'switch', 'treeitem', 'combobox']
    .map((r) => `[role=${r}]`),
].join(',');

interface Frame {
  root: Document | ShadowRoot;
  /** Offset of this document's viewport in the top window. */
  dx: number;
  dy: number;
  width: number;
  height: number;
}

/** Visits every element of `frame.root`, descending into open shadow roots and same-origin iframes. */
function walk(frame: Frame, visit: (el: Element, frame: Frame) => void): void {
  for (const el of frame.root.querySelectorAll('*')) {
    visit(el, frame);
    if (el.shadowRoot) walk({ ...frame, root: el.shadowRoot }, visit);
    if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
      let doc: Document | null = null;
      try {
        doc = (el as HTMLIFrameElement).contentDocument;
      } catch {
        doc = null;
      }
      if (!doc?.documentElement) continue;
      const r = el.getBoundingClientRect();
      walk(
        {
          root: doc,
          dx: frame.dx + r.left + el.clientLeft,
          dy: frame.dy + r.top + el.clientTop,
          width: el.clientWidth,
          height: el.clientHeight,
        },
        visit,
      );
    }
  }
}

function topFrame(): Frame {
  return { root: document, dx: 0, dy: 0, width: window.innerWidth, height: window.innerHeight };
}

/** First client rect of `el` that is at least 3×3 px and inside the frame's and the top window's viewport. */
function visibleRect(el: Element, frame: Frame): DOMRect | null {
  for (const r of el.getClientRects()) {
    if (r.width < 3 || r.height < 3) continue;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= frame.height || r.left >= frame.width) continue;
    const top = r.top + frame.dy;
    const left = r.left + frame.dx;
    if (top + r.height <= 0 || left + r.width <= 0 || top >= window.innerHeight || left >= window.innerWidth) continue;
    return r;
  }
  return null;
}

function reachable(el: Element, r: DOMRect, frame: Frame): boolean {
  const root = el.getRootNode() as Document | ShadowRoot;
  const points: Array<[number, number]> = [
    [r.left + r.width / 2, r.top + r.height / 2],
    [r.left + Math.min(3, r.width / 2), r.top + Math.min(3, r.height / 2)],
  ];
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue;
    const hit = root.elementFromPoint(x, y);
    if (hit && (hit === el || el.contains(hit))) return true;
  }
  return false;
}

function disabled(el: Element): boolean {
  return (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
}

type Kind = 'click' | 'link' | 'input';

function candidate(el: Element, kind: Kind, frame: Frame): DOMRect | null {
  switch (kind) {
    case 'link': {
      if (!el.matches('a[href], area[href]')) return null;
      if (/^javascript:/i.test(el.getAttribute('href') ?? '')) return null;
      break;
    }
    case 'input':
      if (!isTextEditable(el)) return null;
      break;
    case 'click': {
      if (el.matches(CLICKABLE)) {
        if (disabled(el)) return null;
        break;
      }
      // Elements styled as clickable. Cursor is inherited, so only count the
      // element where it starts.
      const r = visibleRect(el, frame);
      if (!r) return null;
      if (getComputedStyle(el).cursor !== 'pointer') return null;
      const parent = parentOrHost(el);
      if (parent && getComputedStyle(parent).cursor === 'pointer') return null;
      return reachable(el, r, frame) ? r : null;
    }
  }
  const r = visibleRect(el, frame);
  return r && reachable(el, r, frame) ? r : null;
}

function collect(kind: Kind): HintTarget[] {
  const found = new Map<Element, DOMRect & { frameDx: number; frameDy: number }>();
  walk(topFrame(), (el, frame) => {
    const r = candidate(el, kind, frame);
    if (r) found.set(el, Object.assign(r, { frameDx: frame.dx, frameDy: frame.dy }));
  });

  // Drop an element whose clickable ancestor covers the same box
  // (<a><div role=button>…</div></a>): both would open the same thing.
  const same = (a: DOMRect, b: DOMRect) =>
    Math.abs(a.left - b.left) < 4 && Math.abs(a.top - b.top) < 4 && Math.abs(a.width - b.width) < 4 && Math.abs(a.height - b.height) < 4;
  const targets: HintTarget[] = [];
  for (const [el, r] of found) {
    let duplicate = false;
    for (let p = parentOrHost(el); p; p = parentOrHost(p)) {
      const pr = found.get(p);
      if (pr && same(pr, r)) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) targets.push({ el, left: r.left + r.frameDx, top: r.top + r.frameDy, data: undefined });
  }
  return targets.sort((a, b) => a.top - b.top || a.left - b.left);
}

/** Shows labels for `targets` and calls `onSelect` with the chosen one. */
export function showHints<T>(targets: HintTarget<T>[], onSelect: (t: HintTarget<T>) => void, className = ''): void {
  if (targets.length === 0) {
    toast('No hints in view');
    return;
  }
  targets.sort((a, b) => a.top - b.top || a.left - b.left);
  const chars = state.settings.hintChars;
  const labels = hintLabels(targets.length, chars);
  const container = createUi('div', 'hints');
  const items = targets.map((target, i) => {
    const el = document.createElement('div');
    el.className = `hint ${className}`.trim();
    const typed = document.createElement('span');
    typed.className = 'typed';
    const rest = document.createElement('span');
    rest.textContent = labels[i]!;
    el.append(typed, rest);
    place(el, Math.max(0, target.left), Math.max(0, target.top));
    container.appendChild(el);
    return { target, label: labels[i]!, el, typed, rest };
  });

  let typedText = '';
  const render = () => {
    for (const item of items) {
      const match = item.label.startsWith(typedText);
      item.el.style.display = match ? '' : 'none';
      if (match) {
        item.typed.textContent = typedText;
        item.rest.textContent = item.label.slice(typedText.length);
      }
    }
  };

  const onScroll = () => exitMode(mode);
  const mode: Mode = {
    label: 'HINTS',
    swallowUnhandled: true,
    onKey(key) {
      if (key === '<Esc>') {
        exitMode(mode);
        return true;
      }
      if (key === '<Backspace>') {
        typedText = typedText.slice(0, -1);
        render();
        return true;
      }
      const ch = key.length === 1 ? key.toLowerCase() : '';
      if (ch === '' || !chars.includes(ch)) return false;
      const next = typedText + ch;
      const matching = items.filter((item) => item.label.startsWith(next));
      if (matching.length === 0) return true;
      typedText = next;
      const exact = matching.find((item) => item.label === typedText);
      if (exact) {
        exitMode(mode);
        onSelect(exact.target);
      } else {
        render();
      }
      return true;
    },
    onExit() {
      container.remove();
      window.removeEventListener('scroll', onScroll, true);
    },
  };
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  pushMode(mode);
}

/** Simulates a mouse click, including the pointer/mouse down and up events some sites listen for. */
export function clickElement(el: Element): void {
  allowFocus();
  if (isEditable(el)) {
    focusEditable(el as HTMLElement);
    return;
  }
  const r = el.getBoundingClientRect();
  const view = el.ownerDocument.defaultView ?? window;
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view,
    clientX: r.left + r.width / 2,
    clientY: r.top + r.height / 2,
    button: 0,
  };
  const pointer = { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  el.dispatchEvent(new PointerEvent('pointerover', pointer));
  el.dispatchEvent(new MouseEvent('mouseover', init));
  el.dispatchEvent(new PointerEvent('pointerdown', pointer));
  el.dispatchEvent(new MouseEvent('mousedown', init));
  (el as HTMLElement).focus?.({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', pointer));
  el.dispatchEvent(new MouseEvent('mouseup', init));
  if (typeof (el as HTMLElement).click === 'function') (el as HTMLElement).click();
  else el.dispatchEvent(new MouseEvent('click', init));
}

function linkUrl(el: Element): string | null {
  const href = (el as HTMLAnchorElement).href;
  return typeof href === 'string' && /^(https?|file|ftp):/i.test(href) ? href : null;
}

export function hintOpen(): void {
  showHints(collect('click'), (t) => clickElement(t.el));
}

export function hintOpenInTab(active: boolean): void {
  showHints(collect('link'), (t) => {
    const url = linkUrl(t.el);
    if (!url) {
      clickElement(t.el);
      return;
    }
    sendMessage({ type: 'tabs.open', url, where: active ? 'new' : 'background' }).catch((e: unknown) =>
      toast(`Could not open tab: ${String(e)}`),
    );
  });
}

export function hintCopyLink(): void {
  showHints(collect('link'), (t) => {
    const url = linkUrl(t.el) ?? (t.el as HTMLAnchorElement).href;
    if (url) copyWithToast(url, 'link');
  });
}

function focusInput(el: Element): void {
  allowFocus();
  focusEditable(el as HTMLElement);
}

export function hintInput(): void {
  const targets = collect('input');
  if (targets.length === 1) {
    focusInput(targets[0]!.el);
    return;
  }
  showHints(targets, (t) => focusInput(t.el));
}

export function focusFirstInput(): void {
  const first = collect('input')[0];
  if (first) focusInput(first.el);
  else toast('No input in view');
}

