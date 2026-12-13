// Fuzzy tab switcher list, ported from altMx popup.js. Mounted in the
// toolbar popup and, for `t` and `T`, inside web pages. Text is set with
// textContent, never innerHTML, because the in-page copy runs inside
// arbitrary pages.
//
// A query starting with `%` lists no tabs, only a row that opens the rest
// of the text as a URL or search in a new tab. Without `%`, that row
// appears when no tab matches. Ctrl-R switches the list between open tabs
// and tabs closed in this Safari session.

import { type RankedTab, fuzzyFilterTabs } from './fuzzy.ts';
import type { ClosedTab, TabInfo, TabList } from './messages.ts';
import { formatAgo } from './text.ts';
import { type ResolvedInput, resolveInput } from './url.ts';

export const OPEN_PREFIX = '%';

export interface SwitcherQuery {
  /** True when the query starts with OPEN_PREFIX. */
  open: boolean;
  /** The query without the prefix, trimmed. */
  text: string;
}

export function parseQuery(query: string): SwitcherQuery {
  const q = query.trimStart();
  if (q.startsWith(OPEN_PREFIX)) return { open: true, text: q.slice(OPEN_PREFIX.length).trim() };
  return { open: false, text: query.trim() };
}

export interface SearchBar {
  element: HTMLElement;
  prompt: HTMLElement;
  input: HTMLInputElement;
  count: HTMLElement;
}

export function createSearchBar(placeholder: string): SearchBar {
  const element = document.createElement('div');
  element.className = 'mk-search-bar';
  const prompt = document.createElement('span');
  prompt.className = 'mk-prompt';
  prompt.textContent = '>';
  const input = document.createElement('input');
  input.className = 'mk-query';
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = placeholder;
  const count = document.createElement('span');
  count.className = 'mk-count';
  element.append(prompt, input, count);
  return { element, prompt, input, count };
}

/** Appends `text` to `parent`, wrapping characters at `positions` in .mk-match spans. */
function appendHighlighted(parent: HTMLElement, text: string, positions: readonly number[]): void {
  if (positions.length === 0) {
    parent.textContent = text;
    return;
  }
  const marked = new Set(positions);
  let i = 0;
  while (i < text.length) {
    const isMatch = marked.has(i);
    let j = i + 1;
    while (j < text.length && marked.has(j) === isMatch) j++;
    const chunk = text.slice(i, j);
    if (isMatch) {
      const span = document.createElement('span');
      span.className = 'mk-match';
      span.textContent = chunk;
      parent.appendChild(span);
    } else {
      parent.appendChild(document.createTextNode(chunk));
    }
    i = j;
  }
}

function faviconPlaceholder(): HTMLElement {
  const div = document.createElement('div');
  div.className = 'mk-favicon-placeholder';
  return div;
}

export interface TabSwitcherOptions {
  /** Omitted when the tabs arrive later through setTabs. */
  tabs?: TabList;
  searchEngine: string;
  /** Text in the input when the view opens, e.g. OPEN_PREFIX for `T`. */
  initialQuery?: string;
  onSelect(tab: TabInfo): void;
  /** Called with the URL to open in a new tab. */
  onOpen(url: string): void;
  /** Called with the closed tab to reopen. */
  onRestore(tab: ClosedTab): void;
}

type RankedClosed = RankedTab<ClosedTab & { mru: number }>;

type Row = { tab: RankedTab<TabInfo> } | { closed: RankedClosed } | { open: ResolvedInput; text: string };

/** Fields renderItem needs from an open or a closed tab. */
interface ItemText {
  title: string;
  url: string;
  favIconUrl?: string;
  titlePositions: number[];
  urlPositions: number[];
}

