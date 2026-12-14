// Colors of MyKeys' own UI (tab switcher, help, find bar, status, toasts,
// visual-mode outline and caret). The stylesheets only use var(--mk-<name>);
// themeCss() defines those variables from the light and dark palettes.
// Hint labels and find highlights keep fixed colors, since they sit on top
// of page content, which can be light or dark either way.

export const COLOR_NAMES = [
  'bg',
  'fg',
  'muted',
  'border',
  'panel',
  'selection',
  'accent',
  'match',
  'current',
  'caret',
  'shadow',
] as const;

export type ColorName = (typeof COLOR_NAMES)[number];
export type Palette = Record<ColorName, string>;
export type ThemeName = 'light' | 'dark';
/** `auto` follows the macOS appearance, and changes with it. */
export type ThemeSetting = 'auto' | ThemeName;

export const COLOR_USES: Readonly<Record<ColorName, string>> = {
  bg: 'background of the switcher, help, find bar, status and toasts',
  fg: 'text',
  muted: 'URLs, counters, placeholders',
  border: 'borders, scrollbar, missing favicons',
  panel: 'badge background',
  selection: 'selected row',
  accent: 'prompt, selected title, cursor, visual-mode outline',
  match: 'matched characters, keys in help, the closed> prompt',
  current: 'the "current" badge',
  caret: 'visual-mode caret',
  shadow: 'shadow under panels',
};

/** Tokyo Night, the colors before themes existed. */
const DARK: Palette = {
  bg: '#1a1b26',
  fg: '#c0caf5',
  muted: '#565f89',
  border: '#292e42',
  panel: '#1e2030',
  selection: '#24283b',
  accent: '#7aa2f7',
  match: '#e0af68',
  current: '#9ece6a',
  caret: '#ff9e64',
  shadow: '#00000059',
};

/** The options page's light colors. */
const LIGHT: Palette = {
  bg: '#ffffff',
  fg: '#1f2328',
  muted: '#59636e',
  border: '#d1d9e0',
  panel: '#f6f8fa',
  selection: '#ddf4ff',
  accent: '#0969da',
  match: '#9a6700',
  current: '#1a7f37',
  caret: '#bc4c00',
  shadow: '#00000026',
};

export const DEFAULT_COLORS: Readonly<Record<ThemeName, Readonly<Palette>>> = { light: LIGHT, dark: DARK };

export function isColorName(name: string): name is ColorName {
  return (COLOR_NAMES as readonly string[]).includes(name);
}

/** #rgb, #rgba, #rrggbb or #rrggbbaa. Only hex, because the value goes into CSS text. */
export function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
}

// :root for extension pages, :host for the shadow root in web pages.
// !important so a page rule on the <mykeys-ui> host can't override them.
function declarations(palette: Palette): string {
  return `:root, :host { ${COLOR_NAMES.map((n) => `--mk-${n}: ${palette[n]} !important;`).join(' ')} }`;
}

/** CSS that defines the --mk-* color variables for `theme`. */
export function themeCss(theme: ThemeSetting, colors: Readonly<Record<ThemeName, Palette>>): string {
  if (theme !== 'auto') return declarations(colors[theme]);
  return `${declarations(colors.light)}\n@media (prefers-color-scheme: dark) {\n  ${declarations(colors.dark)}\n}`;
}
