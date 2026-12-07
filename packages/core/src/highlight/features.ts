import { type FeatureValues, mean, quantile } from '../features/context.js';
import type { Tok } from './highlight.js';
import { IDE_FG } from './theme.js';

/**
 * L1 features: what the IDE colours add. The theme's colours are the categories a reader sees
 * (keyword orange, member purple, call blue, string green, plain grey …), so the features read colours,
 * not grammar scopes, and stay grammar-independent.
 */
const CATEGORY: Record<string, string> = {
  '#CF8E6D': 'keyword',
  '#6AAB73': 'string',
  '#2AACB8': 'number',
  '#7A7E85': 'comment',
  '#5F826B': 'comment',
  '#56A8F5': 'call',
  '#C77DBB': 'member',
  '#D5B778': 'tag',
  '#B3AE60': 'decorator',
  [IDE_FG]: 'plain',
};
const N_CATEGORIES = new Set(Object.values(CATEGORY)).size;

export const L1_KEYS = [
  'l1_switches_p90',
  'l1_distinct_mean',
  'l1_keyword_share',
  'l1_member_share',
  'l1_call_share',
  'l1_plain_share',
  'l1_entropy',
] as const;

export const L1_LABELS: Record<string, string> = {
  l1_switches_p90: 'IDE colour changes per line, p90',
  l1_distinct_mean: 'distinct IDE colours per line, mean',
  l1_keyword_share: 'share of ink in keyword colour',
  l1_member_share: 'share of ink in variable/property colour',
  l1_call_share: 'share of ink in function-call colour',
  l1_plain_share: 'share of ink in plain colour (types, operators, punctuation)',
  l1_entropy: 'mix of IDE colours (0 = one colour, 1 = all equally)',
};

export function l1Features(rows: Tok[][]): FeatureValues {
  const switches: number[] = [];
  const distinct: number[] = [];
  const inkByCategory: Record<string, number> = {};
  for (const row of rows) {
    const sequence = rowCategories(row, inkByCategory);
    if (sequence.length === 0) continue;

    switches.push(sequence.length - 1);
    distinct.push(new Set(sequence).size);
  }

  const ink = Object.values(inkByCategory).reduce((sum, cells) => sum + cells, 0);
  const share = (category: string) => (ink ? (inkByCategory[category] ?? 0) / ink : 0);

  return {
    l1_switches_p90: quantile(switches, 0.9),
    l1_distinct_mean: mean(distinct),
    l1_keyword_share: share('keyword'),
    l1_member_share: share('member'),
    l1_call_share: share('call'),
    l1_plain_share: share('plain'),
    l1_entropy: colourEntropy(inkByCategory, ink),
  };
}

/** A row's colour categories left to right, repeats merged; adds each token's ink to `inkByCategory`. */
function rowCategories(row: Tok[], inkByCategory: Record<string, number>): string[] {
  const sequence: string[] = [];
  for (const token of row) {
    const cells = token.text.replace(/\s+/g, '').length;
    if (cells === 0) continue;

    const category = CATEGORY[token.color.toUpperCase()] ?? 'plain';
    inkByCategory[category] = (inkByCategory[category] ?? 0) + cells;
    if (sequence[sequence.length - 1] !== category) sequence.push(category);
  }
  return sequence;
}

/** How evenly the ink spreads over the colour categories: 0 = one colour, 1 = all equally. */
function colourEntropy(inkByCategory: Record<string, number>, ink: number): number {
  if (!ink) return 0;

  let entropy = 0;
  for (const cells of Object.values(inkByCategory)) entropy -= (cells / ink) * Math.log2(cells / ink);
  return entropy / Math.log2(N_CATEGORIES);
}
