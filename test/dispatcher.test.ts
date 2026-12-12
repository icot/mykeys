import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../src/content/dispatcher.ts';
import { buildKeymap } from '../src/shared/keymap-parse.ts';

function make() {
  return new Dispatcher(buildKeymap('').keymap.bindings.values());
}

test('single key runs immediately', () => {
  assert.deepEqual(make().feed('j'), { kind: 'run', command: 'scrollDown', count: 1 });
});

test('prefix waits, then runs', () => {
  const d = make();
  assert.deepEqual(d.feed('g'), { kind: 'pending' });
  assert.equal(d.pending, 'g');
  assert.deepEqual(d.feed('g'), { kind: 'run', command: 'scrollTop', count: 1 });
  assert.equal(d.isPending, false);
});

test('count prefix', () => {
  const d = make();
  d.feed('1');
  d.feed('2');
  assert.equal(d.pending, '12');
  assert.deepEqual(d.feed('j'), { kind: 'run', command: 'scrollDown', count: 12 });
});

test('0 alone is a command, after a count it is a digit', () => {
  const d = make();
  assert.deepEqual(d.feed('0'), { kind: 'run', command: 'scrollLeftmost', count: 1 });
  d.feed('1');
  d.feed('0');
  assert.deepEqual(d.feed('j'), { kind: 'run', command: 'scrollDown', count: 10 });
});

test('a key that breaks a sequence aborts; an unbound key with nothing pending is passed on', () => {
  const d = make();
  d.feed('g');
  assert.deepEqual(d.feed('q'), { kind: 'abort' });
  assert.equal(d.isPending, false);
  assert.deepEqual(d.feed('q'), { kind: 'none' });
});

test('count is capped at 999', () => {
  const d = make();
  for (const k of '12345') d.feed(k);
  assert.deepEqual(d.feed('j'), { kind: 'run', command: 'scrollDown', count: 123 });
});
