// Options page: keymap text editor with per-line problems, disabled sites,
// and reference tables for bindings, commands and settings.

import { COMMANDS, type CommandName, GROUP_TITLES } from '../shared/commands.ts';
import { DEFAULT_KEYMAP } from '../shared/default-keymap.ts';
import { type Keymap, buildKeymap, keysByCommand } from '../shared/keymap-parse.ts';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings.ts';
import { STORAGE_KEYS, loadConfig, parseSites } from '../shared/storage.ts';
import { COLOR_NAMES, COLOR_USES } from '../shared/theme.ts';
import css from './options.css';

const SYNTAX = `# Lines are applied on top of the defaults, in order.
map J tabNext                 # add a binding (keys, then command name)
map <Ctrl-d> scrollHalfDown   # <Ctrl-x> <Alt-x> <Shift-Tab> <Esc> <Enter> <Space>
unmap x                       # remove a binding
unmapAll                      # remove every default binding
set scrollStep 100            # change a setting
set theme light               # auto (follows macOS), light or dark
set dark.accent #bb9af7       # one color of one theme (names under Colors in effect)`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function table(headers: string[], rows: Array<Array<string | Node>>): HTMLTableElement {
  const t = el('table');
  const head = t.createTHead().insertRow();
  for (const h of headers) head.appendChild(el('th', { textContent: h }));
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((cell, i) => {
      const td = tr.insertCell();
      td.append(cell);
      if (i === 0) td.className = 'mono';
    });
  }
  return t;
}

function bindingRows(keymap: Keymap): string[][] {
  const byCommand = keysByCommand(keymap);
  const rows: string[][] = [];
  for (const [name, info] of Object.entries(COMMANDS)) {
    const keys = byCommand.get(name as CommandName);
    if (keys) rows.push([keys.join('  '), name, `${GROUP_TITLES[info.group]}: ${info.description}`]);
  }
  return rows;
}

function swatch(color: string): HTMLElement {
  const span = el('span', { className: 'mono' });
  const box = el('span', { className: 'swatch' });
  box.style.background = color;
  span.append(box, color);
  return span;
}

function colorRows(settings: Settings): Array<Array<string | Node>> {
  return COLOR_NAMES.map((name) => [name, swatch(settings.colors.light[name]), swatch(settings.colors.dark[name]), COLOR_USES[name]]);
}

function commandRows(): string[][] {
  const defaults = keysByCommand(buildKeymap('').keymap);
  return Object.entries(COMMANDS).map(([name, info]) => [
    name,
    (defaults.get(name as CommandName) ?? []).join('  ') || '(none)',
    info.description,
  ]);
}

async function main(): Promise<void> {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  const config = await loadConfig();
  const root = document.getElementById('root')!;

  const keymapInput = el('textarea', { id: 'keymap', spellcheck: false, value: config.keymapText, rows: 14 });
  keymapInput.placeholder = '# Your changes, for example:\nmap J tabNext';
  const problemsList = el('ul', { className: 'problems' });
  const sitesInput = el('textarea', { id: 'sites', spellcheck: false, value: config.disabledSites.join('\n'), rows: 5 });
  sitesInput.placeholder = 'mail.google.com\ndocs.google.com';
  const saveButton = el('button', { textContent: 'Save' });
  const saveStatus = el('span', { className: 'save-status' });
  const effective = el('div');

  const refresh = () => {
    const { keymap, problems } = buildKeymap(keymapInput.value);
    problemsList.replaceChildren(
      ...problems.map((p) => el('li', { className: p.level }, `Line ${p.line}: ${p.level === 'error' ? 'error' : 'warning'}: ${p.message}`)),
    );
    effective.replaceChildren(
      table(['Keys', 'Command', 'Description'], bindingRows(keymap)),
      el('h3', { textContent: 'Settings in effect' }),
      table(
        ['Setting', 'Value', 'Default'],
        Object.entries(DEFAULT_SETTINGS)
          .filter(([name]) => name !== 'colors')
          .map(([name, def]) => [name, String(keymap.settings[name as keyof typeof DEFAULT_SETTINGS]), String(def)]),
      ),
      el('h3', { textContent: 'Colors in effect' }),
      el('p', { textContent: 'Colors of the tab switcher, help, find bar and status. Change one with set light.<color> or set dark.<color> and a hex value.' }),
      table(['Color', 'Light', 'Dark', 'Used for'], colorRows(keymap.settings)),
    );
    return problems;
  };

  const save = async () => {
    const problems = refresh();
    const disabledSites = parseSites(sitesInput.value);
    await browser.storage.local.set({
      [STORAGE_KEYS.keymapText]: keymapInput.value,
      [STORAGE_KEYS.disabledSites]: disabledSites,
    });
    const errors = problems.filter((p) => p.level === 'error').length;
    saveStatus.textContent = errors > 0 ? `Saved. ${errors} line(s) with errors are skipped.` : 'Saved. Open tabs use the new keys now.';
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  keymapInput.addEventListener('input', () => {
    saveStatus.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(refresh, 200);
  });
  sitesInput.addEventListener('input', () => {
    saveStatus.textContent = '';
  });
  saveButton.addEventListener('click', () => void save());
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      void save();
    }
  });

  root.append(
    el('h1', { textContent: 'MyKeys settings' }),
    el('h2', { textContent: 'Key bindings' }),
    el('pre', { className: 'syntax', textContent: SYNTAX }),
    keymapInput,
    problemsList,
    el('h2', { textContent: 'Disabled sites' }),
    el('p', { textContent: 'One host per line. A host also covers its subdomains. Alt-s on a page adds or removes that page\'s host.' }),
    sitesInput,
    el('div', { className: 'actions' }, saveButton, saveStatus),
    el('h2', { textContent: 'Bindings in effect' }),
    effective,
    el('h2', { textContent: 'Commands' }),
    table(['Command', 'Default keys', 'Description'], commandRows()),
    el('h2', { textContent: 'Default keymap' }),
    el('pre', { className: 'syntax', textContent: DEFAULT_KEYMAP.trim() }),
  );
  refresh();
}

void main();
