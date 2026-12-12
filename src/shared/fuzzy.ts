// fzf-style fuzzy matching, ported from altMx (~/workspace/ff/altMx/fuzzy.js).
//
// Scoring (higher is better):
//   +30  match at string start
//   +50  match at a word boundary (after space, /, -, _, .)
//   +100 × run length for each character that extends a contiguous run
//   −1   per character of gap between matches
// Title matches get +20 over URL matches.
//
// Change from altMx: tabs carry a most-recently-used rank (`mru`, 0 = most
// recent). Equal scores, and the empty query, are ordered by that rank.

import { foldCase } from './text.ts';

export interface FuzzyMatch {
  score: number;
  positions: number[];
}

const BOUNDARY = new Set([' ', '/', '-', '_', '.']);

/** Returns null if the characters of `query` do not appear in `text` in order. */
export function fuzzyMatch(text: string, query: string): FuzzyMatch | null {
  if (!query) return { score: 0, positions: [] };

  const t = foldCase(text);
  const q = foldCase(query);

  // Forward pass: leftmost match.
  const positions: number[] = [];
  let ti = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const idx = t.indexOf(q[qi]!, ti);
    if (idx === -1) return null;
    positions.push(idx);
    ti = idx + 1;
  }

  let score = 0;
  let runLength = 1;
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i]!;
    if (pos === 0) {
      score += 30;
    } else if (BOUNDARY.has(t[pos - 1]!)) {
      score += 50;
    }
    if (i > 0 && pos === positions[i - 1]! + 1) {
      runLength++;
      score += 100 * runLength;
    } else {
      runLength = 1;
      if (i > 0) score -= pos - positions[i - 1]! - 1;
    }
  }
  return { score, positions };
}

export interface RankableTab {
  title?: string;
  url?: string;
  /** Most-recently-used rank, 0 = most recent. */
  mru: number;
}

export type RankedTab<T> = T & {
  score: number;
  titlePositions: number[];
  urlPositions: number[];
};

/** Filters and ranks tabs: score descending, then most recently used first. */
export function fuzzyFilterTabs<T extends RankableTab>(tabs: readonly T[], query: string): RankedTab<T>[] {
  if (!query.trim()) {
    return tabs
      .map((tab) => ({ ...tab, score: 0, titlePositions: [], urlPositions: [] }))
      .sort((a, b) => a.mru - b.mru);
  }

  const results: RankedTab<T>[] = [];
  for (const tab of tabs) {
    const titleMatch = fuzzyMatch(tab.title ?? '', query);
    const urlMatch = fuzzyMatch(tab.url ?? '', query);
    if (!titleMatch && !urlMatch) continue;

    const titleScore = titleMatch ? titleMatch.score + 20 : -Infinity;
    const urlScore = urlMatch ? urlMatch.score : -Infinity;
    results.push({
      ...tab,
      score: Math.max(titleScore, urlScore),
      titlePositions: titleMatch ? titleMatch.positions : [],
      urlPositions: urlMatch ? urlMatch.positions : [],
    });
  }
  results.sort((a, b) => b.score - a.score || a.mru - b.mru);
  return results;
}
