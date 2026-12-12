import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyFilterTabs, fuzzyMatch } from '../src/shared/fuzzy.ts';

test('missing character returns null', () => {
  assert.equal(fuzzyMatch('github', 'gx'), null);
});

test('contiguous run beats spread match', () => {
  const run = fuzzyMatch('a git repo', 'git')!;
  const spread = fuzzyMatch('a g-i-t repo', 'git')!;
  assert.ok(run.score > spread.score, `${run.score} > ${spread.score}`);
});

test('word boundary beats mid-word', () => {
  const boundary = fuzzyMatch('foo bar', 'b')!;
  const midWord = fuzzyMatch('foobar', 'b')!;
  assert.ok(boundary.score > midWord.score);
});

test('positions point into the original text', () => {
  assert.deepEqual(fuzzyMatch('GitHub', 'gh')!.positions, [0, 3]);
});

const tabs = [
  { id: 1, title: 'Inbox', url: 'https://mail.example.com/github', mru: 2 },
  { id: 2, title: 'GitHub', url: 'https://github.com', mru: 1 },
  { id: 3, title: 'Docs', url: 'https://docs.example.com', mru: 0 },
  { id: 4, title: 'Notes', url: 'https://notes.example.com', mru: 3 },
];

test('title match beats URL match', () => {
  const ranked = fuzzyFilterTabs(tabs, 'github');
  assert.deepEqual(ranked.map((t) => t.id), [2, 1]);
});

test('empty query lists tabs most recently used first', () => {
  assert.deepEqual(fuzzyFilterTabs(tabs, '  ').map((t) => t.id), [3, 2, 1, 4]);
});

test('equal scores are ordered by MRU', () => {
  const same = [
    { id: 1, title: 'Example', url: '', mru: 5 },
    { id: 2, title: 'Example', url: '', mru: 1 },
  ];
  assert.deepEqual(fuzzyFilterTabs(same, 'ex').map((t) => t.id), [2, 1]);
});
