// Configuration kept in browser.storage.local.

export const STORAGE_KEYS = {
  keymapText: 'keymapText',
  disabledSites: 'disabledSites',
} as const;

export interface StoredConfig {
  keymapText: string;
  disabledSites: string[];
}

export async function loadConfig(): Promise<StoredConfig> {
  const raw = await browser.storage.local.get([STORAGE_KEYS.keymapText, STORAGE_KEYS.disabledSites]);
  const keymapText = raw[STORAGE_KEYS.keymapText];
  const disabledSites = raw[STORAGE_KEYS.disabledSites];
  return {
    keymapText: typeof keymapText === 'string' ? keymapText : '',
    disabledSites: Array.isArray(disabledSites) ? disabledSites.filter((s): s is string => typeof s === 'string') : [],
  };
}

/** One host per line; blank lines and # comments are ignored. */
export function parseSites(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l !== '' && !l.startsWith('#'));
}

/** `google.com` disables google.com and every subdomain of it. */
export function isSiteDisabled(host: string, sites: readonly string[]): boolean {
  const h = host.toLowerCase();
  return sites.some((s) => h === s || h.endsWith(`.${s}`));
}
