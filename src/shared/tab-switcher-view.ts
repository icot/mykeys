// Fuzzy tab switcher list, ported from altMx popup.js. Mounted in the
// toolbar popup and, for `T` and `t`, inside web pages. Text is set with
// textContent, never innerHTML, because the in-page copy runs inside
// arbitrary pages.
//
// A query starting with `%` lists no tabs, only a row that opens the rest
// of the text as a URL or search in a new tab. Without `%`, that row
// appears when no tab matches.

import { type RankedTab, fuzzyFilterTabs } from './fuzzy.ts';
import type { TabInfo, TabList } from './messages.ts';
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
  return { element, input, count };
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
  /** Text in the input when the view opens, e.g. OPEN_PREFIX for `t`. */
  initialQuery?: string;
  onSelect(tab: TabInfo): void;
  /** Called with the URL to open in a new tab. */
  onOpen(url: string): void;
}

type Row = { tab: RankedTab<TabInfo> } | { open: ResolvedInput; text: string };

export class TabSwitcherView {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly options: TabSwitcherOptions;
  /** Null until the tab list has arrived. */
  private tabs: TabList | null = null;
  private windowNumbers = new Map<number, number>();
  private rows: Row[] = [];
  private selected = 0;

  constructor(options: TabSwitcherOptions) {
    this.options = options;

    this.element = document.createElement('div');
    this.element.className = 'mk-palette';
    const bar = createSearchBar(`search tabs, ${OPEN_PREFIX} to open a URL...`);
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
    const all = this.tabs?.tabs ?? [];
    const tabs = parsed.open ? [] : fuzzyFilterTabs(all, query);
    const rows: Row[] = tabs.map((tab) => ({ tab }));
    // Without the prefix, the open row stands in for "no tab matches", which
    // is unknown until the tabs have arrived.
    if (tabs.length === 0 && (parsed.open || this.tabs)) {
      const open = resolveInput(parsed.text, this.options.searchEngine);
      if (open) rows.push({ open, text: parsed.text });
    }
    this.rows = rows;
    // With no query the list is in most-recently-used order and starts with
    // the current tab; preselect the previous tab so Enter switches back.
    const first = tabs[0];
    this.selected = !query.trim() && first && this.isCurrent(first) && tabs.length > 1 ? 1 : 0;
    this.count.textContent = parsed.open ? 'new tab' : this.tabs ? `${tabs.length}/${all.length}` : '';
    this.list.replaceChildren(
      ...rows.map((row, i) => ('tab' in row ? this.renderItem(row.tab, i) : this.renderOpenItem(row.open, row.text, i))),
    );
    this.list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  private isCurrent(tab: TabInfo): boolean {
    return tab.active && tab.windowId === this.tabs?.currentWindowId;
  }

  private renderItem(tab: RankedTab<TabInfo>, index: number): HTMLLIElement {
    const li = document.createElement('li');
    li.className = index === this.selected ? 'mk-item mk-selected' : 'mk-item';

    if (tab.favIconUrl) {
      const img = document.createElement('img');
      img.className = 'mk-favicon';
      img.referrerPolicy = 'no-referrer';
      img.src = tab.favIconUrl;
      img.onerror = () => img.replaceWith(faviconPlaceholder());
      li.appendChild(img);
    } else {
      li.appendChild(faviconPlaceholder());
    }

    const info = document.createElement('div');
    info.className = 'mk-tab-info';
    const title = document.createElement('div');
    title.className = 'mk-title';
    appendHighlighted(title, tab.title, tab.titlePositions);
    const url = document.createElement('div');
    url.className = 'mk-url';
    appendHighlighted(url, tab.url, tab.urlPositions);
    info.append(title, url);
    li.appendChild(info);

    if (this.isCurrent(tab)) {
      const badge = document.createElement('span');
      badge.className = 'mk-current-badge';
      badge.textContent = 'current';
      li.appendChild(badge);
    } else if (tab.windowId !== this.tabs?.currentWindowId) {
      const badge = document.createElement('span');
      badge.className = 'mk-window-badge';
      badge.textContent = `win ${this.windowNumbers.get(tab.windowId) ?? '?'}`;
      li.appendChild(badge);
    }

    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.options.onSelect(tab);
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
      case '<Enter>': {
        const row = this.rows[this.selected];
        if (row && 'tab' in row) this.options.onSelect(row.tab);
        else if (row) this.options.onOpen(row.open.url);
        return true;
      }
      default:
        return false;
    }
  }
}
