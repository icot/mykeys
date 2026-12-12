// Normal-mode command handlers. Typed Record<CommandName, …> so a command
// added to shared/commands.ts without a handler fails the type check.

import type { CommandName } from '../shared/commands.ts';
import { sendMessage } from '../shared/messages.ts';
import { STORAGE_KEYS } from '../shared/storage.ts';
import { copyWithToast } from './clipboard.ts';
import { findNext, startFind } from './find.ts';
import { showHelp } from './help.ts';
import { focusFirstInput, hintCopyLink, hintInput, hintOpen, hintOpenInTab } from './hints.ts';
import { type Mode, exitMode, pushMode } from './modes.ts';
import { openOmnibar } from './omnibar.ts';
import { cycleScrollTarget, scrollByPage, scrollByPixels, scrollToEdge } from './scroll.ts';
import { siteDisabled, state } from './state.ts';
import { toast } from './ui.ts';
import { startVisual } from './visual.ts';

export interface CommandContext {
  count: number;
  /** True while the key is held down (auto-repeat). */
  repeat: boolean;
}

function send(message: Parameters<typeof sendMessage>[0]): void {
  sendMessage(message).catch((e: unknown) => toast(`MyKeys: ${e instanceof Error ? e.message : String(e)}`, 4000));
}

function passThrough(): void {
  const mode: Mode = {
    label: 'PASS',
    swallowUnhandled: false,
    onKey(key) {
      if (key !== '<Esc>') return false;
      exitMode(mode);
      return true;
    },
  };
  pushMode(mode);
}

async function toggleSite(): Promise<void> {
  const host = location.hostname;
  if (!host) return;
  const disabling = !siteDisabled();
  const sites = disabling
    ? [...state.disabledSites, host]
    : state.disabledSites.filter((s) => host !== s && !host.endsWith(`.${s}`));
  await browser.storage.local.set({ [STORAGE_KEYS.disabledSites]: sites });
  toast(disabling ? `MyKeys off on ${host} (Alt-s turns it back on)` : `MyKeys on for ${host}`);
}

export const HANDLERS: Record<CommandName, (ctx: CommandContext) => void> = {
  scrollDown: (c) => scrollByPixels('y', state.settings.scrollStep * c.count, c.repeat),
  scrollUp: (c) => scrollByPixels('y', -state.settings.scrollStep * c.count, c.repeat),
  scrollLeft: (c) => scrollByPixels('x', -state.settings.scrollStep * c.count, c.repeat),
  scrollRight: (c) => scrollByPixels('x', state.settings.scrollStep * c.count, c.repeat),
  scrollHalfDown: (c) => scrollByPage('y', 0.5 * c.count, c.repeat),
  scrollHalfUp: (c) => scrollByPage('y', -0.5 * c.count, c.repeat),
  scrollTop: () => scrollToEdge('y', false),
  scrollBottom: () => scrollToEdge('y', true),
  scrollLeftmost: () => scrollToEdge('x', false),
  scrollRightmost: () => scrollToEdge('x', true),
  cycleScrollTarget: () => cycleScrollTarget(),

  historyBack: (c) => history.go(-c.count),
  historyForward: (c) => history.go(c.count),
  reload: () => location.reload(),
  copyUrl: () => copyWithToast(location.href, 'URL'),

  hintOpen: () => hintOpen(),
  hintOpenNewTab: () => hintOpenInTab(true),
  hintOpenBackgroundTab: () => hintOpenInTab(false),
  hintCopyLink: () => hintCopyLink(),
  hintInput: () => hintInput(),
  focusFirstInput: () => focusFirstInput(),

  tabPrevious: (c) => send({ type: 'tabs.activateRelative', delta: -c.count }),
  tabNext: (c) => send({ type: 'tabs.activateRelative', delta: c.count }),
  tabClose: () => send({ type: 'tabs.close' }),
  tabReopen: () => send({ type: 'tabs.reopen' }),
  openUrlNewTab: () => openOmnibar('openNew'),
  openUrlCurrentTab: () => openOmnibar('openCurrent'),
  tabSwitcher: () => openOmnibar('tabs'),

  find: () => startFind(),
  findNext: (c) => findNext(c.count),
  findPrevious: (c) => findNext(-c.count),
  visualMode: () => startVisual(),

  help: () => showHelp(),
  passThrough: () => passThrough(),
  toggleSite: () => {
    toggleSite().catch((e: unknown) => toast(`MyKeys: ${String(e)}`));
  },
};