function badge(className: string, text: string): HTMLElement {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

export class TabSwitcherView {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly prompt: HTMLElement;
  private readonly count: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly options: TabSwitcherOptions;
  /** Null until the tab list has arrived. */
  private tabs: TabList | null = null;
  private windowNumbers = new Map<number, number>();
  /** Which list the query searches; Ctrl-R toggles it. */
  private source: 'open' | 'closed' = 'open';
  private rows: Row[] = [];
  private selected = 0;

  constructor(options: TabSwitcherOptions) {
    this.options = options;

    this.element = document.createElement('div');
    this.element.className = 'mk-palette';
    const bar = createSearchBar(`search tabs, ${OPEN_PREFIX} to open a URL, Ctrl-R for closed tabs...`);
    this.prompt = bar.prompt;
    this.input = bar.input;
    this.count = bar.count;
    this.list = document.createElement('ul');
    this.list.className = 'mk-results';
    this.element.append(bar.element, this.list);

    this.input.addEventListener('input', () => this.render());
    if (options.initialQuery) {
      this.input.value = options.initialQuery;
      this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    }
    if (options.tabs) this.setTabs(options.tabs);
    else this.render();
  }

  /**
   * Sets the tab list. The in-page switcher mounts before the background
   * answers, so keys typed right after `t` or `T` go to the input instead of
   * running as commands.
   */
  setTabs(tabs: TabList): void {
    this.tabs = tabs;
    // Short window numbers ("win 2") instead of Safari's large window ids.
    const ids = [...new Set(tabs.tabs.map((t) => t.windowId))].sort((a, b) => a - b);
    this.windowNumbers = new Map(ids.map((id, i) => [id, i + 1]));
    this.render();
  }

  private render(): void {
    const query = this.input.value;
    const parsed = parseQuery(query);
    const closedSource = this.source === 'closed';
    let rows: Row[] = [];
    let total = 0;
    if (closedSource) {
      // Rank 0 = most recently closed, so an empty query lists newest first.
      const closed = (this.tabs?.closed ?? []).map((t, i) => ({ ...t, mru: i }));
      total = closed.length;
      if (!parsed.open) rows = fuzzyFilterTabs(closed, query).map((c) => ({ closed: c }));
    } else {
      const open = this.tabs?.tabs ?? [];
      total = open.length;
      if (!parsed.open) rows = fuzzyFilterTabs(open, query).map((tab) => ({ tab }));
    }
    const matches = rows.length;
    // Without the prefix, the open row stands in for "nothing matches", which
    // is unknown until the tabs have arrived.
    if (matches === 0 && (parsed.open || this.tabs)) {
      const open = resolveInput(parsed.text, this.options.searchEngine);
      if (open) rows.push({ open, text: parsed.text });
    }
    this.rows = rows;
    // With no query the open tabs are in most-recently-used order and start
    // with the current tab; preselect the previous tab so Enter switches back.
    const first = rows[0];
    this.selected = !query.trim() && first && 'tab' in first && this.isCurrent(first.tab) && matches > 1 ? 1 : 0;
    this.prompt.textContent = closedSource ? 'closed>' : '>';
    this.prompt.classList.toggle('mk-prompt-closed', closedSource);
    this.count.textContent = parsed.open ? 'new tab' : this.tabs ? `${matches}/${total}` : '';
    this.list.replaceChildren(...rows.map((row, i) => this.renderRow(row, i)));
    this.list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  private isCurrent(tab: TabInfo): boolean {
    return tab.active && tab.windowId === this.tabs?.currentWindowId;
  }

  private renderRow(row: Row, index: number): HTMLLIElement {
    if ('tab' in row) {
      const tab = row.tab;
      let tag: HTMLElement | null = null;
      if (this.isCurrent(tab)) tag = badge('mk-current-badge', 'current');
      else if (tab.windowId !== this.tabs?.currentWindowId) {
        tag = badge('mk-window-badge', `win ${this.windowNumbers.get(tab.windowId) ?? '?'}`);
      }
      return this.renderItem(tab, index, tag, () => this.options.onSelect(tab));
    }
    if ('closed' in row) {
      const tab = row.closed;
      const tag = badge('mk-window-badge', formatAgo(Date.now() - tab.closedAt));
      return this.renderItem(tab, index, tag, () => this.options.onRestore(tab));
    }
    return this.renderOpenItem(row.open, row.text, index);
  }

  private renderItem(item: ItemText, index: number, tag: HTMLElement | null, onPick: () => void): HTMLLIElement {
    const li = document.createElement('li');
    li.className = index === this.selected ? 'mk-item mk-selected' : 'mk-item';

    if (item.favIconUrl) {
      const img = document.createElement('img');
      img.className = 'mk-favicon';
      img.referrerPolicy = 'no-referrer';
      img.src = item.favIconUrl;
      img.onerror = () => img.replaceWith(faviconPlaceholder());
      li.appendChild(img);
    } else {
      li.appendChild(faviconPlaceholder());
    }

    const info = document.createElement('div');
    info.className = 'mk-tab-info';
    const title = document.createElement('div');
    title.className = 'mk-title';
    appendHighlighted(title, item.title, item.titlePositions);
    const url = document.createElement('div');
    url.className = 'mk-url';
    appendHighlighted(url, item.url, item.urlPositions);
    info.append(title, url);
    li.appendChild(info);
    if (tag) li.appendChild(tag);

    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      onPick();
    });
    return li;
  }

  private renderOpenItem(open: ResolvedInput, text: string, index: number): HTMLLIElement {
    const li = document.createElement('li');
    li.className = index === this.selected ? 'mk-item mk-open-item mk-selected' : 'mk-item mk-open-item';
    const icon = document.createElement('div');
    icon.className = 'mk-open-icon';
    icon.textContent = '↗';
    const info = document.createElement('div');
    info.className = 'mk-tab-info';
    const title = document.createElement('div');
    title.className = 'mk-title';
    title.textContent = `${open.search ? 'Search' : 'Open'} ${text}`;
    const url = document.createElement('div');
    url.className = 'mk-url';
    url.textContent = open.url;
    info.append(title, url);
    const badge = document.createElement('span');
    badge.className = 'mk-open-badge';
    badge.textContent = 'new tab';
    li.append(icon, info, badge);
    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.options.onOpen(open.url);
    });
    return li;
  }

  private move(delta: number): void {
    const items = this.list.children;
    items[this.selected]?.classList.remove('mk-selected');
    this.selected = Math.max(0, Math.min(this.selected + delta, this.rows.length - 1));
    const item = items[this.selected];
    item?.classList.add('mk-selected');
    item?.scrollIntoView({ block: 'nearest' });
  }

  /** Handles navigation keys (key notation from shared/keys.ts). Returns true when handled. */
  handleKey(key: string): boolean {
    switch (key) {
      case '<Down>':
      case '<Tab>':
      case '<Ctrl-n>':
      case '<Ctrl-j>':
        this.move(1);
        return true;
      case '<Up>':
      case '<Shift-Tab>':
      case '<Ctrl-p>':
      case '<Ctrl-k>':
        this.move(-1);
        return true;
      case '<Ctrl-r>':
        this.source = this.source === 'open' ? 'closed' : 'open';
        this.render();
        return true;
      case '<Enter>': {
        const row = this.rows[this.selected];
        if (!row) return true;
        if ('tab' in row) this.options.onSelect(row.tab);
        else if ('closed' in row) this.options.onRestore(row.closed);
        else this.options.onOpen(row.open.url);
        return true;
      }
      default:
        return false;
    }
  }
}
