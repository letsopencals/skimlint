import { FIT_KEYS, fitWeightsTies, repeatAgreement } from '../calibrate/fit.js';
import { FEATURES } from '../features/index.js';
import type { ShapeModel } from '../model/model.js';
import type { CorpusUnit, Vote } from './types.js';
import { observations, priorOf, toSession, withWeights } from './votes.js';

/** Pull towards the global weights: with few votes a personal fit stays close to everyone's. */
export const PROFILE_LAMBDA = 3;

/** What each feature means to a reader, in plain words, for "you mind … more than most". */
const PLAIN: Record<string, string> = {
  para_max: 'long blocks without a blank line',
  para_p50: 'long paragraphs',
  monolith_share: 'code that is one solid block',
  overblank: 'scattered single lines between blanks',
  blank_ratio: 'blank lines',
  depth_max: 'deep nesting',
  depth_mean: 'code that sits deep in indentation',
  jaggedness: 'zig-zag indentation',
  deep_share: 'lines four or more levels deep',
  ink_p90: 'dense lines',
  runs_p90: 'busy lines that switch between words and symbols',
  symbol_ratio: 'symbol-heavy code',
  inline_nesting_max: 'brackets nested on one line',
  len_p95: 'long lines',
  len_std: 'ragged line lengths',
  long_share: 'lines wider than the screen',
  overflow_rows: 'functions taller than the screen',
  cascade_run_max: 'ladders of ternaries or boolean operators',
  chain_run_max: 'long method chains',
  inline_ternary_max: 'several ternaries on one line',
  logic_per_line: 'packed logic on a line',
  align_share: 'aligned = and : columns',
  repeat_share: 'repeating line patterns',
  prefix_share: 'lines that start the same way',
  shape_entropy: 'irregular lines with no pattern',
  short_word_share: 'one- and two-letter names',
  long_word_share: 'very long names',
  comment_share: 'comments',
  vocab_richness: 'many different names in play',
  name_len_mean: 'long names on average',
};

export function plainLabel(key: string): string {
  return PLAIN[key] ?? FEATURES.find((f) => f.key === key)?.label ?? key;
}

export interface ProfileDriver {
  key: string;
  label: string;
  /** `more`: this reader minds the feature more than the global model does; `less`: less. */
  direction: 'more' | 'less';
  /** This feature's share (0–1) of the reader's whole difference from the global weights. */
  strength: number;
}

export interface ReadingProfile {
  /** Answers used: decisive and "same" on normal and check pairs. */
  n: number;
  /** Share of mirrored repeats answered the same way; null before any repeat was answered. */
  consistency: number | null;
  top: ProfileDriver[];
  /** Personal weights on the model's scale (same Σ|w| as the model). */
  weights: Record<string, number>;
}

/** The fit's own answers: repeats would count a pair twice, skips say nothing. */
const usable = (vote: Vote) => vote.kind !== 'repeat' && vote.choice !== 'skip';

/** Votes whose units are both known; anything else cannot be placed in the model's space. */
function known(votes: Vote[], units: Map<string, CorpusUnit>): Vote[] {
  return votes.filter((vote) => units.has(vote.a) && units.has(vote.b));
}

/** Personal weights, normalised to the prior's Σ|w| so a sharper fit is not read as minding everything more. */
function personalWeights(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): { n: number; weights: number[] } {
  const prior = priorOf(model);
  const { decisive, ties } = observations(votes.filter(usable), units, model);
  const fitted = fitWeightsTies(decisive, ties, prior, PROFILE_LAMBDA, 2500);
  const priorTotal = prior.reduce((s, w) => s + Math.abs(w), 0);
  const fittedTotal = fitted.reduce((s, w) => s + Math.abs(w), 0) || 1;
  return { n: decisive.length + ties.length, weights: fitted.map((w) => (w * priorTotal) / fittedTotal) };
}

function consistencyOf(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): number | null {
  const { session, ratings } = toSession(votes, units, model);
  const { pairs, agree } = repeatAgreement(session, ratings, 'same-view');
  return pairs > 0 ? agree / pairs : null;
}

function topDrivers(personal: number[], prior: number[], count: number): ProfileDriver[] {
  const deltas = personal.map((w, i) => w - prior[i]);
  const total = deltas.reduce((s, d) => s + Math.abs(d), 0);
  if (total < 1e-9) return [];
  return FIT_KEYS.map((key, i) => ({ key, delta: deltas[i] }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, count)
    .map(({ key, delta }) => ({ key, label: plainLabel(key), direction: delta > 0 ? 'more' : 'less', strength: Math.abs(delta) / total }));
}

/**
 * One reader's taste: a personal fit with the global model as prior, and the three features where this
 * reader differs most from the global weights.
 */
export function readingProfile(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): ReadingProfile {
  const own = known(votes, units);
  const prior = priorOf(model);
  const { n, weights } = personalWeights(own, units, model);
  const total = Object.values(model.weights).reduce((s, w) => s + Math.abs(w), 0) || 1;
  return {
    n,
    consistency: consistencyOf(own, units, model),
    top: topDrivers(weights, prior, 3),
    weights: Object.fromEntries(FIT_KEYS.map((key, i) => [key, Math.round(weights[i] * total * 1e4) / 1e4]).filter(([, w]) => w !== 0)),
  };
}

/** The reader's personal model, ready to download: their weights, quantiles recomputed over `units`. */
export function personalModel(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): ShapeModel {
  const own = known(votes, units);
  const { weights } = personalWeights(own, units, model);
  const rater = own[0]?.rater ?? 'reader';
  return withWeights(model, weights, [...units.values()], `personal:${rater}`);
}
