// Visual mode: a caret in page text, moved with Vim keys through WebKit's
// Selection.modify(). `v` switches between Caret (the selection moves) and
// Range (the selection extends); `y` copies the selection.

import { copyWithToast } from './clipboard.ts';
import { currentFindRange } from './find.ts';
import { type HintTarget, showHints } from './hints.ts';
import { type Mode, exitMode, pushMode, refreshStatus } from './modes.ts';
import { createUi, place, toast } from './ui.ts';

type Direction = 'forward' | 'backward';

const MOVES: Record<string, [Direction, string]> = {
  h: ['backward', 'character'],
  l: ['forward', 'character'],
  '<Left>': ['backward', 'character'],
  '<Right>': ['forward', 'character'],
  j: ['forward', 'line'],
  k: ['backward', 'line'],
  '<Down>': ['forward', 'line'],
  '<Up>': ['backward', 'line'],
  w: ['forward', 'word'],
  e: ['forward', 'word'],
  b: ['backward', 'word'],
  '0': ['backward', 'lineboundary'],
  '^': ['backward', 'lineboundary'],
  $: ['forward', 'lineboundary'],
  '(': ['backward', 'sentence'],
  ')': ['forward', 'sentence'],
  '{': ['backward', 'paragraph'],
  '}': ['forward', 'paragraph'],
  G: ['forward', 'documentboundary'],
};

const BLOCK_SELECTOR = 'p, li, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote, dd, dt, figcaption, caption, summary, label, div, section, article';

/** Rectangle of the selection's focus point (where the caret is drawn). */
function caretRect(sel: Selection): DOMRect | null {
  const node = sel.focusNode;
  if (!node) return null;
  const offset = sel.focusOffset;
  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  const direct = r.getClientRects()[0];
  if (direct && direct.height > 0) return direct;
  if (node.nodeType === Node.TEXT_NODE) {
    const len = (node as Text).length;
    if (offset < len) {
      r.setEnd(node, offset + 1);
      const next = r.getClientRects()[0];
      if (next) return new DOMRect(next.left, next.top, 0, next.height);
    }
    if (offset > 0) {
      r.setStart(node, offset - 1);
      r.setEnd(node, offset);
      const prev = r.getClientRects()[0];
      if (prev) return new DOMRect(prev.right, prev.top, 0, prev.height);
    }
  }
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return el?.getBoundingClientRect() ?? null;
}

function enter(sel: Selection, startInRange: boolean): void {
  let extend = startInRange;
  let count = '';
  let pendingG = false;
  const caret = createUi('div', 'caret');

  const draw = () => {
    const r = caretRect(sel);
    if (!r) {
      caret.style.display = 'none';
      return;
    }
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const el = sel.focusNode?.nodeType === Node.ELEMENT_NODE ? (sel.focusNode as Element) : sel.focusNode?.parentElement;
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const after = caretRect(sel);
      if (after) place(caret, after.left, after.top, 2, after.height);
    } else {
      place(caret, r.left, r.top, 2, r.height);
    }
    caret.style.display = 'block';
  };

  const move = (dir: Direction, granularity: string, times: number) => {
    for (let i = 0; i < times; i++) sel.modify(extend ? 'extend' : 'move', dir, granularity);
    draw();
  };

  const mode: Mode = {
    label: extend ? 'VISUAL' : 'CARET',
    swallowUnhandled: true,
    onKey(key) {
      if (pendingG) {
        pendingG = false;
        if (key === 'g') move('backward', 'documentboundary', 1);
        count = '';
        return true;
      }
      if (/^[1-9]$/.test(key) || (key === '0' && count !== '')) {
        count = (count + key).slice(0, 3);
        return true;
      }
      const times = count === '' ? 1 : Number(count);
      count = '';
      const m = MOVES[key];
      if (m) {
        move(m[0], m[1], times);
        return true;
      }
      switch (key) {
        case 'g':
          pendingG = true;
          return true;
        case 'v':
          extend = !extend;
          if (!extend && sel.focusNode) sel.collapse(sel.focusNode, sel.focusOffset);
          mode.label = extend ? 'VISUAL' : 'CARET';
          refreshStatus();
          draw();
          return true;
        case 'o':
          if (sel.anchorNode && sel.focusNode) {
            sel.setBaseAndExtent(sel.focusNode, sel.focusOffset, sel.anchorNode, sel.anchorOffset);
            draw();
          }
          return true;
        case 'y': {
          const text = sel.toString();
          if (text === '') {
            toast('Nothing selected; press v to start a selection');
            return true;
          }
          copyWithToast(text, 'selection');
          sel.removeAllRanges();
          exitMode(mode);
          return true;
        }
        case '<Esc>':
          sel.removeAllRanges();
          exitMode(mode);
          return true;
        default:
          return false;
      }
    },
    onExit() {
      caret.remove();
    },
  };

  pushMode(mode);
  draw();
}

/** Puts the caret on the first non-space character of the block. */
function caretAtBlock(target: HintTarget<{ node: Text; offset: number }>): void {
  const sel = window.getSelection();
  if (!sel) return;
  sel.collapse(target.data.node, target.data.offset);
  enter(sel, false);
}

/** One hint per text block in view, placed on its first visible character. */
function textBlockTargets(): HintTarget<{ node: Text; offset: number }>[] {
  const targets: HintTarget<{ node: Text; offset: number }>[] = [];
  const seen = new Set<Element>();
  const root = document.body ?? document.documentElement;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    const parent = text.parentElement;
    if (!parent || parent.closest('script, style, noscript, textarea, select, mykeys-ui')) continue;
    const offset = text.data.search(/\S/);
    if (offset === -1) continue;
    const block = parent.closest(BLOCK_SELECTOR) ?? parent;
    if (seen.has(block)) continue;
    const pr = parent.getBoundingClientRect();
    if (pr.bottom <= 0 || pr.top >= window.innerHeight || pr.width === 0) continue;
    r.setStart(text, offset);
    r.setEnd(text, offset + 1);
    const cr = r.getClientRects()[0];
    if (!cr || cr.bottom <= 0 || cr.top >= window.innerHeight || cr.right <= 0 || cr.left >= window.innerWidth) continue;
    seen.add(block);
    targets.push({ el: block, left: cr.left, top: cr.top, data: { node: text, offset } });
  }
  return targets;
}

function inView(r: Range): boolean {
  const rect = r.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight;
}

export function startVisual(): void {
  const sel = window.getSelection();
  if (!sel) return;
  const match = currentFindRange();
  if (match && inView(match)) {
    sel.collapse(match.startContainer, match.startOffset);
    enter(sel, false);
    return;
  }
  if (sel.rangeCount > 0 && !sel.isCollapsed && inView(sel.getRangeAt(0))) {
    enter(sel, true);
    return;
  }
  showHints(textBlockTargets(), caretAtBlock, 'text');
}
