import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInput, urlOrSearch } from '../src/shared/url.ts';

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

test('resolveInput says whether the text was a URL or a search', () => {
  assert.deepEqual(resolveInput('example.com', engine), { url: 'https://example.com', search: false });
  assert.deepEqual(resolveInput('localhost:3000', engine), { url: 'http://localhost:3000', search: false });
  assert.deepEqual(resolveInput('https://x', engine), { url: 'https://x', search: false });
  assert.deepEqual(resolveInput('two words', engine), { url: 'https://search.example/?q=two%20words', search: true });
  assert.deepEqual(resolveInput('foo', engine), { url: 'https://search.example/?q=foo', search: true });
  assert.equal(resolveInput('', engine), null);
});
