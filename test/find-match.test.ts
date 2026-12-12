import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMatches } from '../src/content/find-match.ts';

test('match inside one text', () => {
  assert.deepEqual(findMatches(['hello world'], 'world'), [
    { start: { node: 0, offset: 6 }, end: { node: 0, offset: 11 } },
  ]);
});

test('match spanning text nodes (foo<b>bar</b>)', () => {
  assert.deepEqual(findMatches(['xfoo', 'bar', 'baz'], 'foobarb'), [
    { start: { node: 0, offset: 1 }, end: { node: 2, offset: 1 } },
  ]);
});

test('match ending exactly at a node boundary', () => {
  assert.deepEqual(findMatches(['foo', 'bar'], 'foo'), [
    { start: { node: 0, offset: 0 }, end: { node: 0, offset: 3 } },
  ]);
});

test('block breaks stop matches across blocks', () => {
  assert.deepEqual(findMatches(['foo', 'bar'], 'foobar', { breaks: [false, true] }), []);
  assert.equal(findMatches(['foo', 'bar'], 'foobar', { breaks: [false, false] }).length, 1);
  assert.deepEqual(findMatches(['foo', 'bar'], 'bar', { breaks: [false, true] }), [
    { start: { node: 1, offset: 0 }, end: { node: 1, offset: 3 } },
  ]);
});

test('smart case', () => {
  assert.equal(findMatches(['Foo foo FOO'], 'foo').length, 3);
  assert.equal(findMatches(['Foo foo FOO'], 'Foo').length, 1);
});

test('non-overlapping, capped', () => {
  assert.equal(findMatches(['aaaa'], 'aa').length, 2);
  assert.equal(findMatches(['a'.repeat(100)], 'a', { maxMatches: 10 }).length, 10);
});

test('empty texts and query', () => {
  assert.deepEqual(findMatches([], 'x'), []);
  assert.deepEqual(findMatches(['abc'], ''), []);
  assert.equal(findMatches(['', 'abc', ''], 'abc').length, 1);
});
