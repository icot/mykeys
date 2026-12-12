// Scrolling. The element that j/k scroll is, first match wins:
//   1. the element chosen with cs (until the next click)
//   2. the nearest scrollable ancestor of the last clicked element
//   3. the page, if it can scroll
//   4. the largest visible scrollable element (web-mail and chat UIs)

import { describe, isElement, parentOrHost, rectInViewport } from './dom.ts';
import { state } from './state.ts';
import { flashOutline, isUiHost, toast } from './ui.ts';

type Axis = 'x' | 'y';

let lastClicked: Element | null = null;
let chosen: Element | null = null;
let largestCache: Element | null = null;

export function trackClicks(): void {
  window.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.composedPath()[0];
      if (isElement(t) && !isUiHost(t)) {
        lastClicked = t;
        chosen = null;
      }
    },
    true,
  );
}

function range(el: Element, axis: Axis): number {
  return axis === 'y' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
}

function overflowAllows(el: Element, axis: Axis): boolean {
  const style = getComputedStyle(el);
  const v = axis === 'y' ? style.overflowY : style.overflowX;
  return v === 'auto' || v === 'scroll' || v === 'overlay';
}

function pageScrollable(axis: Axis): boolean {
  const se = document.scrollingElement;
  if (!se || range(se, axis) <= 1) return false;
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    const style = getComputedStyle(el);
    const v = axis === 'y' ? style.overflowY : style.overflowX;
    if (v === 'hidden' || v === 'clip') return false;
  }
  return true;
}

function scrollable(el: Element, axis: Axis): boolean {
  if (el === document.scrollingElement) return pageScrollable(axis);
  return range(el, axis) > 1 && overflowAllows(el, axis);
}

function scrollableAncestor(el: Element | null, axis: Axis): Element | null {
  for (let e = el; e; e = parentOrHost(e)) {
    if (e === document.body || e === document.documentElement) return null;
    if (scrollable(e, axis)) return e;
  }
  return null;
}

function visibleArea(el: Element): number {
  const r = el.getBoundingClientRect();
  const w = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
  const h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Scrollable elements in view, largest first. Includes the page when it scrolls. */
function scrollables(axis: Axis): Element[] {
  const found: Array<[Element, number]> = [];
  for (const el of document.querySelectorAll('*')) {
    if (range(el, axis) <= 1 || !overflowAllows(el, axis)) continue;
    const area = visibleArea(el);
    if (area > 0) found.push([el, area]);
  }
  found.sort((a, b) => b[1] - a[1]);
  const list = found.map(([el]) => el);
  if (pageScrollable(axis) && document.scrollingElement) list.unshift(document.scrollingElement);
  return list;
}

function target(axis: Axis): Element | null {
  if (chosen?.isConnected && scrollable(chosen, axis)) return chosen;
  const ancestor = scrollableAncestor(lastClicked?.isConnected ? lastClicked : null, axis);
  if (ancestor) return ancestor;
  if (pageScrollable(axis)) return document.scrollingElement;
  if (largestCache?.isConnected && scrollable(largestCache, axis) && visibleArea(largestCache) > 0) return largestCache;
  largestCache = scrollables(axis)[0] ?? null;
  return largestCache;
}

// Smooth scrolls that start before the previous one ends continue from its
// destination, so three quick j presses scroll three steps.
let animation: { el: Element; axis: Axis; to: number; until: number } | null = null;

function scrollElementTo(el: Element, axis: Axis, to: number, smooth: boolean): void {
  const clamped = Math.max(0, Math.min(to, range(el, axis)));
  el.scrollTo({ [axis === 'y' ? 'top' : 'left']: clamped, behavior: smooth ? 'smooth' : 'instant' });
  animation = smooth ? { el, axis, to: clamped, until: performance.now() + 400 } : null;
}

function position(el: Element, axis: Axis): number {
  if (animation && animation.el === el && animation.axis === axis && performance.now() < animation.until) {
    return animation.to;
  }
  return axis === 'y' ? el.scrollTop : el.scrollLeft;
}

/** Scrolls by `px` (negative is up/left). `repeat` is true while a key is held: then scrolling is instant. */
export function scrollByPixels(axis: Axis, px: number, repeat: boolean): void {
  const el = target(axis);
  if (!el) return;
  const smooth = state.settings.smoothScroll && !repeat;
  scrollElementTo(el, axis, position(el, axis) + px, smooth);
}

/** Scrolls by a fraction of the visible height/width. */
export function scrollByPage(axis: Axis, fraction: number, repeat: boolean): void {
  const el = target(axis);
  if (!el) return;
  const isPage = el === document.scrollingElement;
  const size = axis === 'y' ? (isPage ? window.innerHeight : el.clientHeight) : isPage ? window.innerWidth : el.clientWidth;
  const smooth = state.settings.smoothScroll && !repeat;
  scrollElementTo(el, axis, position(el, axis) + size * fraction, smooth);
}

export function scrollToEdge(axis: Axis, end: boolean): void {
  const el = target(axis);
  if (!el) return;
  scrollElementTo(el, axis, end ? range(el, axis) : 0, state.settings.smoothScroll);
}

/** cs: make the next scrollable element in view the scroll target. */
export function cycleScrollTarget(): void {
  const list = scrollables('y').filter((el) => el === document.scrollingElement || rectInViewport(el.getBoundingClientRect()));
  if (list.length === 0) {
    toast('Nothing to scroll');
    return;
  }
  const current = target('y');
  const index = current ? list.indexOf(current) : -1;
  chosen = list[(index + 1) % list.length]!;
  lastClicked = null;
  if (chosen === document.scrollingElement) {
    flashOutline({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
    toast('Scroll target: page');
  } else {
    flashOutline(chosen.getBoundingClientRect());
    toast(`Scroll target: ${describe(chosen)}`);
  }
}
