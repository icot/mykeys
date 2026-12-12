// Matches typed keys against the Normal-mode bindings.

import type { CommandName } from '../shared/commands.ts';
import type { Binding } from '../shared/keymap-parse.ts';

interface Node {
  children: Map<string, Node>;
  command?: CommandName;
}

export type FeedResult =
  /** A binding matched. `count` is 1 when no count was typed. */
  | { kind: 'run'; command: CommandName; count: number }
  /** The key extended a count or a prefix; wait for more keys. */
  | { kind: 'pending' }
  /** The key broke a pending sequence; the sequence was dropped and the key consumed. */
  | { kind: 'abort' }
  /** The key matches nothing and nothing was pending; let the page have it. */
  | { kind: 'none' };

const MAX_COUNT = 999;

export class Dispatcher {
  private root: Node = { children: new Map() };
  private node: Node;
  private countText = '';
  private typed: string[] = [];

  constructor(bindings: Iterable<Binding>) {
    for (const { keys, command } of bindings) {
      let n = this.root;
      for (const key of keys) {
        let child = n.children.get(key);
        if (!child) {
          child = { children: new Map() };
          n.children.set(key, child);
        }
        n = child;
      }
      n.command = command;
    }
    this.node = this.root;
  }

  /** Keys typed so far in the pending sequence, including the count. */
  get pending(): string {
    return this.countText + this.typed.join('');
  }

  get isPending(): boolean {
    return this.countText !== '' || this.typed.length > 0;
  }

  reset(): void {
    this.node = this.root;
    this.countText = '';
    this.typed = [];
  }

  feed(key: string): FeedResult {
    const atRoot = this.node === this.root;
    if (atRoot && /^[0-9]$/.test(key) && (key !== '0' || this.countText !== '')) {
      if (Number(this.countText + key) <= MAX_COUNT) this.countText += key;
      return { kind: 'pending' };
    }

    const next = this.node.children.get(key);
    if (!next) {
      const wasPending = this.isPending;
      this.reset();
      return wasPending ? { kind: 'abort' } : { kind: 'none' };
    }

    if (next.command !== undefined && next.children.size === 0) {
      const count = this.countText === '' ? 1 : Number(this.countText);
      this.reset();
      return { kind: 'run', command: next.command, count };
    }

    this.node = next;
    this.typed.push(key);
    return { kind: 'pending' };
  }
}
