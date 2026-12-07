import type { Viewport } from '../config.js';
import type { FeatureValues } from '../features/context.js';
import { FEATURES } from '../features/index.js';

const pct = (x: number) => `${Math.round(100 * x)}%`;

/**
 * Drivers too small to be worth a sentence: they still count in the score, but a "2-line ladder" or one
 * ternary reads as noise in the editor (those features are 0 for most units, so any value scores high).
 */
export function isWorthMentioning(key: string, f: FeatureValues): boolean {
  switch (key) {
    case 'cascade_run_max':
    case 'chain_run_max':
      return f[key] >= 3;
    case 'inline_ternary_max':
      return f[key] >= 2;
    case 'inline_nesting_max':
      return f[key] >= 4;
    case 'overblank':
      return f[key] >= 0.4;
    default:
      return true;
  }
}

/** "typical 6" for a feature: the corpus median, in the feature's own units. */
export function typical(key: string, norms: Record<string, { median: number }>): string {
  if (key === 'overflow_rows') return `typical function: ${Math.round(norms.lines?.median ?? 0)} lines`;
  const median = norms[key]?.median;
  if (median === undefined) return '';
  const shares = ['monolith_share', 'overblank', 'blank_ratio', 'deep_share', 'symbol_ratio', 'long_share', 'short_word_share', 'long_word_share', 'repeat_share', 'prefix_share', 'shape_entropy', 'comment_share'];
  if (shares.includes(key)) return `typical ${pct(median)}`;
  return `typical ${Number.isInteger(median) ? median : median.toFixed(1)}`;
}

type Explainer = (unit: FeatureValues, screen: Viewport) => string;

/** One sentence per driver, with the unit's own numbers. */
const EXPLAINERS: Record<string, Explainer> = {
  para_max:           (unit) => `a ${unit.para_max}-line block without a blank line`,
  para_p50:           (unit) => `long paragraphs (median ${Math.round(unit.para_p50)} lines)`,
  monolith_share:     (unit) => `${pct(unit.monolith_share)} of it is one block`,
  overblank:          (unit) => `scattered blank lines (${pct(unit.overblank)} one-line paragraphs)`,
  blank_ratio:        (unit) => `${pct(unit.blank_ratio)} blank lines`,
  depth_max:          (unit) => `nesting ${Math.round(unit.depth_max)} levels deep`,
  depth_mean:         (unit) => `deep on average (level ${unit.depth_mean.toFixed(1)})`,
  jaggedness:         () => `zig-zag indentation`,
  deep_share:         (unit) => `${pct(unit.deep_share)} of lines at level 4+`,
  ink_p90:            (unit) => `dense lines (${Math.round(unit.ink_p90)} characters of ink)`,
  runs_p90:           () => `busy lines (many symbol/word switches)`,
  symbol_ratio:       (unit) => `symbol-heavy (${pct(unit.symbol_ratio)} symbols)`,
  inline_nesting_max: (unit) => `${unit.inline_nesting_max} brackets nested on one line`,
  len_p95:            (unit) => `long lines (${Math.round(unit.len_p95)} columns)`,
  len_std:            () => `ragged line lengths`,
  long_share:         (unit, screen) => `${pct(unit.long_share)} of lines wider than ${screen.cols} columns`,
  overflow_rows:      (unit, screen) => `${unit.lines} lines; the screen shows ${screen.rows}`,
  cascade_run_max:    (unit) => `a ${unit.cascade_run_max}-line ternary/boolean ladder`,
  chain_run_max:      (unit) => `a ${unit.chain_run_max}-line method chain`,
  inline_ternary_max: (unit) => `${unit.inline_ternary_max} ternaries on one line`,
  logic_per_line:     (unit) => `packed logic (${unit.logic_per_line.toFixed(1)} && || ?? ? per line)`,
  shape_entropy:      () => `irregular lines (no repeating pattern)`,
  short_word_share:   (unit) => `short names (${pct(unit.short_word_share)} of names ≤ 2 letters)`,
  vocab_richness:     (unit) => `many different names in play (${unit.vocabulary})`,
  name_len_mean:      (unit) => `long names (mean ${unit.name_len_mean.toFixed(0)} letters)`,
};

/** A driver in plain words, with the unit's own numbers; features without a sentence fall back to their label. */
export function explain(key: string, features: FeatureValues, viewport: Viewport): string {
  if (Object.hasOwn(EXPLAINERS, key)) return EXPLAINERS[key](features, viewport);

  return FEATURES.find((feature) => feature.key === key)?.label ?? key;
}
