// The keymap, settings and disabled-site list in effect for this frame.
// Starts with the defaults synchronously (keys can arrive before storage
// answers) and reloads whenever the options page saves.

import { type Keymap, buildKeymap } from '../shared/keymap-parse.ts';
import type { Settings } from '../shared/settings.ts';
import { STORAGE_KEYS, isSiteDisabled, loadConfig } from '../shared/storage.ts';
import { Dispatcher } from './dispatcher.ts';

export interface State {
  keymap: Keymap;
  settings: Settings;
  dispatcher: Dispatcher;
  disabledSites: string[];
}

function fromConfig(keymapText: string, disabledSites: string[]): State {
  const { keymap } = buildKeymap(keymapText);
  return {
    keymap,
    settings: keymap.settings,
    dispatcher: new Dispatcher(keymap.bindings.values()),
    disabledSites,
  };
}

export let state: State = fromConfig('', []);

const reloadListeners: Array<() => void> = [];

/** Calls `fn` each time the config has been loaded, the first time included. */
export function onStateReload(fn: () => void): void {
  reloadListeners.push(fn);
}

export function siteDisabled(): boolean {
  return isSiteDisabled(location.hostname, state.disabledSites);
}

async function reload(): Promise<void> {
  const config = await loadConfig();
  state = fromConfig(config.keymapText, config.disabledSites);
  for (const fn of reloadListeners) fn();
}

export function initState(): void {
  void reload();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (STORAGE_KEYS.keymapText in changes || STORAGE_KEYS.disabledSites in changes) void reload();
  });
}
