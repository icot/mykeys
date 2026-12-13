// Every Normal-mode command that a key can be mapped to. The keymap parser
// checks names against this list; the help overlay and options page show the
// descriptions.

export type CommandGroup = 'scroll' | 'page' | 'hints' | 'tabs' | 'find' | 'misc';

export interface CommandInfo {
  group: CommandGroup;
  description: string;
}

export const COMMANDS = {
  scrollDown: { group: 'scroll', description: 'Scroll down' },
  scrollUp: { group: 'scroll', description: 'Scroll up' },
  scrollLeft: { group: 'scroll', description: 'Scroll left' },
  scrollRight: { group: 'scroll', description: 'Scroll right' },
  scrollHalfDown: { group: 'scroll', description: 'Scroll half a page down' },
  scrollHalfUp: { group: 'scroll', description: 'Scroll half a page up' },
  scrollTop: { group: 'scroll', description: 'Scroll to the top' },
  scrollBottom: { group: 'scroll', description: 'Scroll to the bottom' },
  scrollLeftmost: { group: 'scroll', description: 'Scroll all the way left' },
  scrollRightmost: { group: 'scroll', description: 'Scroll all the way right' },
  cycleScrollTarget: { group: 'scroll', description: 'Switch which scrollable element j/k scroll' },

  historyBack: { group: 'page', description: 'Go back in history' },
  historyForward: { group: 'page', description: 'Go forward in history' },
  reload: { group: 'page', description: 'Reload the page' },
  copyUrl: { group: 'page', description: 'Copy the page URL' },

  hintOpen: { group: 'hints', description: 'Click a link or button' },
  hintOpenNewTab: { group: 'hints', description: 'Open a link in a new tab' },
  hintOpenBackgroundTab: { group: 'hints', description: 'Open a link in a background tab' },
  hintCopyLink: { group: 'hints', description: 'Copy a link URL' },
  hintInput: { group: 'hints', description: 'Focus an input field' },
  focusFirstInput: { group: 'hints', description: 'Focus the first input field' },

  tabPrevious: { group: 'tabs', description: 'Go to the previous tab' },
  tabNext: { group: 'tabs', description: 'Go to the next tab' },
  tabClose: { group: 'tabs', description: 'Close the tab' },
  tabReopen: { group: 'tabs', description: 'Reopen the last closed tab' },
  openUrlNewTab: { group: 'tabs', description: 'Open a URL or search in a new tab (the tab switcher with % typed)' },
  openUrlCurrentTab: { group: 'tabs', description: 'Open a URL or search in this tab' },
  tabSwitcher: {
    group: 'tabs',
    description: 'Fuzzy tab switcher; % at the start opens a URL or search in a new tab, Ctrl-R searches closed tabs',
  },

  find: { group: 'find', description: 'Find in page' },
  findNext: { group: 'find', description: 'Next find match' },
  findPrevious: { group: 'find', description: 'Previous find match' },
  visualMode: { group: 'find', description: 'Caret / visual selection mode' },

  help: { group: 'misc', description: 'Show key bindings' },
  passThrough: { group: 'misc', description: 'Send keys to the page until Esc' },
  toggleSite: { group: 'misc', description: 'Disable or enable MyKeys on this site' },
} as const satisfies Record<string, CommandInfo>;

export type CommandName = keyof typeof COMMANDS;

export const GROUP_TITLES: Record<CommandGroup, string> = {
  scroll: 'Scroll',
  page: 'Page',
  hints: 'Link hints',
  tabs: 'Tabs',
  find: 'Find and visual mode',
  misc: 'Other',
};

export function isCommandName(name: string): name is CommandName {
  return Object.hasOwn(COMMANDS, name);
}
