import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_NAMES, DEFAULT_COLORS, themeCss } from '../src/shared/theme.ts';

const colors = { light: { ...DEFAULT_COLORS.light }, dark: { ...DEFAULT_COLORS.dark } };

test('auto defines the light colors, and the dark ones under prefers-color-scheme: dark', () => {
  const css = themeCss('auto', colors);
  const media = css.indexOf('@media (prefers-color-scheme: dark)');
  assert.ok(media > 0);
  assert.ok(css.indexOf('--mk-bg: #ffffff !important;') < media);
  assert.ok(css.indexOf('--mk-bg: #1a1b26 !important;') > media);
  for (const name of COLOR_NAMES) assert.equal(css.split(`--mk-${name}:`).length - 1, 2, name);
});

test('light and dark define one palette and no media query', () => {
  for (const theme of ['light', 'dark'] as const) {
    const css = themeCss(theme, colors);
    assert.equal(css.includes('@media'), false);
    assert.ok(css.includes(`--mk-accent: ${colors[theme].accent} !important;`));
  }
});

test('changed colors appear in the CSS', () => {
  const css = themeCss('dark', { ...colors, dark: { ...colors.dark, bg: '#000000' } });
  assert.ok(css.includes('--mk-bg: #000000 !important;'));
});
