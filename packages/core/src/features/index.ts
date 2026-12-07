import { DEFAULT_VIEWPORT, type Viewport } from '../config.js';
import type { GridLine } from '../grid/grid.js';
import { alignment } from './alignment.js';
import type { FeatureContext, FeatureValues } from './context.js';
import { density } from './density.js';
import { edges } from './edges.js';
import { pattern } from './pattern.js';
import { rhythm } from './rhythm.js';
import { staircase } from './staircase.js';
import { waterfall } from './waterfall.js';
import { words } from './words.js';

export type Family = 'size' | 'rhythm' | 'staircase' | 'density' | 'edges' | 'waterfall' | 'alignment' | 'pattern' | 'words';

export interface FeatureSpec {
  key: string;
  family: Family;
  /**
   * Pre-calibration weight in the badness direction: positive = more is worse, negative = more is
   * better, 0 = reported as context only. Calibration replaces these.
   */
  weight: number;
  label: string;
}

export const FEATURES: FeatureSpec[] = [
  // Size is not part of the shape: it enters as exposure (see score.ts), so it is context here.
  { key: 'lines', family: 'size', weight: 0, label: 'lines in the unit' },
  { key: 'ink_total', family: 'size', weight: 0, label: 'total ink cells' },

  { key: 'para_max', family: 'rhythm', weight: 1, label: 'longest paragraph (lines without a blank)' },
  { key: 'para_p50', family: 'rhythm', weight: 0.5, label: 'median paragraph length' },
  { key: 'monolith_share', family: 'rhythm', weight: 1, label: 'share of lines in the largest paragraph' },
  { key: 'overblank', family: 'rhythm', weight: 0.5, label: 'share of one-line paragraphs (confetti)' },
  { key: 'blank_ratio', family: 'rhythm', weight: 0, label: 'blank lines / lines' },

  // The staircase features overlap; together they weigh about as much as one rhythm feature plus one.
  { key: 'depth_max', family: 'staircase', weight: 0.5, label: 'deepest indent level' },
  { key: 'depth_mean', family: 'staircase', weight: 1, label: 'mean indent level (staircase mass)' },
  { key: 'jaggedness', family: 'staircase', weight: 0.5, label: 'indent steps per line' },
  { key: 'deep_share', family: 'staircase', weight: 0.5, label: 'share of lines at level 4 or deeper' },

  { key: 'ink_p90', family: 'density', weight: 1, label: 'ink per line, p90' },
  { key: 'runs_p90', family: 'density', weight: 1, label: 'glyph-class switches per line, p90' },
  { key: 'symbol_ratio', family: 'density', weight: 0.5, label: 'symbols and brackets / ink' },
  { key: 'inline_nesting_max', family: 'density', weight: 1, label: 'deepest bracket nesting on one line' },
  { key: 'literal_share', family: 'density', weight: 0, label: 'string and digit cells / code ink (data-ness)' },
  { key: 'comma_end_share', family: 'density', weight: 0, label: 'share of lines ending in a comma (list-ness)' },

  { key: 'len_p95', family: 'edges', weight: 1, label: 'line length, p95' },
  { key: 'len_std', family: 'edges', weight: 0.5, label: 'line length spread (ragged edge)' },
  { key: 'long_share', family: 'edges', weight: 1, label: 'share of lines wider than the viewport' },
  { key: 'overflow_rows', family: 'edges', weight: 0, label: 'lines below the viewport / viewport rows' },

  { key: 'cascade_run_max', family: 'waterfall', weight: 1, label: 'longest run of lines led by ? : && || ?? |' },
  { key: 'chain_run_max', family: 'waterfall', weight: 0.3, label: 'longest run of lines led by . -> ?.' },
  { key: 'inline_ternary_max', family: 'waterfall', weight: 1, label: 'most ternaries on one line' },
  { key: 'logic_per_line', family: 'waterfall', weight: 0.5, label: 'inline && || ?? ? per line' },

  { key: 'align_share', family: 'alignment', weight: -0.3, label: 'share of line pairs with aligned = or :' },

  // Weight 0 in v1 (the first hand weights); v2 weighs them (weights.ts).
  { key: 'repeat_share', family: 'pattern', weight: 0, label: 'share of lines shaped like a neighbour' },
  { key: 'prefix_share', family: 'pattern', weight: 0, label: 'share of lines starting like a neighbour' },
  { key: 'shape_entropy', family: 'pattern', weight: 0, label: 'randomness of line shapes (0 = one pattern, 1 = all different)' },

  { key: 'short_word_share', family: 'words', weight: 1, label: 'share of 1–2 letter names' },
  { key: 'long_word_share', family: 'words', weight: 0.5, label: 'share of names over 30 letters' },
  { key: 'comment_share', family: 'words', weight: 0, label: 'comment cells / ink' },
  { key: 'vocabulary', family: 'words', weight: 0, label: 'distinct names (concepts in play)' },
  { key: 'vocab_richness', family: 'words', weight: 0.5, label: "distinct names per name used (Herdan's C)" },
  { key: 'name_len_mean', family: 'words', weight: 0.3, label: 'mean name length' },
];

export function computeFeatures(
  lines: GridLine[],
  baseIndent: number,
  indentUnit: number,
  viewport: Viewport = DEFAULT_VIEWPORT,
): FeatureValues {
  const ctx: FeatureContext = { lines, baseIndent, indentUnit, viewport };
  return {
    lines: lines.length,
    ...rhythm(ctx),
    ...staircase(ctx),
    ...density(ctx),
    ...edges(ctx),
    ...waterfall(ctx),
    ...alignment(ctx),
    ...pattern(ctx),
    ...words(ctx),
  };
}
