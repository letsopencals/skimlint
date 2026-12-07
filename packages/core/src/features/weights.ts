import { FEATURES, type FeatureSpec } from './index.js';

/**
 * Named weight sets. `v1` = the hand weights in FEATURES. `v2` = the directions from the first pairwise rating
 * session that held in at least 95% of bootstrap refits, plus the pattern and viewport features. v2 beat v1 on
 * fresh pairs and is the default.
 */
export const WEIGHT_SETS: Record<string, Record<string, number>> = {
  v1: {},
  v2: {
    jaggedness: 1.5,
    para_max: 1.5,
    para_p50: 1,
    monolith_share: 0.5,
    depth_max: 0.25,
    logic_per_line: 1,
    short_word_share: 1.5,
    long_word_share: -0.3,
    blank_ratio: 0.5,
    align_share: -0.5,
    repeat_share: -1,
    prefix_share: -0.75,
    shape_entropy: 1,
    overflow_rows: 1,
  },
  /**
   * A pooled tie-aware fit over several rating sessions (same-repo pairs, λ = 30, prior v2), rescaled to v2's
   * Σ|w|. It looked better when one session was held out but lost to v2 on fresh pairs, so it is kept for
   * reference only.
   */
  v3: {
    para_max: 2.14,
    para_p50: 0.44,
    monolith_share: 0.45,
    overblank: 1.12,
    blank_ratio: 0.69,
    depth_max: 0.44,
    depth_mean: 0.9,
    jaggedness: 0.6,
    deep_share: 0.77,
    ink_p90: 0.42,
    runs_p90: 0.2,
    symbol_ratio: -0.1,
    inline_nesting_max: 0.92,
    len_p95: 0.39,
    len_std: -0.15,
    long_share: 1.43,
    overflow_rows: 0.42,
    cascade_run_max: 0.63,
    chain_run_max: 1.37,
    inline_ternary_max: 1.3,
    logic_per_line: -0.73,
    align_share: -0.24,
    repeat_share: -0.65,
    prefix_share: -2.1,
    shape_entropy: 1.07,
    short_word_share: 1.23,
    long_word_share: 0.02,
    comment_share: 0.14,
    vocab_richness: 1.33,
    name_len_mean: 1.02,
  },
};

/** The default weight set: v2 beat v1 on fresh pairs where the two disagree. */
export const DEFAULT_WEIGHTS = 'v2';

export function specsFor(name: string): FeatureSpec[] {
  const over = WEIGHT_SETS[name];
  if (!over) throw new Error(`unknown weight set "${name}" (have: ${Object.keys(WEIGHT_SETS).join(', ')})`);
  return FEATURES.map((f) => ({ ...f, weight: f.key in over ? over[f.key] : f.weight }));
}
