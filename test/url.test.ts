import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urlOrSearch } from '../src/shared/url.ts';

const engine = 'https://search.example/?q=%s';

test('URLs open directly', () => {
  assert.equal(urlOrSearch('https://a.com/x', engine), 'https://a.com/x');
  assert.equal(urlOrSearch('example.com', engine), 'https://example.com');
  assert.equal(urlOrSearch('example.com/path?q=1', engine), 'https://example.com/path?q=1');
  assert.equal(urlOrSearch('localhost:3000', engine), 'http://localhost:3000');
  assert.equal(urlOrSearch('localhost', engine), 'http://localhost');
  assert.equal(urlOrSearch('192.168.1.1:8080/x', engine), 'http://192.168.1.1:8080/x');
  assert.equal(urlOrSearch('devbox:8000', engine), 'http://devbox:8000');
});

test('anything else is searched', () => {
  assert.equal(urlOrSearch('foo bar', engine), 'https://search.example/?q=foo%20bar');
  assert.equal(urlOrSearch('typescript', engine), 'https://search.example/?q=typescript');
  assert.equal(urlOrSearch('node.js tutorial', engine), 'https://search.example/?q=node.js%20tutorial');
  assert.equal(urlOrSearch('   ', engine), null);
});
