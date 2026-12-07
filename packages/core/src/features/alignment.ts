import { Cls } from '../grid/classes.js';
import { type GridLine, isStructural } from '../grid/grid.js';
import type { FeatureContext, FeatureValues } from './context.js';

/** Columns where an `=` or `:` sits after deliberate padding (two or more spaces). */
function paddedMarks(l: GridLine): Set<number> {
  const cols = new Set<number>();
  for (let k = l.indent + 2; k < l.text.length; k++) {
    const ch = l.text[k];
    if ((ch === '=' || ch === ':') && l.cls[k] === Cls.Symbol && l.text[k - 1] === ' ' && l.text[k - 2] === ' ') cols.add(k);
  }
  return cols;
}

/** Dorn-style alignment: share of adjacent same-indent line pairs that line up a padded `=` or `:`. */
export function alignment({ lines }: FeatureContext): FeatureValues {
  let pairs = 0;
  let aligned = 0;
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1];
    const b = lines[k];
    if (!isStructural(a) || !isStructural(b) || a.indent !== b.indent) continue;
    pairs++;
    const ma = paddedMarks(a);
    if (ma.size === 0) continue;
    for (const col of paddedMarks(b)) {
      if (ma.has(col)) {
        aligned++;
        break;
      }
    }
  }
  return { align_share: pairs ? aligned / pairs : 0 };
}
