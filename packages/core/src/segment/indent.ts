import { type GridLine, isStructural } from '../grid/grid.js';

/** The file's indent step: the most common positive indent increase between structural lines (ties → smaller). */
export function inferIndentUnit(lines: GridLine[]): number {
  const counts = new Map<number, number>();
  let prev = -1;
  for (const l of lines) {
    if (!isStructural(l)) continue;
    if (prev >= 0) {
      const d = l.indent - prev;
      if (d > 0 && d <= 8) counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    prev = l.indent;
  }
  let best = 4;
  let bestCount = 0;
  for (const [d, c] of [...counts].sort((a, b) => a[0] - b[0])) {
    if (c > bestCount) {
      best = d;
      bestCount = c;
    }
  }
  return best;
}
