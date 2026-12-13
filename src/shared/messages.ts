// Messages between the content script / popup and the background worker.

export type OmnibarKind = 'openNew' | 'openCurrent' | 'tabs';

export type Message =
  | { type: 'tabs.activateRelative'; delta: number }
  | { type: 'tabs.close' }
  | { type: 'tabs.reopen' }
  | { type: 'tabs.restoreClosed'; tabId: number; closedAt: number }
  | { type: 'tabs.list' }
  | { type: 'tabs.activate'; tabId: number; windowId: number }
  | { type: 'tabs.open'; url: string; where: 'current' | 'new' | 'background' }
  | { type: 'ui.omnibar'; kind: OmnibarKind };

export interface TabInfo {
  id: number;
  windowId: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active: boolean;
  /** Most-recently-used rank, 0 = most recent. */
  mru: number;
}

/** A tab closed in this Safari session, kept by the background for X and Ctrl-R. */
export interface ClosedTab {
  /** The closed tab's id; with closedAt it identifies the entry. */
  tabId: number;
  url: string;
  title: string;
  favIconUrl?: string;
  windowId: number;
  index: number;
  /** Date.now() when the tab was closed. */
  closedAt: number;
}

export interface TabList {
  tabs: TabInfo[];
  currentWindowId: number | null;
  /** Closed tabs, most recently closed first. */
  closed: ClosedTab[];
}

interface Responses {
  'tabs.list': TabList;
}

export type ResponseTo<M extends Message> = M['type'] extends keyof Responses ? Responses[M['type']] : void;

export function sendMessage<M extends Message>(message: M): Promise<ResponseTo<M>> {
  return browser.runtime.sendMessage(message) as Promise<ResponseTo<M>>;
}

export function isMessage(value: unknown): value is Message {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}
