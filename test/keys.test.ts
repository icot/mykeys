import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type KeyEventLike, normalizeKey, parseKeySequence } from '../src/shared/keys.ts';

function ev(key: string, code: string, mods: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods };
}

test('printable keys keep shift in the character', () => {
  assert.equal(normalizeKey(ev('j', 'KeyJ')), 'j');
  assert.equal(normalizeKey(ev('G', 'KeyG', { shiftKey: true })), 'G');
  assert.equal(normalizeKey(ev('?', 'Slash', { shiftKey: true })), '?');
  assert.equal(normalizeKey(ev('$', 'Digit4', { shiftKey: true })), '$');
});

test('named keys and modifiers', () => {
  assert.equal(normalizeKey(ev('Escape', 'Escape')), '<Esc>');
  assert.equal(normalizeKey(ev(' ', 'Space')), '<Space>');
  assert.equal(normalizeKey(ev('Tab', 'Tab', { shiftKey: true })), '<Shift-Tab>');
  assert.equal(normalizeKey(ev('d', 'KeyD', { ctrlKey: true })), '<Ctrl-d>');
  assert.equal(normalizeKey(ev('ArrowDown', 'ArrowDown')), '<Down>');
});

test('Option+letter reads the letter from event.code', () => {
  assert.equal(normalizeKey(ev('ß', 'KeyS', { altKey: true })), '<Alt-s>');
  assert.equal(normalizeKey(ev('ˆ', 'KeyI', { altKey: true })), '<Alt-i>');
  assert.equal(normalizeKey(ev('Í', 'KeyS', { altKey: true, shiftKey: true })), '<Alt-S>');
  assert.equal(normalizeKey(ev('Dead', 'KeyE', { altKey: true })), '<Alt-e>');
});

test('ignored events', () => {
  assert.equal(normalizeKey(ev('c', 'KeyC', { metaKey: true })), null);
  assert.equal(normalizeKey(ev('Shift', 'ShiftLeft', { shiftKey: true })), null);
  assert.equal(normalizeKey(ev('a', 'KeyA', { isComposing: true })), null);
});

test('Ctrl-[ is Esc', () => {
  assert.equal(normalizeKey(ev('[', 'BracketLeft', { ctrlKey: true })), '<Esc>');
});

test('parseKeySequence', () => {
  assert.deepEqual(parseKeySequence('gg'), ['g', 'g']);
  assert.deepEqual(parseKeySequence('<Ctrl-d>x'), ['<Ctrl-d>', 'x']);
  assert.deepEqual(parseKeySequence('<c-D>'), ['<Ctrl-D>']);
  assert.deepEqual(parseKeySequence('<Shift-a>'), ['A']);
  assert.deepEqual(parseKeySequence('<A-s>'), ['<Alt-s>']);
  assert.deepEqual(parseKeySequence('<escape>'), ['<Esc>']);
  assert.deepEqual(parseKeySequence('<<'), ['<', '<']);
  assert.deepEqual(parseKeySequence('<Ctrl-->'), ['<Ctrl-->']);
  assert.equal(parseKeySequence(''), null);
  assert.equal(parseKeySequence('a b'), null);
});

test('event and text forms agree', () => {
  assert.deepEqual(parseKeySequence('<Alt-s>'), [normalizeKey(ev('ß', 'KeyS', { altKey: true }))]);
  assert.deepEqual(parseKeySequence('<S-Tab>'), [normalizeKey(ev('Tab', 'Tab', { shiftKey: true }))]);
  assert.deepEqual(parseKeySequence('<Ctrl-D>'), [normalizeKey(ev('D', 'KeyD', { ctrlKey: true, shiftKey: true }))]);
});
