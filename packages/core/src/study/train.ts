import { accuracy, type Comparison, FIT_KEYS, fitWeightsTies } from '../calibrate/fit.js';
import { rng } from '../calibrate/sample.js';
import type { ShapeModel } from '../model/model.js';
import { checkRater, type RaterReport } from './check.js';
import type { CorpusUnit, Profile, Vote } from './types.js';
import { corpusPercentiles, observations, type Observations, priorOf, withWeights } from './votes.js';

export interface TrainOptions {
  /** Fewest eligible raters before a candidate can be proposed. */
  minRaters: number;
  /** Most observations (decisive + ties) one rater contributes to a fit. */
  cap: number;
  /** Raters whose mirrored repeats agree less than this contribute half the cap. */
  minConsistency: number;
  lambdas: number[];
  iters: number;
  /** Leave-one-rater-out groups raters into at most this many folds. */
  folds: number;
  /** Share of each rater's newest pair votes held back for the final test. */
  newestShare: number;
  /** Mean per-rater gain on held-out raters the candidate needs, in accuracy points (0.02 = 2 points). */
  margin: number;
  seed: number;
  now?: number;
}

export const DEFAULT_TRAIN: TrainOptions = {
  minRaters: 20,
  cap: 150,
  minConsistency: 0.6,
  lambdas: [1, 3, 10, 30],
  iters: 2500,
  folds: 10,
  newestShare: 0.15,
  margin: 0.02,
  seed: 1,
};

/** One rater's observations, split into the part the fit may see and the newest part it never sees. */
export interface RaterData {
  rater: string;
  /** Mirrored-repeat agreement, or undefined with fewer than 5 answered repeats. */
  consistency?: number;
  older: Observations;
  newest: Comparison[];
  /** Decisive answers on check pairs: never trained on, used to see that a candidate keeps the clear cases. */
  checks: Comparison[];
}

const decisive = (vote: Vote) => vote.choice === 'a' || vote.choice === 'b';
const counted = (vote: Vote) => decisive(vote) || vote.choice === 'same';

function consistencyOf(report: RaterReport): number | undefined {
  const { pairs, agree } = report.stats.repeats;
  return pairs >= 5 ? agree / pairs : undefined;
}

/** A rater's pair votes, oldest first, split at the newest `share`. */
function splitNewest(votes: Vote[], share: number): { older: Vote[]; newest: Vote[] } {
  const pairs = votes.filter((vote) => vote.kind === 'pair' && counted(vote)).sort((a, b) => a.at.localeCompare(b.at) || a.seq - b.seq);
  const cut = pairs.length - Math.floor(pairs.length * share);
  return { older: pairs.slice(0, cut), newest: pairs.slice(cut).filter(decisive) };
}

export interface Eligibility {
  raters: RaterData[];
  /** Raters left out, with why. */
  excluded: { rater: string; why: string }[];
}

/**
 * Raters who may train: consent given (for GitHub raters), not rejected by the vote check, at least one
 * decisive pair vote. Each is turned into observations in the current model's space.
 */
export function eligibleRaters(
  votes: Vote[],
  profiles: Map<string, Profile>,
  units: Map<string, CorpusUnit>,
  current: ShapeModel,
  opts: Pick<TrainOptions, 'newestShare' | 'now'>,
): Eligibility {
  const byRater = new Map<string, Vote[]>();
  for (const vote of votes) {
    if (!byRater.has(vote.rater)) byRater.set(vote.rater, []);
    byRater.get(vote.rater)!.push(vote);
  }
  const raters: RaterData[] = [];
  const excluded: Eligibility['excluded'] = [];
  for (const [rater, own] of [...byRater].sort(([a], [b]) => a.localeCompare(b))) {
    const report = checkRater({ rater, votes: own, profile: profiles.get(rater), errors: [] }, units, current, opts.now);
    if (report.verdict === 'rejected') {
      excluded.push({ rater, why: report.reasons.join('; ') });
      continue;
    }
    const { older, newest } = splitNewest(own, opts.newestShare);
    const data: RaterData = {
      rater,
      consistency: consistencyOf(report),
      older: observations(older, units, current),
      newest: observations(newest, units, current).decisive,
      checks: observations(own.filter((vote) => vote.kind === 'check' && decisive(vote)), units, current).decisive,
    };
    if (data.older.decisive.length === 0) excluded.push({ rater, why: 'no decisive pair votes' });
    else raters.push(data);
  }
  return { raters, excluded };
}

