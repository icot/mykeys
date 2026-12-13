// Values changed with `set <name> <value>` lines in the keymap text.

export interface Settings {
  /** Pixels per j/k/h/l press. */
  scrollStep: number;
  smoothScroll: boolean;
  /** Characters used for hint labels. */
  hintChars: string;
  /** Search URL for non-URL text typed into the omnibar; %s is the query. */
  searchEngine: string;
  /** Blur inputs that the page focuses by script before you type or click. */
  blurAutofocus: boolean;
  /** Closed tabs kept for X and Ctrl-R in the tab switcher; 0 keeps none. */
  closedTabsMax: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  scrollStep: 70,
  smoothScroll: true,
  hintChars: 'asdfgqwertzxcvb',
  searchEngine: 'https://www.google.com/search?q=%s',
  blurAutofocus: true,
  closedTabsMax: 500,
};

export type SettingName = keyof Settings;

export function isSettingName(name: string): name is SettingName {
  return Object.hasOwn(DEFAULT_SETTINGS, name);
}

function parseBool(raw: string): boolean | null {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return null;
}

/** Applies one `set` line to `settings`. Returns an error message or null. */
export function applySetting(settings: Settings, name: SettingName, raw: string): string | null {
  switch (name) {
    case 'scrollStep': {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 5000) return 'scrollStep must be an integer from 1 to 5000';
      settings.scrollStep = n;
      return null;
    }
    case 'closedTabsMax': {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 5000) return 'closedTabsMax must be an integer from 0 to 5000';
      settings.closedTabsMax = n;
      return null;
    }
    case 'smoothScroll':
    case 'blurAutofocus': {
      const b = parseBool(raw);
      if (b === null) return `${name} must be true or false`;
      settings[name] = b;
      return null;
    }
    case 'hintChars': {
      const chars = [...raw];
      if (chars.length < 2) return 'hintChars needs at least 2 characters';
      if (new Set(chars).size !== chars.length) return 'hintChars has a repeated character';
      if (raw !== raw.toLowerCase()) return 'hintChars must be lowercase';
      settings.hintChars = raw;
      return null;
    }
    case 'searchEngine': {
      if (!/^https?:\/\//.test(raw) || !raw.includes('%s')) {
        return 'searchEngine must be an http(s) URL containing %s';
      }
      settings.searchEngine = raw;
      return null;
    }
  }
}
