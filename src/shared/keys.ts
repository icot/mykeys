// Key notation shared by the keymap parser and the content script.
//
// A key is either one printable character ("j", "G", "?", "$") or a
// bracketed token ("<Esc>", "<Ctrl-d>", "<Alt-s>", "<Shift-Tab>").
// Shift is folded into printable characters ("G", not "<Shift-g>") and only
// written out for named keys. Modifier order is always Ctrl, Alt, Shift.

/** The subset of KeyboardEvent that normalizeKey reads. */
export interface KeyEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
}

const NAMED_FROM_EVENT: Record<string, string> = {
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Home: 'Home',
  End: 'End',
};
for (let i = 1; i <= 12; i++) NAMED_FROM_EVENT[`F${i}`] = `F${i}`;

/** Canonical names, plus aliases accepted in keymap text. Keys are lowercase. */
const NAMED_IN_TEXT: Record<string, string> = {
  esc: 'Esc', escape: 'Esc',
  enter: 'Enter', return: 'Enter', cr: 'Enter',
  tab: 'Tab',
  backspace: 'Backspace', bs: 'Backspace',
  delete: 'Delete', del: 'Delete',
  space: 'Space',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right',
  arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right',
  pageup: 'PageUp', pagedown: 'PageDown',
  home: 'Home', end: 'End',
};
for (let i = 1; i <= 12; i++) NAMED_IN_TEXT[`f${i}`] = `F${i}`;

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'OS']);

const CODE_PUNCTUATION: Record<string, string> = {
  Period: '.', Comma: ',', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=',
  Backquote: '`', Backslash: '\\', Space: 'Space',
};

/**
 * Character for a physical key, used when Option is held: macOS puts the
 * composed character in `event.key` (Option-s gives "ß"), so the letter is
 * read from `event.code` instead.
 */
function charFromCode(code: string, shift: boolean): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return shift ? letter[1]! : letter[1]!.toLowerCase();
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1]!;
  return CODE_PUNCTUATION[code] ?? null;
}

function bracket(mods: string[], base: string): string {
  return `<${[...mods, base].join('-')}>`;
}

/**
 * Converts a keyboard event to key notation. Returns null for events
 * MyKeys never handles: Cmd shortcuts (they belong to Safari), IME
 * composition, and modifier-only presses.
 */
export function normalizeKey(e: KeyEventLike): string | null {
  if (e.metaKey || e.isComposing) return null;
  if (MODIFIER_KEYS.has(e.key)) return null;

  let base: string | null;
  let shiftInBase = false;
  const named = NAMED_FROM_EVENT[e.key];
  if (named !== undefined) {
    base = named;
  } else if (e.altKey || e.key === 'Dead') {
    base = charFromCode(e.code, e.shiftKey);
    shiftInBase = base !== null && base.length === 1;
  } else if ([...e.key].length === 1) {
    base = e.key;
    shiftInBase = true;
  } else {
    return null;
  }
  if (base === null) return null;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey && !shiftInBase) mods.push('Shift');

  if (mods.length === 0) return base.length === 1 ? base : `<${base}>`;
  // Vim users press Ctrl-[ for Esc.
  if (mods.length === 1 && mods[0] === 'Ctrl' && base === '[') return '<Esc>';
  return bracket(mods, base);
}

/** Parses the inside of a "<...>" token. Returns the canonical token or null. */
function parseBracketed(inner: string): string | null {
  const parts = inner.split('-');
  // "<Ctrl-->" means Ctrl plus the minus key.
  if (inner.endsWith('--')) {
    parts.splice(parts.length - 2, 2, '-');
  }
  const last = parts.pop();
  if (last === undefined || last === '') return null;
  let ctrl = false;
  let alt = false;
  let shift = false;
  for (const p of parts) {
    const m = p.toLowerCase();
    if (m === 'ctrl' || m === 'c') ctrl = true;
    else if (m === 'alt' || m === 'a' || m === 'm' || m === 'opt' || m === 'option') alt = true;
    else if (m === 'shift' || m === 's') shift = true;
    else return null;
  }
  let base: string;
  const named = NAMED_IN_TEXT[last.toLowerCase()];
  if (named !== undefined) {
    base = named;
  } else if ([...last].length === 1) {
    base = last;
    if (shift && /^[a-z]$/.test(base)) {
      base = base.toUpperCase();
      shift = false;
    } else if (shift && /^[A-Z]$/.test(base)) {
      shift = false;
    }
  } else {
    return null;
  }
  const mods: string[] = [];
  if (ctrl) mods.push('Ctrl');
  if (alt) mods.push('Alt');
  if (shift) mods.push('Shift');
  if (mods.length === 0) return base.length === 1 ? base : `<${base}>`;
  return bracket(mods, base);
}

/**
 * Splits keymap text such as "gg", "<Ctrl-d>" or "y<Esc>" into key tokens.
 * A "<" that does not start a valid token is the literal "<" key.
 * Returns null when the text contains whitespace or is empty.
 */
export function parseKeySequence(text: string): string[] | null {
  if (text === '' || /\s/.test(text)) return null;
  const keys: string[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === '<') {
      const close = text.indexOf('>', i + 2);
      if (close !== -1) {
        const token = parseBracketed(text.slice(i + 1, close));
        if (token !== null) {
          keys.push(token);
          i = close + 1;
          continue;
        }
      }
    }
    const ch = String.fromCodePoint(text.codePointAt(i)!);
    keys.push(ch);
    i += ch.length;
  }
  return keys;
}

/** Display form of a key sequence, e.g. ["g", "g"] → "gg". */
export function formatKeys(keys: readonly string[]): string {
  return keys.join('');
}
