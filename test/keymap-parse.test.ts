import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKeymap, keysByCommand } from '../src/shared/keymap-parse.ts';

test('defaults load without problems', () => {
  const { keymap, problems } = buildKeymap('');
  assert.deepEqual(problems, []);
  assert.equal(keymap.bindings.get('j')?.command, 'scrollDown');
  assert.equal(keymap.bindings.get('g g')?.command, 'scrollTop');
  assert.equal(keymap.bindings.get('<Alt-s>')?.command, 'toggleSite');
  assert.equal(keymap.settings.scrollStep, 70);
});

test('map, unmap, set', () => {
  const { keymap, problems } = buildKeymap(['map J tabNext', 'unmap x', 'set scrollStep 120', '# comment', ''].join('\n'));
  assert.deepEqual(problems, []);
  assert.equal(keymap.bindings.get('J')?.command, 'tabNext');
  assert.equal(keymap.bindings.has('x'), false);
  assert.equal(keymap.settings.scrollStep, 120);
});

test('closedTabsMax is 500 by default and accepts 0 to 5000', () => {
  assert.equal(buildKeymap('').keymap.settings.closedTabsMax, 500);
  assert.equal(buildKeymap('set closedTabsMax 0').keymap.settings.closedTabsMax, 0);
  assert.equal(buildKeymap('set closedTabsMax 5000').keymap.settings.closedTabsMax, 5000);
  for (const bad of ['-1', '5001', '1.5', 'many']) {
    const { keymap, problems } = buildKeymap(`set closedTabsMax ${bad}`);
    assert.equal(keymap.settings.closedTabsMax, 500);
    assert.match(problems[0]!.message, /closedTabsMax must be an integer from 0 to 5000/);
  }
});

test('unmapAll starts from an empty keymap', () => {
  const { keymap } = buildKeymap('unmapAll\nmap j scrollDown');
  assert.deepEqual([...keymap.bindings.keys()], ['j']);
});

test('errors carry line numbers', () => {
  const { problems } = buildKeymap(['map j', 'map q noSuchCommand', 'set nope 1', 'set scrollStep abc', 'frobnicate', 'map 3x reload'].join('\n'));
  assert.deepEqual(
    problems.map((p) => [p.line, p.level]),
    [[1, 'error'], [2, 'error'], [3, 'error'], [4, 'error'], [5, 'error'], [6, 'error']],
  );
  assert.match(problems[1]!.message, /unknown command "noSuchCommand"/);
});

test('a binding that shares a prefix replaces the old ones with a warning', () => {
  const { keymap, problems } = buildKeymap('map g reload');
  assert.equal(keymap.bindings.get('g')?.command, 'reload');
  assert.equal(keymap.bindings.has('g g'), false);
  assert.equal(keymap.bindings.has('g i'), false);
  assert.equal(problems.length, 1);
  assert.equal(problems[0]!.level, 'warning');
  assert.match(problems[0]!.message, /gg/);
});

test('keysByCommand inverts the bindings', () => {
  const { keymap } = buildKeymap('map J tabNext');
  assert.deepEqual(keysByCommand(keymap).get('tabNext'), ['R', 'J']);
});

test('theme is auto by default and accepts light and dark', () => {
  assert.equal(buildKeymap('').keymap.settings.theme, 'auto');
  assert.equal(buildKeymap('set theme dark').keymap.settings.theme, 'dark');
  const { keymap, problems } = buildKeymap('set theme blue');
  assert.equal(keymap.settings.theme, 'auto');
  assert.match(problems[0]!.message, /theme must be auto, light or dark/);
});

test('set light.<color> changes that color of the light theme only', () => {
  const { keymap, problems } = buildKeymap('set light.accent #8250DF\nset dark.bg #000');
  assert.deepEqual(problems, []);
  assert.equal(keymap.settings.colors.light.accent, '#8250DF');
  assert.equal(keymap.settings.colors.dark.accent, '#7aa2f7');
  assert.equal(keymap.settings.colors.dark.bg, '#000');
  // The defaults are copied, not shared between keymaps.
  assert.equal(buildKeymap('').keymap.settings.colors.light.accent, '#0969da');
});

test('color settings reject unknown names and values that are not hex colors', () => {
  const messages = (text: string) => buildKeymap(text).problems.map((p) => p.message);
  assert.deepEqual(messages('set dark.nope #000000'), ['unknown setting "dark.nope"']);
  assert.deepEqual(messages('set sepia.bg #000000'), ['unknown setting "sepia.bg"']);
  assert.deepEqual(messages('set dark.bg.x #000000'), ['unknown setting "dark.bg.x"']);
  assert.deepEqual(messages('set colors #000000'), ['unknown setting "colors"']);
  for (const bad of ['red', '#12345', '#ggg', 'rgb(0,0,0)', '#000;}']) {
    assert.deepEqual(messages(`set dark.bg ${bad}`), ['dark.bg must be a hex color such as #1a1b26']);
  }
});
