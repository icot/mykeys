// Fuzzy tab switcher list, ported from altMx popup.js. Mounted in the
// toolbar popup and, for `T`, inside web pages. Text is set with
// textContent, never innerHTML, because the in-page copy runs inside
// arbitrary pages.

import { type RankedTab, fuzzyFilterTabs } from './fuzzy.ts';
import type { TabInfo } from './messages.ts';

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
  tabs: TabInfo[];
  currentWindowId: number | null;
  onSelect(tab: TabInfo): void;
}

export class TabSwitcherView {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly options: TabSwitcherOptions;
  private readonly windowNumbers: Map<number, number>;
  private filtered: RankedTab<TabInfo>[] = [];
  private selected = 0;

  constructor(options: TabSwitcherOptions) {
    this.options = options;
    // Short window numbers ("win 2") instead of Safari's large window ids.
    const ids = [...new Set(options.tabs.map((t) => t.windowId))].sort((a, b) => a - b);
    this.windowNumbers = new Map(ids.map((id, i) => [id, i + 1]));

    this.element = document.createElement('div');
    this.element.className = 'mk-palette';
    const bar = createSearchBar('search tabs...');
    this.input = bar.input;
    this.count = bar.count;
    this.list = document.createElement('ul');
    this.list.className = 'mk-results';
    this.element.append(bar.element, this.list);

    this.input.addEventListener('input', () => this.render());
    this.render();
  }

  private render(): void {
    const query = this.input.value;
    this.filtered = fuzzyFilterTabs(this.options.tabs, query);
    // With no query the list is in most-recently-used order and starts with
    // the current tab; preselect the previous tab so Enter switches back.
    const first = this.filtered[0];
    this.selected = !query.trim() && first && this.isCurrent(first) && this.filtered.length > 1 ? 1 : 0;
    this.count.textContent = `${this.filtered.length}/${this.options.tabs.length}`;
    this.list.replaceChildren(...this.filtered.map((tab, i) => this.renderItem(tab, i)));
    this.list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  private isCurrent(tab: TabInfo): boolean {
    return tab.active && tab.windowId === this.options.currentWindowId;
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
    } else if (tab.windowId !== this.options.currentWindowId) {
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

  private move(delta: number): void {
    const items = this.list.children;
    items[this.selected]?.classList.remove('mk-selected');
    this.selected = Math.max(0, Math.min(this.selected + delta, this.filtered.length - 1));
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
        const tab = this.filtered[this.selected];
        if (tab) this.options.onSelect(tab);
        return true;
      }
      default:
        return false;
    }
  }
}
