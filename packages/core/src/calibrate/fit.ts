import { FEATURES } from '../features/index.js';
import type { Norms } from '../score/score.js';
import { EXPOSURE_LINES } from '../score/score.js';
import type { Choice, Item, Rating, Session } from './types.js';

/** Features the fit may move. Size and the data classifiers stay out: size enters as exposure. */
export const FIT_KEYS = FEATURES.filter(
  (f) => f.family !== 'size' && !['literal_share', 'comma_end_share', 'vocabulary'].includes(f.key),
).map((f) => f.key);

/** Hand weights, normalised like `score()` does, so fitted weights live on the same scale. */
export function priorWeights(): number[] {
  const total = FEATURES.reduce((s, f) => s + Math.abs(f.weight), 0) || 1;
  return FIT_KEYS.map((k) => (FEATURES.find((f) => f.key === k)!.weight ?? 0) / total);
}

/** One usable comparison: the difference vector worse − better, in exposure × z space. */
export interface Comparison {
  item: Item;
  d: number[];
}

/** Latest rating per item wins; `undo` clears it. */
export function latestChoices(ratings: Rating[]): Map<string, Rating> {
  const out = new Map<string, Rating>();
  for (const r of ratings) {
    if (r.choice === 'undo') out.delete(r.item);
    else out.set(r.item, r);
  }
  return out;
}

/** badness ≈ exposure · (w · z), so a difference in badness is linear in w over x = exposure · z. */
function x(session: Session, unitId: string): number[] {
  const u = session.units[unitId];
  return FIT_KEYS.map((k) => (u.z[k] ?? 0) * u.exposure);
}

/** A tie ("about the same"): the difference vector right − left; the fit wants it near zero. */
export function ties(session: Session, ratings: Rating[]): number[][] {
  const latest = latestChoices(ratings);
  return session.items
    .filter((it) => latest.get(it.id)?.choice === 'same')
    .map((it) => {
      const xa = x(session, it.a);
      return x(session, it.b).map((v, i) => v - xa[i]);
    });
}