/** A string's FNV-1a hash, so each rater's subsample is stable across runs. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** How many observations a rater may contribute: all of them up to the cap, half that for a self-inconsistent rater. */
export function raterBudget(rater: RaterData, opts: Pick<TrainOptions, 'cap' | 'minConsistency'>): number {
  const full = Math.min(opts.cap, rater.older.decisive.length + rater.older.ties.length);
  const inconsistent = rater.consistency !== undefined && rater.consistency < opts.minConsistency;
  return inconsistent ? Math.floor(full / 2) : full;
}

/**
 * A rater's observations cut to their budget by a seeded random subsample. fitWeightsTies has no
 * per-observation weights, so capping is what keeps a 3,000-vote rater to the influence of one person.
 */
export function capped(rater: RaterData, opts: Pick<TrainOptions, 'cap' | 'minConsistency' | 'seed'>): Observations {
  const all = [
    ...rater.older.decisive.map((c) => ({ c, tie: undefined as number[] | undefined })),
    ...rater.older.ties.map((tie) => ({ c: undefined as Comparison | undefined, tie })),
  ];
  const kept = shuffled(all, rng(hashOf(rater.rater) ^ opts.seed)).slice(0, raterBudget(rater, opts));
  return { decisive: kept.flatMap((o) => (o.c ? [o.c] : [])), ties: kept.flatMap((o) => (o.tie ? [o.tie] : [])) };
}

/** The tie-aware Bradley–Terry fit over capped raters, pulled towards `prior` with strength λ. */
export function fitPooled(raters: RaterData[], prior: number[], lambda: number, opts: TrainOptions): number[] {
  const parts = raters.map((rater) => capped(rater, opts));
  return fitWeightsTies(parts.flatMap((p) => p.decisive), parts.flatMap((p) => p.ties), prior, lambda, opts.iters);
}

export interface HeldOut {
  rater: string;
  n: number;
  current: number;
  candidate: number;
}

/** Raters dealt round-robin into at most `folds` groups (one rater per group when there are few). */
function foldsOf(raters: RaterData[], folds: number): RaterData[][] {
  const count = Math.min(folds, raters.length);
  return Array.from({ length: count }, (_, f) => raters.filter((_, i) => i % count === f));
}

/** Each fold is fitted without its raters, and each of them is scored on all their older decisive votes. */
export function leaveOneRaterOut(raters: RaterData[], prior: number[], lambda: number, opts: TrainOptions): HeldOut[] {
  const out: HeldOut[] = [];
  for (const fold of foldsOf(raters, opts.folds)) {
    const weights = fitPooled(raters.filter((r) => !fold.includes(r)), prior, lambda, opts);
    for (const rater of fold) {
      const test = rater.older.decisive;
      out.push({ rater: rater.rater, n: test.length, current: accuracy(prior, test), candidate: accuracy(weights, test) });
    }
  }
  return out;
}

/** Mean over raters, each rater counting once whatever their vote count. */
function perRaterMean(rows: HeldOut[], pick: (row: HeldOut) => number): number {
  const scored = rows.filter((row) => row.n > 0);
  return scored.reduce((sum, row) => sum + pick(row), 0) / (scored.length || 1);
}

export interface Summary {
  current: number;
  candidate: number;
  gain: number;
  improved: number;
  worsened: number;
}

