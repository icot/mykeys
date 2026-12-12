// Parses keymap text:
//
//   # comment
//   map <keys> <command>
//   unmap <keys>
//   unmapAll
//   set <name> <value>
//
// The default keymap is applied first, then the user's text.

import { type CommandName, isCommandName } from './commands.ts';
import { DEFAULT_KEYMAP } from './default-keymap.ts';
import { formatKeys, parseKeySequence } from './keys.ts';
import { DEFAULT_SETTINGS, type Settings, applySetting, isSettingName } from './settings.ts';

export interface Binding {
  keys: string[];
  command: CommandName;
}

export interface Keymap {
  /** Keyed by keys.join(' '). */
  bindings: Map<string, Binding>;
  settings: Settings;
}

export interface KeymapProblem {
  line: number;
  level: 'error' | 'warning';
  message: string;
}

function id(keys: readonly string[]): string {
  return keys.join(' ');
}

function isPrefix(a: readonly string[], b: readonly string[]): boolean {
  if (a.length > b.length) return false;
  return a.every((k, i) => k === b[i]);
}

/** Applies `text` on top of `keymap` (mutating it) and returns the problems found. */
export function applyKeymapText(keymap: Keymap, text: string): KeymapProblem[] {
  const problems: KeymapProblem[] = [];
  const lines = text.split('\n');
  lines.forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) return;
    const words = trimmed.split(/\s+/);
    const [verb, ...args] = words;
    const error = (message: string) => problems.push({ line, level: 'error', message });

    switch (verb) {
      case 'map': {
        if (args.length !== 2) return error('expected: map <keys> <command>');
        const keys = parseKeySequence(args[0]!);
        if (keys === null) return error(`invalid keys "${args[0]}"`);
        if (/^[1-9]$/.test(keys[0]!)) return error('keys starting with 1-9 are reserved for counts');
        const command = args[1]!;
        if (!isCommandName(command)) return error(`unknown command "${command}"`);
        const removed: string[] = [];
        for (const [key, binding] of keymap.bindings) {
          if (key === id(keys)) continue;
          if (isPrefix(binding.keys, keys) || isPrefix(keys, binding.keys)) {
            keymap.bindings.delete(key);
            removed.push(formatKeys(binding.keys));
          }
        }
        keymap.bindings.set(id(keys), { keys, command });
        if (removed.length > 0) {
          problems.push({
            line,
            level: 'warning',
            message: `${formatKeys(keys)} shares a prefix with ${removed.join(', ')}; removed ${removed.length === 1 ? 'it' : 'them'}`,
          });
        }
        return;
      }
      case 'unmap': {
        if (args.length !== 1) return error('expected: unmap <keys>');
        const keys = parseKeySequence(args[0]!);
        if (keys === null) return error(`invalid keys "${args[0]}"`);
        if (!keymap.bindings.delete(id(keys))) {
          problems.push({ line, level: 'warning', message: `${formatKeys(keys)} was not mapped` });
        }
        return;
      }
      case 'unmapAll': {
        if (args.length !== 0) return error('unmapAll takes no arguments');
        keymap.bindings.clear();
        return;
      }
      case 'set': {
        if (args.length !== 2) return error('expected: set <name> <value>');
        const name = args[0]!;
        if (!isSettingName(name)) return error(`unknown setting "${name}"`);
        const message = applySetting(keymap.settings, name, args[1]!);
        if (message !== null) error(message);
        return;
      }
      default:
        return error(`unknown statement "${verb}"`);
    }
  });
  return problems;
}

/** Builds the effective keymap: defaults, then `userText`. */
export function buildKeymap(userText: string): { keymap: Keymap; problems: KeymapProblem[] } {
  const keymap: Keymap = { bindings: new Map(), settings: { ...DEFAULT_SETTINGS } };
  const defaultProblems = applyKeymapText(keymap, DEFAULT_KEYMAP);
  if (defaultProblems.length > 0) {
    throw new Error(`default keymap is invalid: ${JSON.stringify(defaultProblems)}`);
  }
  const problems = applyKeymapText(keymap, userText);
  return { keymap, problems };
}

/** Keys bound to each command, in binding order. */
export function keysByCommand(keymap: Keymap): Map<CommandName, string[]> {
  const out = new Map<CommandName, string[]>();
  for (const { keys, command } of keymap.bindings.values()) {
    const list = out.get(command) ?? [];
    list.push(formatKeys(keys));
    out.set(command, list);
  }
  return out;
}
