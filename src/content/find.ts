// Find in page: / opens a find bar, n/N move between matches.
//
// Matches are drawn with the CSS Custom Highlight API, which colors Ranges
// without changing the page DOM. The ::highlight() rules have to be in a
// document-level stylesheet, so one is added to document.adoptedStyleSheets.

import { findMatches } from './find-match.ts';
import { type Mode, exitMode, pushMode } from './modes.ts';
import { createUi, holdFocus, sheet, toast } from './ui.ts';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'SELECT', 'OPTION', 'MYKEYS-UI']);
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'BLOCKQUOTE', 'SECTION',
  'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'MAIN', 'UL', 'OL', 'DL', 'DT', 'DD', 'TABLE', 'TR',
  'FIGURE', 'FIGCAPTION', 'BODY', 'FORM', 'FIELDSET', 'DETAILS', 'SUMMARY', 'CAPTION', 'BUTTON', 'LABEL',
]);

const HIGHLIGHT_ALL = 'mykeys-find';
const HIGHLIGHT_CURRENT = 'mykeys-find-current';
const highlightsSupported = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';

let lastQuery = '';
let ranges: Range[] = [];
let current = -1;
let stylesAdded = false;

function addHighlightStyles(): void {
  if (stylesAdded || !highlightsSupported) return;
  stylesAdded = true;
  const css = `
    ::highlight(${HIGHLIGHT_ALL}) { background-color: #ffd76e; color: #000; }
    ::highlight(${HIGHLIGHT_CURRENT}) { background-color: #ff9e64; color: #000; }
  `;
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet(css)];
}

interface TextIndex {
  nodes: Text[];
  texts: string[];
  breaks: boolean[];
}

/** Text nodes of visible elements, with a flag for where a new block starts. */
function indexText(): TextIndex {
  const visible = new Map<Element, boolean>();
  const blockOf = new Map<Element, Element | null>();
  const isVisible = (el: Element): boolean => {
    let v = visible.get(el);
    if (v === undefined) {
      v = typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true }) : true;
      visible.set(el, v);
    }
    return v;
  };
  const block = (el: Element): Element | null => {
    if (blockOf.has(el)) return blockOf.get(el)!;
    const b = BLOCK_TAGS.has(el.tagName) ? el : el.parentElement ? block(el.parentElement) : null;
    blockOf.set(el, b);
    return b;
  };

  const nodes: Text[] = [];
  const texts: string[] = [];
  const breaks: boolean[] = [];
  const root = document.body ?? document.documentElement;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      return isVisible(parent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  let prevBlock: Element | null | undefined;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    const b = block(text.parentElement!);
    nodes.push(text);
    texts.push(text.nodeValue!);
    breaks.push(prevBlock !== undefined && b !== prevBlock);
    prevBlock = b;
  }
  return { nodes, texts, breaks };
}

function search(query: string): void {
  ranges = [];
  current = -1;
  if (query !== '') {
    const index = indexText();
    for (const m of findMatches(index.texts, query, { breaks: index.breaks })) {
      const r = document.createRange();
      r.setStart(index.nodes[m.start.node]!, m.start.offset);
      r.setEnd(index.nodes[m.end.node]!, m.end.offset);
      ranges.push(r);
    }
  }
  if (highlightsSupported) {
    addHighlightStyles();
    CSS.highlights.set(HIGHLIGHT_ALL, new Highlight(...ranges));
    CSS.highlights.delete(HIGHLIGHT_CURRENT);
  }
}

/** Index of the first match at or below the top of the viewport. */
function firstInView(): number {
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i]!.getBoundingClientRect();
    if (r.height > 0 && r.top >= 0) return i;
  }
  return ranges.length > 0 ? 0 : -1;
}

function select(i: number): void {
  current = i;
  const range = ranges[i];
  if (!range) return;
  if (highlightsSupported) CSS.highlights.set(HIGHLIGHT_CURRENT, new Highlight(range));
  const r = range.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
    range.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
}

export function clearFind(): void {
  ranges = [];
  current = -1;
  if (highlightsSupported) {
    CSS.highlights.delete(HIGHLIGHT_ALL);
    CSS.highlights.delete(HIGHLIGHT_CURRENT);
  }
}

/** The current match, if find is active and it is still attached to the page. */
export function currentFindRange(): Range | null {
  const r = ranges[current];
  return r && !r.collapsed ? r : null;
}

function counter(): string {
  return ranges.length === 0 ? 'no matches' : `${current + 1}/${ranges.length}`;
}

export function startFind(): void {
  const bar = createUi('div', 'findbar');
  const prompt = document.createElement('span');
  prompt.className = 'prompt';
  prompt.textContent = '/';
  const input = document.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = lastQuery;
  const count = document.createElement('span');
  count.className = 'count';
  bar.append(prompt, input, count);

  const startX = window.scrollX;
  const startY = window.scrollY;
  const update = () => {
    search(input.value);
    if (ranges.length > 0) select(firstInView());
    count.textContent = input.value === '' ? '' : counter();
  };
  input.addEventListener('input', update);

  let accepted = false;
  const mode: Mode = {
    label: '',
    swallowUnhandled: false,
    onKey(key) {
      if (key === '<Esc>') {
        exitMode(mode);
        return true;
      }
      if (key === '<Enter>') {
        if (input.value === '' && lastQuery !== '') {
          input.value = lastQuery;
          update();
        }
        if (input.value !== '') lastQuery = input.value;
        accepted = ranges.length > 0;
        exitMode(mode);
        if (input.value !== '') toast(`${counter()}  /${lastQuery}`);
        return true;
      }
      return false;
    },
    onExit() {
      releaseFocus();
      bar.remove();
      if (!accepted) {
        clearFind();
        window.scrollTo({ left: startX, top: startY, behavior: 'instant' });
      }
    },
  };
  pushMode(mode);
  input.focus();
  const releaseFocus = holdFocus(input);
}

/** n / N. `delta` is +count or −count. */
export function findNext(delta: number): void {
  if (lastQuery === '') {
    toast('No previous search');
    return;
  }
  const stale = ranges.length === 0 || ranges.some((r) => r.collapsed);
  if (stale) {
    search(lastQuery);
    if (ranges.length === 0) {
      toast(`No matches for ${lastQuery}`);
      return;
    }
    const first = firstInView();
    select(delta > 0 ? first : (first - 1 + ranges.length) % ranges.length);
    delta -= Math.sign(delta);
  }
  if (delta !== 0) {
    const n = ranges.length;
    select((((current + delta) % n) + n) % n);
  }
  toast(`${counter()}  /${lastQuery}`);
}
