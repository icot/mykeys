// ? — overlay listing the current bindings.

import { COMMANDS, type CommandGroup, GROUP_TITLES } from '../shared/commands.ts';
import { keysByCommand } from '../shared/keymap-parse.ts';
import { type Mode, exitMode, pushMode } from './modes.ts';
import { state } from './state.ts';
import { createUi } from './ui.ts';

/** Keys inside modes, which the keymap does not change. */
const FIXED_KEYS: Array<[string, Array<[string, string]>]> = [
  ['In hints', [
    ['hint letters', 'Select the labelled element'],
    ['<Backspace>', 'Undo the last letter'],
    ['<Esc>', 'Cancel'],
  ]],
  ['In the omnibar and tab switcher', [
    ['<Up> <Down> <Tab> <Shift-Tab>', 'Move the selection'],
    ['<Ctrl-n> <Ctrl-p> <Ctrl-j> <Ctrl-k>', 'Move the selection'],
    ['<Enter>', 'Open / switch'],
    ['<Esc>', 'Close'],
  ]],
  ['In the find bar', [
    ['<Enter>', 'Keep the matches; n/N move between them'],
    ['<Esc>', 'Cancel and scroll back'],
  ]],
  ['In visual mode', [
    ['h l j k', 'Character / line'],
    ['w e b', 'Word'],
    ['0 $', 'Line start / end'],
    ['( ) { }', 'Sentence / paragraph'],
    ['gg G', 'Document start / end'],
    ['v', 'Switch between caret and selection'],
    ['o', 'Swap selection ends'],
    ['y', 'Copy the selection'],
    ['<Esc>', 'Exit'],
  ]],
  ['Elsewhere', [
    ['<Esc> in an input', 'Leave the input'],
    ['<Esc>', 'Clear find highlights'],
    ['count before a key', 'Repeat, e.g. 5j'],
  ]],
];

function table(rows: Array<[string, string]>): HTMLTableElement {
  const t = document.createElement('table');
  for (const [keys, description] of rows) {
    const tr = t.insertRow();
    const k = tr.insertCell();
    k.className = 'keys';
    k.textContent = keys;
    tr.insertCell().textContent = description;
  }
  return t;
}

export function showHelp(): void {
  const panel = createUi('div', 'help');
  const byCommand = keysByCommand(state.keymap);
  const groups = new Map<CommandGroup, Array<[string, string]>>();
  for (const [name, info] of Object.entries(COMMANDS)) {
    const keys = byCommand.get(name as keyof typeof COMMANDS);
    if (!keys) continue;
    const rows = groups.get(info.group) ?? [];
    rows.push([keys.join(' '), info.description]);
    groups.set(info.group, rows);
  }
  for (const [group, rows] of groups) {
    const h = document.createElement('h2');
    h.textContent = GROUP_TITLES[group];
    panel.append(h, table(rows));
  }
  for (const [title, rows] of FIXED_KEYS) {
    const h = document.createElement('h2');
    h.textContent = title;
    panel.append(h, table(rows));
  }
  const footer = document.createElement('div');
  footer.className = 'footer';
  footer.textContent = 'Change bindings in Safari › Settings › Extensions › MyKeys › Settings. j/k scroll, Esc or ? closes.';
  panel.appendChild(footer);

  const mode: Mode = {
    label: '',
    swallowUnhandled: true,
    onKey(key) {
      if (key === '<Esc>' || key === '?' || key === 'q') exitMode(mode);
      else if (key === 'j') panel.scrollBy({ top: 60 });
      else if (key === 'k') panel.scrollBy({ top: -60 });
      else if (key === 'd') panel.scrollBy({ top: panel.clientHeight / 2 });
      else if (key === 'u') panel.scrollBy({ top: -panel.clientHeight / 2 });
      else return false;
      return true;
    },
    onExit() {
      panel.remove();
    },
  };
  pushMode(mode);
}