export function comparisons(session: Session, ratings: Rating[]): Comparison[] {
  const latest = latestChoices(ratings);
  const out: Comparison[] = [];
  for (const item of session.items) {
    const c = latest.get(item.id)?.choice;
    if (c !== 'a' && c !== 'b') continue;
    const [better, worse] = c === 'a' ? [item.a, item.b] : [item.b, item.a];
    const xb = x(session, better);
    const xw = x(session, worse);
    out.push({ item, d: xw.map((v, i) => v - xb[i]) });
  }
  return out;
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const softplus = (t: number) => (t > 30 ? 0 : t < -30 ? -t : Math.log1p(Math.exp(-t)));

/** ‖w − w0‖²: the squared distance from the prior that λ penalises. */
function priorDistance(weights: number[], prior: number[]): number {
  return weights.reduce((sum, value, i) => sum + (value - prior[i]) ** 2, 0);
}

/** The penalty's gradient, 2λ(w − w0): the start of every gradient. */
function priorGradient(weights: number[], prior: number[], lambda: number): number[] {
  return weights.map((value, i) => 2 * lambda * (value - prior[i]));
}

/** The L2-regularised logistic objective and its gradient. */
interface LogisticProblem {
  decisive: Comparison[];
  prior: number[];
  lambda: number;
}

function logisticLoss(problem: LogisticProblem, weights: number[]): number {
  const misfit = problem.decisive.reduce((sum, pair) => sum + softplus(dot(weights, pair.d)), 0);
  return misfit + problem.lambda * priorDistance(weights, problem.prior);
}

function logisticGradient(problem: LogisticProblem, weights: number[]): number[] {
  const gradient = priorGradient(weights, problem.prior, problem.lambda);
  for (const pair of problem.decisive) {
    const pull = 1 / (1 + Math.exp(dot(weights, pair.d))); // σ(−w·d)
    for (let i = 0; i < gradient.length; i++) gradient[i] -= pull * pair.d[i];
  }
  return gradient;
}

/**
 * Bradley–Terry / logistic regression without intercept, L2-regularised towards the hand weights:
 *   minimise Σ log(1 + e^(−w·d)) + λ‖w − w0‖²
 * Gradient descent with step halving; the problem is convex and tiny.
 */
export function fitWeights(decisive: Comparison[], prior: number[], lambda: number, iters = 4000): number[] {
  const problem: LogisticProblem = { decisive, prior, lambda };
  let weights = [...prior];
  let step = 0.05;
  let currentLoss = logisticLoss(problem, weights);

  for (let iteration = 0; iteration < iters && step > 1e-9; iteration++) {
    const gradient = logisticGradient(problem, weights);
    const next = weights.map((value, i) => value - step * gradient[i]);
    const nextLoss = logisticLoss(problem, next);
    const improved = nextLoss <= currentLoss;
    if (improved) {
      weights = next;
      currentLoss = nextLoss;
      step *= 1.1;
    } else step /= 2;
  }
  return weights;
}

type Outcome = 'win' | 'tie';

interface DavidsonTerms {
  loss: number;
  /** Gradient in the weights. */
  gradient: number[];
  /** Gradient in φ = log ν. */
  tieGradient: number;
}

/** One outcome's share of the loss, with t = w·d and ν = e^φ the tie weight. */
function outcomeTerms(margin: number, logNu: number, outcome: Outcome) {
  const nu = Math.exp(logNu);
  const asRated = Math.exp(Math.min(30, margin / 2));
  const opposite = Math.exp(Math.min(30, -margin / 2));
  const total = asRated + opposite + nu;
  const isWin = outcome === 'win';
  return {
    loss: Math.log(total) - (isWin ? margin / 2 : logNu),
    marginGradient: (asRated - opposite) / (2 * total) - (isWin ? 0.5 : 0),
    tieGradient: nu / total - (isWin ? 0 : 1),
  };
}

/** Loss and gradients of Davidson's model at (w, φ), penalty included. */
function davidsonTerms(problem: LogisticProblem, tieDiffs: number[][], weights: number[], logNu: number) {
  const terms: DavidsonTerms = {
    loss: problem.lambda * priorDistance(weights, problem.prior),
    gradient: priorGradient(weights, problem.prior, problem.lambda),
    tieGradient: 0,
  };
  const add = (diff: number[], outcome: Outcome) => {
    const part = outcomeTerms(dot(weights, diff), logNu, outcome);
    terms.loss += part.loss;
    for (let i = 0; i < terms.gradient.length; i++) terms.gradient[i] += part.marginGradient * diff[i];
    terms.tieGradient += part.tieGradient;
  };

  for (const pair of problem.decisive) add(pair.d, 'win');
  for (const diff of tieDiffs) add(diff, 'tie');
  return terms;
}

/**
 * Davidson's extension of Bradley–Terry: with t = w·d (worse − better), the three outcomes have weights
 * e^(t/2) (as rated), e^(−t/2) (the opposite) and ν (a tie). Ties pull t towards 0 instead of being dropped.
 * ν = e^φ is fitted too. Loss: Σ −log P(outcome) + λ‖w − w0‖².
 */
export function fitWeightsTies(
  decisive: Comparison[],
  tieDiffs: number[][],
  prior: number[],
  lambda: number,
  iters = 4000,
): number[] {
  if (tieDiffs.length === 0) return fitWeights(decisive, prior, lambda, iters);

  const problem: LogisticProblem = { decisive, prior, lambda };
  let weights = [...prior];
  let logNu = 0;
  let step = 0.05;
  let current = davidsonTerms(problem, tieDiffs, weights, logNu);

  for (let iteration = 0; iteration < iters && step > 1e-9; iteration++) {
    const nextWeights = weights.map((value, i) => value - step * current.gradient[i]);
    const nextLogNu = logNu - step * current.tieGradient;
    const next = davidsonTerms(problem, tieDiffs, nextWeights, nextLogNu);
    const improved = next.loss <= current.loss;
    if (improved) {
      weights = nextWeights;
      logNu = nextLogNu;
      current = next;
      step *= 1.1;
    } else step /= 2;
  }
  return weights;
}


export function accuracy(w: number[], cs: Comparison[]): number {
  if (cs.length === 0) return 0;
  return cs.filter((c) => dot(w, c.d) > 0).length / cs.length;
}

/** k-fold cross-validated agreement on decisive pairs for a λ (ties always train; folds by position). */
export function crossValidate(cs: Comparison[], w0: number[], lambda: number, k = 5, tieDiffs: number[][] = []): number {
  if (cs.length < k * 2) return accuracy(fitWeightsTies(cs, tieDiffs, w0, lambda), cs);
  let hit = 0;
  for (let f = 0; f < k; f++) {
    const train = cs.filter((_, i) => i % k !== f);
    const test = cs.filter((_, i) => i % k === f);
    const w = fitWeightsTies(train, tieDiffs, w0, lambda);
    hit += test.filter((c) => dot(w, c.d) > 0).length;
  }
  return hit / cs.length;
}

export interface Agreement {
  pairs: number;
  agree: number;
}

/** How often a repeat got the same verdict as its original (choices are mirrored on repeats). */
export function repeatAgreement(session: Session, ratings: Rating[], kind: 'same-view' | 'cross-view'): Agreement {
  const latest = latestChoices(ratings);
  const flip = (c: Choice | undefined) => (c === 'a' ? 'b' : c === 'b' ? 'a' : c);
  let pairs = 0;
  let agree = 0;
  for (const it of session.items) {
    if (it.repeatKind !== kind || !it.repeatOf) continue;
    const orig = latest.get(it.repeatOf)?.choice;
    const rep = latest.get(it.id)?.choice;
    if (!orig || !rep || orig === 'skip' || rep === 'skip') continue;
    pairs++;
    if (flip(rep) === orig) agree++;
  }
  return { pairs, agree };
}

export interface Model {
  version: 1;
  createdAt: string;
  exposureLines: number;
  weights: Record<string, number>;
  norms: Norms;
  fit: {
    comparisons: number;
    ties: number;
    lambda: number;
    cvAccuracy: number;
    priorAccuracy: number;
    trainAccuracy: number;
    selfConsistency: Agreement;
    crossView: Agreement;
  };
}

export interface FitReport {
  model: Model;
  table: { key: string; prior: number; fitted: number }[];
  byView: Record<string, { n: number; fitted: number; prior: number }>;
  missTags: Record<string, number>;
  lambdas: { lambda: number; cv: number }[];
}

export const LAMBDAS = [0.03, 0.1, 0.3, 1, 3, 10];


type LambdaResult = FitReport['lambdas'][number];

/** Best CV; on ties prefer the stronger prior (larger λ). */
function bestLambda(results: LambdaResult[]): LambdaResult {
  return results.reduce((best, next) => {
    const strongerPriorTie = next.cv === best.cv && next.lambda > best.lambda;
    return next.cv > best.cv || strongerPriorTie ? next : best;
  });
}

/** Agreement per view for the fitted and the prior weights, and the reason tags of the pairs the fit misses. */
function agreementByView(decisive: Comparison[], weights: number[], prior: number[], latest: Map<string, Rating>) {
  const byView: FitReport['byView'] = {};
  const missTags: Record<string, number> = {};
  for (const pair of decisive) {
    const view = (byView[pair.item.view] ??= { n: 0, fitted: 0, prior: 0 });
    view.n++;
    if (dot(weights, pair.d) > 0) view.fitted++;
    else for (const tag of latest.get(pair.item.id)?.tags ?? []) missTags[tag] = (missTags[tag] ?? 0) + 1;
    if (dot(prior, pair.d) > 0) view.prior++;
  }
  return { byView, missTags };
}

export function fitSession(session: Session, ratings: Rating[]): FitReport {
  const decisive = comparisons(session, ratings);
  const tieDiffs = ties(session, ratings);
  const prior = priorWeights();
  const lambdas = LAMBDAS.map((lambda) => ({ lambda, cv: crossValidate(decisive, prior, lambda, 5, tieDiffs) }));
  const best = bestLambda(lambdas);
  const weights = fitWeightsTies(decisive, tieDiffs, prior, best.lambda);

  const { byView, missTags } = agreementByView(decisive, weights, prior, latestChoices(ratings));
  const model: Model = {
    version: 1,
    createdAt: new Date().toISOString(),
    exposureLines: EXPOSURE_LINES,
    weights: Object.fromEntries(FIT_KEYS.map((key, i) => [key, Math.round(weights[i] * 1e5) / 1e5])),
    norms: session.norms,
    fit: {
      comparisons: decisive.length,
      ties: tieDiffs.length,
      lambda: best.lambda,
      cvAccuracy: best.cv,
      priorAccuracy: accuracy(prior, decisive),
      trainAccuracy: accuracy(weights, decisive),
      selfConsistency: repeatAgreement(session, ratings, 'same-view'),
      crossView: repeatAgreement(session, ratings, 'cross-view'),
    },
  };

  return {
    model,
    table: FIT_KEYS.map((key, i) => ({ key, prior: prior[i], fitted: weights[i] })),
    byView,
    missTags,
    lambdas,
  };
}
