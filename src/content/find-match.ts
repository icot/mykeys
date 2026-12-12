// Text search over a list of text-node contents, independent of the DOM so
// it can be unit tested.

import { foldCase, hasUppercase } from '../shared/text.ts';

export interface TextPosition {
  /** Index into the `texts` array. */
  node: number;
  offset: number;
}

export interface TextMatch {
  start: TextPosition;
  /** Exclusive end. */
  end: TextPosition;
}

export interface FindOptions {
  /**
   * breaks[i] is true when text i starts a new block (paragraph, list item,
   * cell). A newline is inserted there, so a match cannot run from one block
   * into the next.
   */
  breaks?: readonly boolean[];
  maxMatches?: number;
}

/**
 * Finds non-overlapping occurrences of `query` in the concatenation of
 * `texts`. Matching is smart-case: case-insensitive unless the query has an
 * uppercase letter. A match may span several texts.
 */
export function findMatches(texts: readonly string[], query: string, options: FindOptions = {}): TextMatch[] {
  if (query === '') return [];
  const { breaks = [], maxMatches = 2000 } = options;

  // starts[i] = offset of texts[i] in the joined string.
  const starts: number[] = [];
  let joined = '';
  texts.forEach((t, i) => {
    if (i > 0 && breaks[i]) joined += '\n';
    starts.push(joined.length);
    joined += t;
  });

  const caseSensitive = hasUppercase(query);
  const haystack = caseSensitive ? joined : foldCase(joined);
  const needle = caseSensitive ? query : foldCase(query);

  // The text containing joined offset `pos`: last i with starts[i] <= pos.
  const locate = (pos: number): number => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const matches: TextMatch[] = [];
  let from = 0;
  while (matches.length < maxMatches) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) break;
    const startNode = locate(at);
    const lastChar = at + needle.length - 1;
    const endNode = locate(lastChar);
    matches.push({
      start: { node: startNode, offset: at - starts[startNode]! },
      end: { node: endNode, offset: lastChar - starts[endNode]! + 1 },
    });
    from = at + needle.length;
  }
  return matches;
}