export function summarise(rows: HeldOut[]): Summary {
  const current = perRaterMean(rows, (row) => row.current);
  const candidate = perRaterMean(rows, (row) => row.candidate);
  return {
    current,
    candidate,
    gain: candidate - current,
    improved: rows.filter((row) => row.n > 0 && row.candidate > row.current).length,
    worsened: rows.filter((row) => row.n > 0 && row.candidate < row.current).length,
  };
}

/** Per-rater accuracy of both weight sets on a fixed set of comparisons per rater. */
function scoreOn(raters: RaterData[], pick: (r: RaterData) => Comparison[], prior: number[], weights: number[]): HeldOut[] {
  return raters.map((rater) => {
    const test = pick(rater);
    return { rater: rater.rater, n: test.length, current: accuracy(prior, test), candidate: accuracy(weights, test) };
  });
}

/** Pooled agreement with the raters' own answers on check pairs, for both weight sets. */
function checkAgreement(raters: RaterData[], prior: number[], weights: number[]) {
  const all = raters.flatMap((rater) => rater.checks);
  return { n: all.length, current: accuracy(prior, all), candidate: accuracy(weights, all) };
}

export interface Gate {
  propose: boolean;
  /** Each condition with whether it held, in plain words. */
  conditions: { ok: boolean; text: string }[];
}

export interface TrainResult {
  raters: number;
  excluded: Eligibility['excluded'];
  lambda: number;
  lambdas: { lambda: number; summary: Summary }[];
  loro: HeldOut[];
  loroSummary: Summary;
  newest: HeldOut[];
  newestSummary: Summary;
  checks: { n: number; current: number; candidate: number };
  prior: number[];
  weights: number[];
  gate: Gate;
}

const points = (x: number) => `${(100 * x).toFixed(1)}%`;

/**
 * Propose only when every condition holds: enough raters, a clear mean gain on held-out raters with more
 * raters helped than hurt, no loss on each rater's newest votes, and no loss on check pairs.
 */
export function gate(result: Omit<TrainResult, 'gate'>, opts: TrainOptions): Gate {
  const { loroSummary: loro, newestSummary: newest, checks } = result;
  const conditions = [
    { ok: result.raters >= opts.minRaters, text: `${result.raters} eligible raters (need ${opts.minRaters})` },
    { ok: loro.gain >= opts.margin, text: `held-out raters: ${points(loro.candidate)} vs ${points(loro.current)}, gain ${points(loro.gain)} (need ${points(opts.margin)})` },
    { ok: loro.improved > loro.worsened, text: `held-out raters helped ${loro.improved}, hurt ${loro.worsened}` },
    { ok: newest.gain >= 0 && result.newest.some((row) => row.n > 0), text: `newest votes: ${points(newest.candidate)} vs ${points(newest.current)}` },
    { ok: checks.n > 0 && checks.candidate >= checks.current, text: `check pairs (${checks.n}): ${points(checks.candidate)} vs ${points(checks.current)}` },
  ];
  return { propose: conditions.every((c) => c.ok), conditions };
}

/** Best per-rater held-out accuracy; on a tie the stronger prior (larger λ) wins. */
function chooseLambda(results: { lambda: number; summary: Summary }[]): number {
  return results.reduce((best, next) => {
    const better = next.summary.candidate > best.summary.candidate;
    const tieStronger = next.summary.candidate === best.summary.candidate && next.lambda > best.lambda;
    return better || tieStronger ? next : best;
  }).lambda;
}

/**
 * The training run: λ is chosen by leave-one-rater-out on the older votes, the candidate is fitted on all
 * older votes with that λ, and tested on each rater's newest votes and on check pairs. The weights that were
 * tested are the ones returned.
 */
