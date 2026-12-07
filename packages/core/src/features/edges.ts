import { type FeatureContext, type FeatureValues, quantile, std } from './context.js';

/** The edges: how long and ragged the lines are, and how far the unit runs past the reader's viewport. */
export function edges({ lines, viewport }: FeatureContext): FeatureValues {
  const lens = lines.filter((l) => !l.blank).map((l) => l.text.length);
  return {
    len_p95: quantile(lens, 0.95),
    len_std: std(lens),
    long_share: lens.length ? lens.filter((n) => n > viewport.cols).length / lens.length : 0,
    overflow_rows: Math.max(0, lines.length - viewport.rows) / viewport.rows,
  };
}