export function train(
  votes: Vote[],
  profiles: Map<string, Profile>,
  units: Map<string, CorpusUnit>,
  current: ShapeModel,
  options: Partial<TrainOptions> = {},
): TrainResult {
  const opts = { ...DEFAULT_TRAIN, ...options };
  const { raters, excluded } = eligibleRaters(votes, profiles, units, current, opts);
  const prior = priorOf(current);

  const lambdas = opts.lambdas.map((lambda) => {
    const rows = leaveOneRaterOut(raters, prior, lambda, opts);
    return { lambda, rows, summary: summarise(rows) };
  });
  const lambda = chooseLambda(lambdas);
  const chosen = lambdas.find((l) => l.lambda === lambda)!;

  const weights = raters.length > 0 ? fitPooled(raters, prior, lambda, opts) : prior;
  const newest = scoreOn(raters, (r) => r.newest, prior, weights);
  const partial = {
    raters: raters.length,
    excluded,
    lambda,
    lambdas: lambdas.map(({ lambda: l, summary }) => ({ lambda: l, summary })),
    loro: chosen?.rows ?? [],
    loroSummary: chosen?.summary ?? summarise([]),
    newest,
    newestSummary: summarise(newest),
    checks: checkAgreement(raters, prior, weights),
    prior,
    weights,
  };
  return { ...partial, gate: gate(partial, opts) };
}

/** The candidate as a model file: the current model with the tested weights and recomputed quantiles. */
export function candidateModel(result: TrainResult, current: ShapeModel, units: CorpusUnit[], name: string): ShapeModel {
  return withWeights(current, result.weights, units, name);
}

function weightTable(current: ShapeModel, candidate: ShapeModel): string[] {
  const rows = FIT_KEYS.map((key) => ({ key, from: current.weights[key] ?? 0, to: candidate.weights[key] ?? 0 }))
    .filter((row) => row.from !== 0 || row.to !== 0)
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
  return ['| feature | current | candidate | change |', '|---|---:|---:|---:|', ...rows.map((r) => `| ${r.key} | ${r.from} | ${r.to} | ${(r.to - r.from).toFixed(3)} |`)];
}

function movedUnits(current: ShapeModel, candidate: ShapeModel, units: CorpusUnit[], top: number): string[] {
  const before = corpusPercentiles(units, current);
  const after = corpusPercentiles(units, candidate);
  const moved = units
    .map((unit) => ({ id: unit.id, from: before.get(unit.id)!, to: after.get(unit.id)! }))
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
    .slice(0, top);
  return ['| unit | percentile now | candidate |', '|---|---:|---:|', ...moved.map((m) => `| \`${m.id}\` | ${Math.round(m.from)} | ${Math.round(m.to)} |`)];
}

function heldOutTable(rows: HeldOut[]): string[] {
  return ['| rater | votes | current | candidate |', '|---|---:|---:|---:|', ...rows.map((r) => `| ${r.rater} | ${r.n} | ${points(r.current)} | ${points(r.candidate)} |`)];
}

export function formatTrainReport(result: TrainResult, current: ShapeModel, candidate: ShapeModel, units: CorpusUnit[]): string {
  const verdict = result.gate.propose ? 'propose the candidate' : 'keep the current model';
  return [
    `# Training run: ${verdict}`,
    '',
    ...result.gate.conditions.map((c) => `- [${c.ok ? 'x' : ' '}] ${c.text}`),
    '',
    `λ = ${result.lambda}, chosen by leave-one-rater-out on the older votes (${result.lambdas.map((l) => `λ ${l.lambda}: ${points(l.summary.candidate)}`).join(', ')}).`,
    'Accuracy is per rater, then averaged, so each rater counts once. The newest votes and check pairs were never trained on.',
    '',
    '## Held-out raters',
    '',
    ...heldOutTable(result.loro),
    '',
    '## Newest votes',
    '',
    ...heldOutTable(result.newest),
    '',
    '## Weights',
    '',
    ...weightTable(current, candidate),
    '',
    '## Units that moved most',
    '',
    ...movedUnits(current, candidate, units, 20),
    '',
    ...(result.excluded.length ? ['## Left out', '', ...result.excluded.map((e) => `- ${e.rater}: ${e.why}`), ''] : []),
  ].join('\n');
}
